import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import './MasterpieceGame.css';

/**
 * "Masterpiece" — a calm rehab reaching game. Restore a faded painting by
 * reaching your hand over each glowing section and holding ~1s.
 *
 * Decoupled from computer vision. Inputs:
 *   handPosition  : { x, y }  (0..1, screen space)
 *   isHandDetected: boolean
 *
 * Forgiving: generous zones, tremor-tolerant hold (decays slowly).
 */

const MAX_MISSES = 7;
const HOLD_NEEDED = 1.0; // seconds over a zone to restore it
const COLS = 3;
const ROWS = 2; // 6 restoration zones
const PAD = 5; // % generous padding around each zone

const GALLERY = [
  { name: 'Alpine Snowfall', bg: 'linear-gradient(160deg,#a7c7e7 0%,#e8f1fb 45%,#cdd8e6 70%,#8ea6c4 100%)' },
  { name: 'Tropical Sunset', bg: 'linear-gradient(160deg,#ffd36e 0%,#ff8c69 40%,#ff5f8f 70%,#7a4bb0 100%)' },
  { name: 'Cherry Blossom', bg: 'linear-gradient(160deg,#ffd9e8 0%,#ffb3d1 40%,#f78fb3 65%,#8fd19e 100%)' },
  { name: 'Coral Reef', bg: 'linear-gradient(160deg,#7ef0e0 0%,#3fb5c9 40%,#ff8a7a 75%,#ffd36e 100%)' },
  { name: 'Nebula Dreams', bg: 'linear-gradient(160deg,#3a1c71 0%,#6a3093 40%,#d76d77 75%,#ffaf7b 100%)' },
  { name: 'Northern Lights', bg: 'linear-gradient(160deg,#0b2a3a 0%,#1f8a70 40%,#57e0a5 65%,#8f6ed5 100%)' },
  { name: 'Butterfly Meadow', bg: 'linear-gradient(160deg,#bff09a 0%,#f7e37a 40%,#f79ac0 70%,#8fd0f0 100%)' },
  { name: 'Autumn Lake', bg: 'linear-gradient(160deg,#f6b26b 0%,#e07a5f 40%,#3d8f8f 75%,#264653 100%)' },
];

