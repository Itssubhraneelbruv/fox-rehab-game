import { useCallback, useEffect, useRef, useState } from 'react';
import './SnipperGame.css';

/**
 * "Snipper" — a calming rehab game for pinch strength + left/right arm control.
 *
 * Decoupled from computer vision. Inputs:
 *   snipDetected  : boolean  — pulses true on a fresh snip (pinch) gesture
 *   handDirection : 'left' | 'right' | 'none'
 *
 * A snip while a cage is active frees the bird — unless the hand is clearly
 * moving the OPPOSITE way (that's the only "wrong" case). Forgiving by design.
 */

const MAX_CAGES = 20;
const MAX_MISSES = 7;
const BIRDS = ['🐦', '🐤', '🦜', '🐧', '🕊️', '🦉'];

export default function SnipperGame({
  snipDetected = false,
  handDirection = 'none',
  freeGoal = 0,
  onFree,
  onGoalReached,
  onExit,
}) {
  const [phase, setPhase] = useState('countdown');
  const [countText, setCountText] = useState('3');
  const [cage, setCage] = useState(null);
  const [birds, setBirds] = useState([]);
  const [feathers, setFeathers] = useState([]);
  const [sparkles, setSparkles] = useState([]);
  const [floaters, setFloaters] = useState([]);
  const [wrongFx, setWrongFx] = useState(false);
  const [shake, setShake] = useState(false);
  const [missFlash, setMissFlash] = useState(false);
  const [required, setRequired] = useState('left');
  const [hud, setHud] = useState({ presented: 0, score: 0, misses: 0, elapsed: 0 });
  const [stats, setStats] = useState(null);

  const snipRef = useRef(false);
  const dirRef = useRef('none');
  useEffect(() => { snipRef.current = snipDetected; }, [snipDetected]);
  useEffect(() => { dirRef.current = handDirection; }, [handDirection]);

  const g = useRef(null);
  if (!g.current) g.current = fresh();

  const finishGame = useCallback(() => {
    const s = g.current;
    s.running = false;
    const acc = s.presented ? Math.round((s.freed / s.presented) * 100) : 0;
    setStats({
      presented: s.presented,
      freed: s.freed,
      missed: s.missedCages,
      wrong: s.wrong,
      accuracy: acc,
      longest: s.longest,
      avgReaction: s.reactionCount ? Math.round(s.reactionSum / s.reactionCount) : 0,
      left: s.leftSnips,
      right: s.rightSnips,
      duration: Math.round(s.elapsed),
      rating: ratingFor(acc),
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
    if (!s.cage && s.spawnDelay <= 0) spawnCage(s);

    const feather = (x, y) => {
      const id = Date.now() + Math.random();
      const bits = Array.from({ length: 10 }, (_, i) => ({
        id: `${id}-f-${i}`,
        x, y,
        dx: (Math.random() - 0.5) * 120,
        dy: 30 + Math.random() * 80,
        rot: Math.random() * 360,
        hue: [12, 45, 200, 150, 330][i % 5],
      }));
      setFeathers((f) => [...f, ...bits]);
      window.setTimeout(() => setFeathers((f) => f.filter((b) => !bits.some((n) => n.id === b.id))), 1100);
    };
    const sparkle = (x, y) => {
      const id = Date.now() + Math.random();
      const bits = Array.from({ length: 8 }, (_, i) => {
        const a = (Math.PI * 2 * i) / 8;
        return { id: `${id}-s-${i}`, x, y, dx: Math.cos(a) * 46, dy: Math.sin(a) * 46 };
      });
      setSparkles((p) => [...p, ...bits]);
      window.setTimeout(() => setSparkles((p) => p.filter((b) => !bits.some((n) => n.id === b.id))), 640);
    };
    const float = (x, y) => {
      const id = Date.now() + Math.random();
      setFloaters((f) => [...f, { id, x, y }]);
      window.setTimeout(() => setFloaters((f) => f.filter((n) => n.id !== id)), 820);
    };
    const flyBird = (x, y, emoji) => {
      const id = Date.now() + Math.random();
      const dir = Math.random() < 0.5 ? -1 : 1;
      setBirds((b) => [...b, { id, x, y, dir, emoji }]);
      window.setTimeout(() => setBirds((b) => b.filter((n) => n.id !== id)), 1600);
    };
    const doShake = () => { setShake(true); window.setTimeout(() => setShake(false), 300); };

    const handleSnip = (dir, now) => {
      const c = s.cage;
      if (dir === 'left') s.leftSnips += 1;
      else if (dir === 'right') s.rightSnips += 1;
      if (!c || c.status !== 'active') return;

      const opposite = dir !== 'none' && dir !== c.requiredDir;
      if (opposite) {
        // Only clear "wrong": snipping while moving the other way.
        c.status = 'wrong';
        s.wrong += 1;
        s.streak = 0;
        setWrongFx(true);
        setMissFlash(true);
        doShake();
        window.setTimeout(() => setWrongFx(false), 700);
        window.setTimeout(() => setMissFlash(false), 420);
        s.spawnDelay = 700;
        return;
      }
      // Correct direction (or 'none' — forgiving) → free the bird.
      c.status = 'freed';
      s.freed += 1;
      s.score += 1;
      s.streak += 1;
      s.longest = Math.max(s.longest, s.streak);
      if (c.enteredAt) { s.reactionSum += now - c.enteredAt; s.reactionCount += 1; }
      feather(c.x, c.y);
      sparkle(c.x, c.y);
      float(c.x, c.y - 6);
      flyBird(c.x, c.y, c.emoji);
      if (freeGoal && s.freed === freeGoal) onGoalReached?.();
      onFree?.();
      s.spawnDelay = 650;
    };

    const tick = (now) => {
      if (!s.running) return;
      const dt = Math.min(0.05, (now - s.last) / 1000);
      s.last = now;
      s.elapsed += dt;

      const snip = snipRef.current;
      if (snip && !s.prevSnip) handleSnip(dirRef.current, now);
      s.prevSnip = snip;

      const c = s.cage;
      if (c) {
        c.sway += dt;
        if (c.status === 'active') {
          // Cages drift slowly downward the whole time (never stationary).
          c.y += c.vy * dt;
          if (!c.enteredAt && c.y > 6) c.enteredAt = now;
          if (c.y > 104) {
            c.status = 'gone';
            c.goneAt = now;
            s.missedCages += 1;
            s.streak = 0;
            setMissFlash(true);
            window.setTimeout(() => setMissFlash(false), 420);
          }
        } else {
          // freed / wrong / gone → brief exit, then next cage.
          c.exit = (c.exit ?? 0) + dt;
          if (c.exit > 0.5) { s.cage = null; }
        }
      } else {
        s.spawnDelay -= dt * 1000;
        if (s.spawnDelay <= 0 && s.presented < MAX_CAGES) spawnCage(s);
      }

      const misses = s.missedCages + s.wrong;
      setCage(s.cage ? { ...s.cage } : null);
      setRequired(s.nextDir);
      setHud({ presented: s.presented, score: s.score, misses, elapsed: s.elapsed });

      const ended = misses >= MAX_MISSES || (s.presented >= MAX_CAGES && !s.cage);
      if (ended) { finishGame(); return; }
      s.raf = requestAnimationFrame(tick);
    };

    s.raf = requestAnimationFrame(tick);
    return () => { s.running = false; cancelAnimationFrame(s.raf); };
  }, [phase, freeGoal, onFree, onGoalReached, finishGame]);

  const restart = () => {
    g.current = fresh();
    setCage(null); setBirds([]); setFeathers([]); setSparkles([]); setFloaters([]);
    setHud({ presented: 0, score: 0, misses: 0, elapsed: 0 });
    setRequired('left'); setStats(null); setPhase('countdown');
  };

  const misses = hud.misses;
  const resolved = hud.score + misses;
  const accuracy = resolved ? Math.round((hud.score / resolved) * 100) : 100;

  return (
    <div className="snp">
      <div className={`snp-card ${shake ? 'shake' : ''}`}>
        {phase !== 'over' && (
          <>
            <div className="snp-top">
              <Stat label="Cages" value={`${hud.presented}/${MAX_CAGES}`} />
              <Stat label="Rescued" value={hud.score} accent />
              <Stat label="Accuracy" value={`${accuracy}%`} />
              <Stat label="Misses" value={`${misses}/${MAX_MISSES}`} danger={misses >= 5} flash={missFlash} />
              <Stat label="Time" value={fmtTime(hud.elapsed)} />
            </div>

            <div className="snp-progress">
              <div className="snp-progress-bar"><i style={{ width: `${(hud.presented / MAX_CAGES) * 100}%` }} /></div>
            </div>

            <div className={`snp-arena ${wrongFx ? 'is-wrong' : ''}`}>
              <div className="snp-forest" aria-hidden="true">
                <span className="snp-tree snp-tree--1" />
                <span className="snp-tree snp-tree--2" />
                <span className="snp-tree snp-tree--3" />
                <i className="snp-leaf snp-leaf--1" />
                <i className="snp-leaf snp-leaf--2" />
                <i className="snp-leaf snp-leaf--3" />
                <div className="snp-sun" />
              </div>

              <div className={`snp-arrow snp-arrow--${required}`} key={required}>
                <span>{required === 'left' ? '←' : '→'}</span>
                <em>Snip {required === 'left' ? 'Left' : 'Right'}</em>
              </div>

              {cage && (
                <div
                  className={`snp-cage snp-cage--${cage.status}`}
                  style={{
                    left: `${cage.x}%`,
                    top: `${cage.y}%`,
                    transform: `translate(-50%, -50%) rotate(${Math.sin(cage.sway * 1.6) * 4}deg)`,
                  }}
                >
                  <span className="snp-cage-rope" />
                  <div className="snp-cage-body">
                    <span className="snp-cage-bird">{cage.emoji}</span>
                    <span className="snp-cage-bars" />
                    <span className="snp-cage-lock" />
                  </div>
                  {cage.status === 'active' && (
                    <div className={`snp-cage-tag snp-cage-tag--${cage.requiredDir}`}>
                      {cage.requiredDir === 'left' ? '← Snip Left' : 'Snip Right →'}
                    </div>
                  )}
                  {cage.status === 'wrong' && <div className={`snp-cage-hint snp-cage-hint--${cage.requiredDir}`}>{cage.requiredDir === 'left' ? '←' : '→'}</div>}
                </div>
              )}

              {birds.map((b) => (
                <span key={b.id} className="snp-flybird" style={{ left: `${b.x}%`, top: `${b.y}%`, ['--dir']: b.dir }}>{b.emoji}</span>
              ))}
              {feathers.map((f) => (
                <i key={f.id} className="snp-feather" style={{ left: `${f.x}%`, top: `${f.y}%`, ['--dx']: `${f.dx}px`, ['--dy']: `${f.dy}px`, ['--rot']: `${f.rot}deg`, background: `hsl(${f.hue} 70% 65%)` }} />
              ))}
              {sparkles.map((p) => (
                <i key={p.id} className="snp-spark" style={{ left: `${p.x}%`, top: `${p.y}%`, ['--dx']: `${p.dx}px`, ['--dy']: `${p.dy}px` }} />
              ))}
              {floaters.map((f) => (
                <span key={f.id} className="snp-floater" style={{ left: `${f.x}%`, top: `${f.y}%` }}>+1</span>
              ))}
              {wrongFx && <div className="snp-wrong">Wrong Direction</div>}
              {phase === 'countdown' && <div className="snp-countdown"><span key={countText}>{countText}</span></div>}
            </div>
          </>
        )}

        {phase === 'over' && stats && (
          <Dashboard stats={stats} onPlayAgain={restart} onMenu={() => onExit?.('menu')} />
        )}
      </div>
    </div>
  );
}

function Stat({ label, value, accent, danger, flash }) {
  return (
    <div className={`snp-stat ${accent ? 'accent' : ''} ${danger ? 'danger' : ''} ${flash ? 'flash' : ''}`}>
      <span className="snp-stat-val">{value}</span>
      <span className="snp-stat-label">{label}</span>
    </div>
  );
}

function Dashboard({ stats, onPlayAgain, onMenu }) {
  return (
    <div className="snp-dash">
      <span className="snp-dash-kicker">Session complete</span>
      <div className="snp-rating" style={{ color: stats.rating.color }}>{stats.rating.dot} {stats.rating.name}</div>
      <div className="snp-dash-grid">
        <Cell label="Presented" value={stats.presented} />
        <Cell label="Rescued" value={stats.freed} good />
        <Cell label="Missed" value={stats.missed} />
        <Cell label="Wrong dir" value={stats.wrong} />
        <Cell label="Accuracy" value={`${stats.accuracy}%`} good />
        <Cell label="Longest streak" value={stats.longest} />
        <Cell label="Avg reaction" value={`${stats.avgReaction} ms`} />
        <Cell label="Left / Right" value={`${stats.left} / ${stats.right}`} />
        <Cell label="Duration" value={fmtTime(stats.duration)} />
      </div>
      <div className="snp-dash-actions">
        <button type="button" className="snp-btn snp-btn--primary" onClick={onPlayAgain}>Play again</button>
        <button type="button" className="snp-btn" onClick={onMenu}>Continue trail</button>
      </div>
    </div>
  );
}

function Cell({ label, value, good }) {
  return (
    <div className={`snp-cell ${good ? 'good' : ''}`}>
      <span className="snp-cell-val">{value}</span>
      <span className="snp-cell-label">{label}</span>
    </div>
  );
}

function fresh() {
  return {
    cage: null,
    nextDir: 'left',
    presented: 0,
    score: 0,
    freed: 0,
    missedCages: 0,
    wrong: 0,
    streak: 0,
    longest: 0,
    leftSnips: 0,
    rightSnips: 0,
    reactionSum: 0,
    reactionCount: 0,
    elapsed: 0,
    spawnDelay: 500,
    prevSnip: false,
    raf: 0,
    last: 0,
    running: false,
  };
}

function spawnCage(s) {
  const requiredDir = s.nextDir;
  s.nextDir = requiredDir === 'left' ? 'right' : 'left';
  // Cages slowly fall from the top; fall speed rises gently over the session,
  // so the reaction window shrinks while staying calm and generous.
  const vy = Math.min(32, 14 + s.presented * 0.9); // % per second
  s.cage = {
    id: Date.now(),
    emoji: BIRDS[Math.floor(Math.random() * BIRDS.length)],
    x: 26 + Math.random() * 48,
    y: -10,
    vy,
    requiredDir,
    sway: Math.random() * Math.PI,
    status: 'active',
    enteredAt: 0,
  };
  s.presented += 1;
}

function ratingFor(acc) {
  if (acc >= 90) return { name: 'Excellent Progress', dot: '🟢', color: '#2fbf71' };
  if (acc >= 75) return { name: 'Great Progress', dot: '🔵', color: '#2f9bd8' };
  if (acc >= 60) return { name: 'Good Session', dot: '🟡', color: '#e8b53b' };
  if (acc >= 40) return { name: 'Keep Practicing', dot: '🟠', color: '#e8843b' };
  return { name: 'Nice Effort — See You Next Session', dot: '❤️', color: '#e2483d' };
}

function fmtTime(sec) {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  return `${m}:${String(s % 60).padStart(2, '0')}`;
}
