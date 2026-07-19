import { useCallback, useEffect, useRef, useState } from 'react';
import './LighthouseGame.css';

/**
 * "Lighthouse Keeper" — calm rehab game for controlled head/neck movement.
 *
 * Decoupled from computer vision. Inputs:
 *   headDirection : 'left' | 'right' | 'up' | 'down' | 'center'
 *
 * Face the ship's beacon direction and hold ~1s to guide it safely.
 * Very forgiving: minor shaking is tolerated (hold decays slowly).
 */

const MAX_SHIPS = 20;
const MAX_MISSES = 7;
const HOLD_NEEDED = 1.0; // seconds to lock on
const WRONG_NEEDED = 1.4; // seconds facing a wrong cardinal = a miss
const SEQUENCE = ['center', 'left', 'center', 'right', 'center', 'up', 'center', 'down'];
const SHIP_EMOJIS = ['⛵', '🚤', '🛶', '🚢', '⛴️'];

export default function LighthouseGame({
  headDirection = 'center',
  guideGoal = 0,
  onGuide,
  onGoalReached,
  onExit,
}) {
  const [phase, setPhase] = useState('countdown');
  const [countText, setCountText] = useState('3');
  const [ship, setShip] = useState(null);
  const [beamAngle, setBeamAngle] = useState(0);
  const [beamBright, setBeamBright] = useState(false);
  const [floaters, setFloaters] = useState([]);
  const [sparkles, setSparkles] = useState([]);
  const [wrongFx, setWrongFx] = useState(false);
  const [missFlash, setMissFlash] = useState(false);
  const [required, setRequired] = useState('center');
  const [holdPct, setHoldPct] = useState(0);
  const [hud, setHud] = useState({ presented: 0, score: 0, misses: 0, elapsed: 0 });
  const [stats, setStats] = useState(null);

  const dirRef = useRef(headDirection);
  useEffect(() => { dirRef.current = headDirection; }, [headDirection]);

  const g = useRef(null);
  if (!g.current) g.current = fresh();

  const finishGame = useCallback(() => {
    const s = g.current;
    s.running = false;
    const acc = s.presented ? Math.round((s.guided / s.presented) * 100) : 0;
    setStats({
      presented: s.presented,
      guided: s.guided,
      missed: s.missed,
      accuracy: acc,
      avgHold: s.holdCount ? (s.holdSum / s.holdCount).toFixed(1) : '0.0',
      left: s.counts.left,
      right: s.counts.right,
      up: s.counts.up,
      down: s.counts.down,
      longest: s.longest,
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
    if (!s.ship && s.spawnDelay <= 0) spawnShip(s);

    const sparkle = (x, y) => {
      const id = Date.now() + Math.random();
      const bits = Array.from({ length: 10 }, (_, i) => {
        const a = (Math.PI * 2 * i) / 10;
        return { id: `${id}-${i}`, x, y, dx: Math.cos(a) * 50, dy: Math.sin(a) * 50 };
      });
      setSparkles((p) => [...p, ...bits]);
      window.setTimeout(() => setSparkles((p) => p.filter((b) => !bits.some((n) => n.id === b.id))), 700);
    };
    const float = (x, y) => {
      const id = Date.now() + Math.random();
      setFloaters((f) => [...f, { id, x, y }]);
      window.setTimeout(() => setFloaters((f) => f.filter((n) => n.id !== id)), 820);
    };

    const succeed = (sp) => {
      sp.status = 'guided';
      s.guided += 1;
      s.score += 1;
      s.streak += 1;
      s.longest = Math.max(s.longest, s.streak);
      s.holdSum += HOLD_NEEDED; s.holdCount += 1;
      if (sp.required !== 'center') s.counts[sp.required] += 1;
      setBeamBright(true);
      window.setTimeout(() => setBeamBright(false), 700);
      sparkle(50, 52);
      float(sp.x, sp.y - 6);
      if (guideGoal && s.guided === guideGoal) onGoalReached?.();
      onGuide?.();
      s.spawnDelay = 650;
    };

    const fail = (sp, wrong) => {
      sp.status = 'missed';
      s.missed += 1;
      s.streak = 0;
      setMissFlash(true);
      window.setTimeout(() => setMissFlash(false), 420);
      if (wrong) {
        setWrongFx(true);
        window.setTimeout(() => setWrongFx(false), 800);
      }
      s.spawnDelay = 700;
    };

    const tick = (now) => {
      if (!s.running) return;
      const dt = Math.min(0.05, (now - s.last) / 1000);
      s.last = now;
      s.elapsed += dt;

      const dir = dirRef.current;
      // Beam follows the looked direction smoothly.
      const targetAngle = BEAM_ANGLE[dir] ?? 0;
      s.beam += (targetAngle - s.beam) * Math.min(1, dt * 8);

      const sp = s.ship;
      if (sp && sp.status === 'active') {
        sp.t += dt;
        // Correct facing accumulates hold; brief shakes decay slowly.
        if (dir === sp.required) {
          sp.hold += dt;
          sp.wrongHold = Math.max(0, sp.wrongHold - dt);
        } else {
          sp.hold = Math.max(0, sp.hold - dt * 0.6);
          const wrongCardinal = dir !== 'center' && dir !== sp.required;
          sp.wrongHold = wrongCardinal ? sp.wrongHold + dt : Math.max(0, sp.wrongHold - dt * 0.8);
        }

        if (sp.hold >= HOLD_NEEDED) succeed(sp);
        else if (sp.wrongHold >= WRONG_NEEDED) fail(sp, true);
        else {
          sp.timeLeft -= dt;
          if (sp.timeLeft <= 0) fail(sp, false);
        }
      } else if (sp) {
        sp.exit = (sp.exit ?? 0) + dt;
        if (sp.exit > 0.5) s.ship = null;
      } else {
        s.spawnDelay -= dt * 1000;
        if (s.spawnDelay <= 0 && s.presented < MAX_SHIPS) spawnShip(s);
      }

      setBeamAngle(s.beam);
      setShip(s.ship ? { ...s.ship } : null);
      setRequired(s.ship ? s.ship.required : s.nextRequired);
      setHoldPct(s.ship && s.ship.status === 'active' ? Math.min(1, s.ship.hold / HOLD_NEEDED) : 0);
      setHud({ presented: s.presented, score: s.score, misses: s.missed, elapsed: s.elapsed });

      const ended = s.missed >= MAX_MISSES || (s.presented >= MAX_SHIPS && !s.ship);
      if (ended) { finishGame(); return; }
      s.raf = requestAnimationFrame(tick);
    };

    s.raf = requestAnimationFrame(tick);
    return () => { s.running = false; cancelAnimationFrame(s.raf); };
  }, [phase, guideGoal, onGuide, onGoalReached, finishGame]);

  const restart = () => {
    g.current = fresh();
    setShip(null); setFloaters([]); setSparkles([]);
    setHud({ presented: 0, score: 0, misses: 0, elapsed: 0 });
    setRequired('center'); setHoldPct(0); setStats(null); setPhase('countdown');
  };

  const misses = hud.misses;
  const resolved = hud.score + misses;
  const accuracy = resolved ? Math.round((hud.score / resolved) * 100) : 100;

  return (
    <div className="lh">
      <div className="lh-card">
        {phase !== 'over' && (
          <>
            <div className="lh-top">
              <Stat label="Ships" value={`${hud.presented}/${MAX_SHIPS}`} />
              <Stat label="Guided" value={hud.score} accent />
              <Stat label="Accuracy" value={`${accuracy}%`} />
              <Stat label="Misses" value={`${misses}/${MAX_MISSES}`} danger={misses >= 5} flash={missFlash} />
              <Stat label="Time" value={fmtTime(hud.elapsed)} />
            </div>

            <div className="lh-progress"><div className="lh-progress-bar"><i style={{ width: `${(hud.presented / MAX_SHIPS) * 100}%` }} /></div></div>

            <div className={`lh-arena ${wrongFx ? 'is-wrong' : ''}`}>
              <div className="lh-sky" aria-hidden="true">
                <i className="lh-star" style={{ left: '18%', top: '14%' }} />
                <i className="lh-star" style={{ left: '40%', top: '9%', animationDelay: '-1s' }} />
                <i className="lh-star" style={{ left: '66%', top: '16%', animationDelay: '-2s' }} />
                <i className="lh-star" style={{ left: '82%', top: '10%', animationDelay: '-1.5s' }} />
                <div className="lh-moon" />
                <div className="lh-cloud lh-cloud--1" />
                <div className="lh-cloud lh-cloud--2" />
              </div>
              <div className="lh-sea" aria-hidden="true">
                <span className="lh-wave lh-wave--1" />
                <span className="lh-wave lh-wave--2" />
                <span className="lh-moonpath" />
              </div>

              <div className={`lh-prompt lh-prompt--${required}`} key={required}>
                <span>{ARROW[required]}</span>
                <em>{required === 'center' ? 'Look Center' : `Look ${cap(required)}`}</em>
              </div>

              {/* Lighthouse + beam */}
              <div className="lh-house">
                <div
                  className={`lh-beam ${beamBright ? 'is-bright' : ''}`}
                  style={{ transform: `translateX(-50%) rotate(${beamAngle}deg)` }}
                />
                <div className="lh-tower">
                  <span className="lh-lamp" />
                  <span className="lh-stripe" />
                  <span className="lh-base" />
                </div>
              </div>

              {ship && (
                <div
                  className={`lh-ship lh-ship--${ship.status}`}
                  style={{ left: `${ship.x}%`, top: `${ship.y}%` }}
                >
                  <span className="lh-ship-emoji">{ship.emoji}</span>
                  {ship.status === 'active' && (
                    <div className="lh-ship-hold"><i style={{ width: `${Math.min(100, (ship.hold / HOLD_NEEDED) * 100)}%` }} /></div>
                  )}
                </div>
              )}

              {sparkles.map((p) => (
                <i key={p.id} className="lh-spark" style={{ left: `${p.x}%`, top: `${p.y}%`, ['--dx']: `${p.dx}px`, ['--dy']: `${p.dy}px` }} />
              ))}
              {floaters.map((f) => (
                <span key={f.id} className="lh-floater" style={{ left: `${f.x}%`, top: `${f.y}%` }}>+1</span>
              ))}

              <div className="lh-holdring" style={{ opacity: holdPct > 0 ? 1 : 0 }}>
                <svg viewBox="0 0 40 40"><circle cx="20" cy="20" r="17" className="lh-holdring-track" /><circle cx="20" cy="20" r="17" className="lh-holdring-fill" style={{ strokeDashoffset: 107 - 107 * holdPct }} /></svg>
              </div>

              {wrongFx && <div className="lh-wrong">Look {cap(required)} <span>{ARROW[required]}</span></div>}
              {phase === 'countdown' && <div className="lh-countdown"><span key={countText}>{countText}</span></div>}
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
    <div className={`lh-stat ${accent ? 'accent' : ''} ${danger ? 'danger' : ''} ${flash ? 'flash' : ''}`}>
      <span className="lh-stat-val">{value}</span>
      <span className="lh-stat-label">{label}</span>
    </div>
  );
}

function Dashboard({ stats, onPlayAgain, onMenu }) {
  return (
    <div className="lh-dash">
      <span className="lh-dash-kicker">Session complete</span>
      <div className="lh-rating" style={{ color: stats.rating.color }}>{stats.rating.dot} {stats.rating.name}</div>
      <div className="lh-dash-grid">
        <Cell label="Presented" value={stats.presented} />
        <Cell label="Guided" value={stats.guided} good />
        <Cell label="Missed" value={stats.missed} />
        <Cell label="Accuracy" value={`${stats.accuracy}%`} good />
        <Cell label="Avg hold" value={`${stats.avgHold}s`} />
        <Cell label="Longest streak" value={stats.longest} />
        <Cell label="Left / Right" value={`${stats.left} / ${stats.right}`} />
        <Cell label="Up / Down" value={`${stats.up} / ${stats.down}`} />
        <Cell label="Duration" value={fmtTime(stats.duration)} />
      </div>
      <div className="lh-dash-actions">
        <button type="button" className="lh-btn lh-btn--primary" onClick={onPlayAgain}>Play again</button>
        <button type="button" className="lh-btn" onClick={onMenu}>Continue trail</button>
      </div>
    </div>
  );
}

function Cell({ label, value, good }) {
  return (
    <div className={`lh-cell ${good ? 'good' : ''}`}>
      <span className="lh-cell-val">{value}</span>
      <span className="lh-cell-label">{label}</span>
    </div>
  );
}

const ARROW = { left: '←', right: '→', up: '↑', down: '↓', center: '◎' };
// Beam points up at 0°; 'down' dips toward a ship near the water in front of
// the lighthouse (offset so it isn't hidden behind the tower).
const BEAM_ANGLE = { center: 0, left: -60, right: 60, up: 0, down: 148 };
const SHIP_POS = {
  left: { x: 14, y: 58 },
  right: { x: 86, y: 58 },
  up: { x: 50, y: 20 },
  down: { x: 68, y: 88 },
  center: { x: 50, y: 44 },
};

function fresh() {
  return {
    ship: null,
    seqIndex: 0,
    nextRequired: SEQUENCE[0],
    presented: 0,
    score: 0,
    guided: 0,
    missed: 0,
    streak: 0,
    longest: 0,
    counts: { left: 0, right: 0, up: 0, down: 0 },
    holdSum: 0,
    holdCount: 0,
    elapsed: 0,
    beam: 0,
    spawnDelay: 400,
    raf: 0,
    last: 0,
    running: false,
  };
}

function spawnShip(s) {
  const required = SEQUENCE[s.seqIndex % SEQUENCE.length];
  s.seqIndex += 1;
  s.nextRequired = SEQUENCE[s.seqIndex % SEQUENCE.length];
  const pos = SHIP_POS[required] ?? SHIP_POS.center;
  const window = Math.max(4.5, 8 - s.presented * 0.16); // generous, gentle shrink
  s.ship = {
    id: Date.now(),
    emoji: SHIP_EMOJIS[Math.floor(Math.random() * SHIP_EMOJIS.length)],
    required,
    x: pos.x,
    y: pos.y,
    hold: 0,
    wrongHold: 0,
    t: 0,
    timeLeft: window,
    status: 'active',
  };
  s.presented += 1;
}

function ratingFor(acc) {
  if (acc >= 90) return { name: 'Excellent Navigation', dot: '🟢', color: '#2fbf71' };
  if (acc >= 75) return { name: 'Great Progress', dot: '🔵', color: '#2f9bd8' };
  if (acc >= 60) return { name: 'Good Session', dot: '🟡', color: '#e8b53b' };
  if (acc >= 40) return { name: 'Keep Practicing', dot: '🟠', color: '#e8843b' };
  return { name: 'Nice Effort — See You Next Session', dot: '❤️', color: '#e2483d' };
}

function cap(s) { return s.charAt(0).toUpperCase() + s.slice(1); }
function fmtTime(sec) {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  return `${m}:${String(s % 60).padStart(2, '0')}`;
}