export default function MasterpieceGame({
  handPosition = { x: 0.5, y: 0.5 },
  isHandDetected = false,
  sectionGoal = 0,
  onRestore,
  onGoalReached,
  onExit,
}) {
  const artwork = useMemo(() => GALLERY[Math.floor(Math.random() * GALLERY.length)], []);
  const total = COLS * ROWS;

  const [phase, setPhase] = useState('countdown');
  const [countText, setCountText] = useState('3');
  const [restored, setRestored] = useState(() => Array(total).fill(false));
  const [active, setActive] = useState(-1);
  const [holdPct, setHoldPct] = useState(0);
  const [cursor, setCursor] = useState({ x: 0.5, y: 0.5, on: false });
  const [splashes, setSplashes] = useState([]);
  const [floaters, setFloaters] = useState([]);
  const [confetti, setConfetti] = useState([]);
  const [missFlash, setMissFlash] = useState(false);
  const [hud, setHud] = useState({ done: 0, misses: 0, elapsed: 0 });
  const [stats, setStats] = useState(null);

  const posRef = useRef(handPosition);
  const detRef = useRef(isHandDetected);
  useEffect(() => { posRef.current = handPosition; }, [handPosition]);
  useEffect(() => { detRef.current = isHandDetected; }, [isHandDetected]);

  const g = useRef(null);
  if (!g.current) g.current = fresh(total);

  const finishGame = useCallback((completed) => {
    const s = g.current;
    s.running = false;
    const resolved = s.done + s.misses;
    const acc = resolved ? Math.round((s.done / resolved) * 100) : 0;
    if (completed) {
      const bits = Array.from({ length: 40 }, (_, i) => ({
        id: i, x: Math.random() * 100, delay: Math.random() * 1.5,
        dur: 2.4 + Math.random() * 2, hue: Math.floor(Math.random() * 360),
        rect: i % 3 === 0,
      }));
      setConfetti(bits);
    }
    setStats({
      completed,
      done: s.done,
      missed: s.misses,
      accuracy: acc,
      avgHold: s.holdCount ? (s.holdSum / s.holdCount).toFixed(1) : '0.0',
      reach: Math.round(s.reach),
      longest: s.longest,
      duration: Math.round(s.elapsed),
      rating: ratingFor(acc, completed),
    });
    setPhase('over');
  }, []);

  useEffect(() => {
    if (phase !== 'countdown') return undefined;
    let n = 3;
    setCountText('3');
    const id = window.setInterval(() => {
      n -= 1;
      if (n > 0) setCountText(String(n));
      else if (n === 0) setCountText('Go!');
      else { window.clearInterval(id); setPhase('playing'); }
    }, 750);
    return () => window.clearInterval(id);
  }, [phase]);

  useEffect(() => {
    if (phase !== 'playing') return undefined;
    const s = g.current;
    s.running = true;
    s.last = performance.now();
    if (s.active < 0) pickNext(s);

    const splash = (x, y) => {
      const id = Date.now() + Math.random();
      setSplashes((p) => [...p, { id, x, y }]);
      window.setTimeout(() => setSplashes((p) => p.filter((n) => n.id !== id)), 700);
    };
    const float = (x, y) => {
      const id = Date.now() + Math.random();
      setFloaters((f) => [...f, { id, x, y }]);
      window.setTimeout(() => setFloaters((f) => f.filter((n) => n.id !== id)), 820);
    };

    const tick = (now) => {
      if (!s.running) return;
      const dt = Math.min(0.05, (now - s.last) / 1000);
      s.last = now;
      s.elapsed += dt;

      const det = detRef.current;
      const pos = posRef.current || { x: 0.5, y: 0.5 };
      // Reach distance (placeholder metric).
      if (det) {
        const dx = (pos.x - s.lastX) * 100;
        const dy = (pos.y - s.lastY) * 100;
        s.reach += Math.hypot(dx, dy);
        s.lastX = pos.x; s.lastY = pos.y;
      }

      const idx = s.active;
      let onTarget = false;
      if (idx >= 0) {
        const r = cellRect(idx);
        const cx = pos.x * 100;
        const cy = pos.y * 100;
        onTarget = det &&
          cx >= r.x - PAD && cx <= r.x + r.w + PAD &&
          cy >= r.y - PAD && cy <= r.y + r.h + PAD;

        if (onTarget) {
          s.hold += dt;
          if (s.hold >= HOLD_NEEDED) {
            s.restored[idx] = true;
            s.done += 1;
            s.streak += 1;
            s.longest = Math.max(s.longest, s.streak);
            s.holdSum += HOLD_NEEDED; s.holdCount += 1;
            const c = cellCenter(idx);
            splash(c.x, c.y); float(c.x, c.y - 4);
            setRestored([...s.restored]);
            if (sectionGoal && s.done === sectionGoal) onGoalReached?.();
            onRestore?.();
            s.hold = 0;
            s.timeLeft = 0;
            pickNext(s);
          }
        } else {
          s.hold = Math.max(0, s.hold - dt * 0.5); // tremor-tolerant
          s.timeLeft -= dt;
          if (s.timeLeft <= 0) {
            s.misses += 1;
            s.streak = 0;
            setMissFlash(true);
            window.setTimeout(() => setMissFlash(false), 420);
            s.hold = 0;
            pickNext(s);
          }
        }
      }

      setActive(s.active);
      setHoldPct(idx >= 0 ? Math.min(1, s.hold / HOLD_NEEDED) : 0);
      setCursor({ x: pos.x, y: pos.y, on: onTarget });
      setHud({ done: s.done, misses: s.misses, elapsed: s.elapsed });

      const allDone = s.restored.every(Boolean);
      if (allDone) { finishGame(true); return; }
      if (s.misses >= MAX_MISSES) { finishGame(false); return; }
      s.raf = requestAnimationFrame(tick);
    };

    s.raf = requestAnimationFrame(tick);
    return () => { s.running = false; cancelAnimationFrame(s.raf); };
  }, [phase, sectionGoal, onRestore, onGoalReached, finishGame]);

  const restart = () => {
    g.current = fresh(total);
    setRestored(Array(total).fill(false));
    setActive(-1); setHoldPct(0); setSplashes([]); setFloaters([]); setConfetti([]);
    setHud({ done: 0, misses: 0, elapsed: 0 });
    setStats(null); setPhase('countdown');
  };

  const progress = Math.round((hud.done / total) * 100);
  const resolved = hud.done + hud.misses;
  const accuracy = resolved ? Math.round((hud.done / resolved) * 100) : 100;

  return (
    <div className="mp">
      <div className="mp-card">
        {phase !== 'over' && (
          <>
            <div className="mp-top">
              <Stat label="Artwork" value={artwork.name} wide />
              <Stat label="Sections" value={`${hud.done}/${total}`} />
              <Stat label="Accuracy" value={`${accuracy}%`} />
              <Stat label="Misses" value={`${hud.misses}/${MAX_MISSES}`} danger={hud.misses >= 5} flash={missFlash} />
              <Stat label="Time" value={fmtTime(hud.elapsed)} />
            </div>

            <div className="mp-progress">
              <div className="mp-progress-bar"><i style={{ width: `${progress}%` }} /></div>
              <span>{progress}% restored</span>
            </div>

            <div className="mp-easel">
              <div className="mp-canvas">
                {Array.from({ length: total }, (_, i) => {
                  const r = cellRect(i);
                  const isOn = active === i;
                  return (
                    <div
                      key={i}
                      className={`mp-cell ${restored[i] ? 'is-done' : ''} ${isOn ? 'is-active' : ''}`}
                      style={{
                        left: `${r.x}%`, top: `${r.y}%`, width: `${r.w}%`, height: `${r.h}%`,
                        backgroundImage: artwork.bg,
                        backgroundSize: `${COLS * 100}% ${ROWS * 100}%`,
                        backgroundPosition: `${(i % COLS) / (COLS - 1) * 100}% ${Math.floor(i / COLS) / (ROWS - 1) * 100}%`,
                      }}
                    >
                      {isOn && !restored[i] && (
                        <div className="mp-hold"><svg viewBox="0 0 40 40"><circle cx="20" cy="20" r="16" className="mp-hold-track" /><circle cx="20" cy="20" r="16" className="mp-hold-fill" style={{ strokeDashoffset: 100 - 100 * holdPct }} /></svg></div>
                      )}
                    </div>
                  );
                })}

                {splashes.map((p) => (<i key={p.id} className="mp-splash" style={{ left: `${p.x}%`, top: `${p.y}%` }} />))}
                {floaters.map((f) => (<span key={f.id} className="mp-floater" style={{ left: `${f.x}%`, top: `${f.y}%` }}>+1</span>))}

                <div className={`mp-cursor ${cursor.on ? 'on' : ''} ${detRef.current ? '' : 'lost'}`} style={{ left: `${cursor.x * 100}%`, top: `${cursor.y * 100}%` }}>🖌️</div>

                {phase === 'countdown' && <div className="mp-countdown"><span key={countText}>{countText}</span></div>}
                {!detRef.current && phase === 'playing' && <div className="mp-nohand">Show your hand to the camera ✋</div>}
              </div>
              <div className="mp-tray"><i /><i /><i /><i /><i /></div>
            </div>
          </>
        )}

        {phase === 'over' && stats && (
          <Dashboard stats={stats} artwork={artwork} confetti={confetti} onPlayAgain={restart} onMenu={() => onExit?.('menu')} />
        )}
      </div>
    </div>
  );
}

function Stat({ label, value, wide, danger, flash }) {
  return (
    <div className={`mp-stat ${wide ? 'wide' : ''} ${danger ? 'danger' : ''} ${flash ? 'flash' : ''}`}>
      <span className="mp-stat-val">{value}</span>
      <span className="mp-stat-label">{label}</span>
    </div>
  );
}

function Dashboard({ stats, artwork, confetti, onPlayAgain, onMenu }) {
  return (
    <div className="mp-dash">
      {stats.completed && (
        <div className="mp-confetti" aria-hidden="true">
          {confetti.map((b) => (
            <i key={b.id} style={{ left: `${b.x}%`, animationDelay: `${b.delay}s`, animationDuration: `${b.dur}s`, background: `hsl(${b.hue} 70% 60%)`, borderRadius: b.rect ? '2px' : '50%' }} />
          ))}
        </div>
      )}
      <span className="mp-dash-kicker">Session complete</span>
      <div className="mp-masterpiece" style={{ backgroundImage: artwork.bg }}>
        <span>{artwork.name}</span>
      </div>
      <div className="mp-rating" style={{ color: stats.rating.color }}>{stats.rating.dot} {stats.rating.name}</div>
      <div className="mp-dash-grid">
        <Cell label="Artwork" value={stats.completed ? 'Restored' : 'In progress'} good={stats.completed} />
        <Cell label="Sections" value={stats.done} good />
        <Cell label="Missed" value={stats.missed} />
        <Cell label="Accuracy" value={`${stats.accuracy}%`} good />
        <Cell label="Avg hold" value={`${stats.avgHold}s`} />
        <Cell label="Reach" value={`${stats.reach}`} />
        <Cell label="Longest streak" value={stats.longest} />
        <Cell label="Duration" value={fmtTime(stats.duration)} />
      </div>
      <div className="mp-dash-actions">
        <button type="button" className="mp-btn mp-btn--primary" onClick={onPlayAgain}>Paint again</button>
        <button type="button" className="mp-btn" onClick={onMenu}>Continue trail</button>
      </div>
    </div>
  );
}

function Cell({ label, value, good }) {
  return (
    <div className={`mp-cell-stat ${good ? 'good' : ''}`}>
      <span className="mp-cell-val">{value}</span>
      <span className="mp-cell-label">{label}</span>
    </div>
  );
}

function fresh(total) {
  return {
    restored: Array(total).fill(false),
    active: -1,
    done: 0,
    misses: 0,
    streak: 0,
    longest: 0,
    hold: 0,
    timeLeft: 0,
    holdSum: 0,
    holdCount: 0,
    reach: 0,
    lastX: 0.5,
    lastY: 0.5,
    elapsed: 0,
    presented: 0,
    raf: 0,
    last: 0,
    running: false,
  };
}

function pickNext(s) {
  const remaining = [];
  for (let i = 0; i < s.restored.length; i += 1) if (!s.restored[i]) remaining.push(i);
  if (remaining.length === 0) { s.active = -1; return; }
  s.active = remaining[Math.floor(Math.random() * remaining.length)];
  s.hold = 0;
  s.presented += 1;
  // Generous window that shrinks a little as more sections are done.
  s.timeLeft = Math.max(4.5, 8 - s.presented * 0.25);
}

function cellRect(i) {
  const col = i % COLS;
  const row = Math.floor(i / COLS);
  const w = 100 / COLS;
  const h = 100 / ROWS;
  return { x: col * w, y: row * h, w, h };
}
function cellCenter(i) {
  const r = cellRect(i);
  return { x: r.x + r.w / 2, y: r.y + r.h / 2 };
}

function ratingFor(acc, completed) {
  if (completed && acc >= 90) return { name: 'Master Artist', dot: '🎨', color: '#a05bd6' };
  if (acc >= 80) return { name: 'Skilled Painter', dot: '🖌️', color: '#2f9bd8' };
  if (acc >= 65) return { name: 'Creative Explorer', dot: '🌟', color: '#e8b53b' };
  if (acc >= 45) return { name: 'Great Progress', dot: '💙', color: '#3f8fd0' };
  return { name: 'Keep Creating', dot: '❤️', color: '#e2483d' };
}

function fmtTime(sec) {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  return `${m}:${String(s % 60).padStart(2, '0')}`;
}
