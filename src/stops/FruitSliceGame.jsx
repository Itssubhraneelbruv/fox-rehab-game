import { useCallback, useEffect, useRef, useState } from 'react';
import './FruitSliceGame.css';

/**
 * Polished 2D fruit-slicing hand-movement game.
 *
 * Fully decoupled from computer vision. It consumes one input:
 *   swipeDirection : 'left' | 'right' | 'none'
 * A swipe event is any transition from 'none' → 'left'/'right'.
 *
 * Props:
 *   swipeDirection : string
 *   sliceGoal      : number   — correct slices that mark the linked drill done
 *   onSlice()                 — fired on each correct slice
 *   onGoalReached()           — fired once when correct slices hit sliceGoal
 *   onExit(reason)            — 'continue' | 'menu'
 */

const MAX_FRUITS = 20;
const MAX_MISSES = 7;
const FRUITS = ['🍉', '🍊', '🍎', '🍇', '🍑', '🥝', '🍓', '🍍'];
const HALF_BG = {
  '🍉': '#e8506b',
  '🍊': '#f7a83b',
  '🍎': '#e2483d',
  '🍇': '#7d54c9',
  '🍑': '#f6a68a',
  '🥝': '#8fbf4b',
  '🍓': '#e8506b',
  '🍍': '#f2cf4a',
};

export default function FruitSliceGame({
  swipeDirection = 'none',
  sliceGoal = 0,
  onSlice,
  onGoalReached,
  onExit,
}) {
  const [phase, setPhase] = useState('countdown'); // countdown | playing | over
  const [countText, setCountText] = useState('3');
  const [fruit, setFruit] = useState(null);
  const [halves, setHalves] = useState([]);
  const [particles, setParticles] = useState([]);
  const [floaters, setFloaters] = useState([]);
  const [combo, setCombo] = useState(null);
  const [wrongFx, setWrongFx] = useState(false);
  const [shake, setShake] = useState(false);
  const [missFlash, setMissFlash] = useState(false);
  const [hud, setHud] = useState({ presented: 0, score: 0, misses: 0, elapsed: 0 });
  const [required, setRequired] = useState('left');
  const [stats, setStats] = useState(null);

  const swipeRef = useRef('none');
  useEffect(() => {
    swipeRef.current = swipeDirection;
  }, [swipeDirection]);

  const g = useRef(null);
  if (!g.current) g.current = freshState();

  const finishGame = useCallback(() => {
    const s = g.current;
    s.running = false;
    const acc = s.presented ? Math.round((s.sliced / s.presented) * 100) : 0;
    const avgReaction = s.reactionCount ? Math.round(s.reactionSum / s.reactionCount) : 0;
    setStats({
      presented: s.presented,
      sliced: s.sliced,
      missed: s.missedFruits,
      wrong: s.wrong,
      accuracy: acc,
      longest: s.longest,
      avgReaction,
      left: s.leftSwipes,
      right: s.rightSwipes,
      duration: Math.round(s.elapsed),
      rating: ratingFor(acc),
    });
    setPhase('over');
  }, []);

  // Countdown
  useEffect(() => {
    if (phase !== 'countdown') return undefined;
    let n = 3;
    setCountText('3');
    const id = window.setInterval(() => {
      n -= 1;
      if (n > 0) setCountText(String(n));
      else if (n === 0) setCountText('Go!');
      else {
        window.clearInterval(id);
        setPhase('playing');
      }
    }, 750);
    return () => window.clearInterval(id);
  }, [phase]);

  // Main loop
  useEffect(() => {
    if (phase !== 'playing') return undefined;
    const s = g.current;
    s.running = true;
    s.last = performance.now();
    if (!s.fruit && s.spawnDelay <= 0) spawnFruit(s);

    const burst = (x, y, color) => {
      const id = Date.now() + Math.random();
      const bits = Array.from({ length: 12 }, (_, i) => {
        const a = (Math.PI * 2 * i) / 12 + Math.random() * 0.5;
        const dist = 40 + Math.random() * 50;
        return {
          id: `${id}-${i}`,
          x,
          y,
          dx: Math.cos(a) * dist,
          dy: Math.sin(a) * dist - 20,
          color,
        };
      });
      setParticles((p) => [...p, ...bits]);
      window.setTimeout(
        () => setParticles((p) => p.filter((b) => !bits.some((n) => n.id === b.id))),
        760,
      );
    };

    const sliceHalves = (f) => {
      const id = Date.now();
      const base = { emoji: f.emoji, x: f.x, y: f.y, color: HALF_BG[f.emoji] ?? '#e8506b' };
      const pair = [
        { ...base, id: `${id}-l`, dir: -1 },
        { ...base, id: `${id}-r`, dir: 1 },
      ];
      setHalves((h) => [...h, ...pair]);
      window.setTimeout(() => setHalves((h) => h.filter((x) => !pair.some((n) => n.id === x.id))), 950);
    };

    const float = (x, y) => {
      const id = Date.now() + Math.random();
      setFloaters((f) => [...f, { id, x, y }]);
      window.setTimeout(() => setFloaters((f) => f.filter((n) => n.id !== id)), 800);
    };

    const doShake = () => {
      setShake(true);
      window.setTimeout(() => setShake(false), 320);
    };

    const handleSwipe = (dir, now) => {
      const f = s.fruit;
      if (dir === 'left') s.leftSwipes += 1;
      if (dir === 'right') s.rightSwipes += 1;
      if (!f || f.status !== 'active') return;

      // Rehab-forgiving: any swipe in the correct general direction while the
      // fruit is on screen slices it — no path or intersection required.
      if (dir === f.requiredDir) {
        f.status = 'sliced';
        s.sliced += 1;
        s.score += 1;
        s.streak += 1;
        s.longest = Math.max(s.longest, s.streak);
        if (f.enteredAt) {
          s.reactionSum += now - f.enteredAt;
          s.reactionCount += 1;
        }
        sliceHalves(f);
        burst(f.x, f.y, HALF_BG[f.emoji] ?? '#e8506b');
        float(f.x, f.y);
        doShake();
        if (s.streak >= 3) {
          setCombo(`Combo x${s.streak}`);
          window.setTimeout(() => setCombo(null), 700);
        }
        onSlice?.();
        if (sliceGoal && s.sliced === sliceGoal) onGoalReached?.();
        s.fruit = null;
        s.spawnDelay = 550;
      } else {
        // Wrong direction — counts as a miss, fruit keeps falling.
        f.status = 'wrong';
        s.wrong += 1;
        s.streak = 0;
        setWrongFx(true);
        setMissFlash(true);
        doShake();
        window.setTimeout(() => setWrongFx(false), 520);
        window.setTimeout(() => setMissFlash(false), 420);
        s.spawnDelay = Math.max(s.spawnDelay, 350);
      }
    };

    const tick = (now) => {
      if (!s.running) return;
      const dt = Math.min(0.05, (now - s.last) / 1000);
      s.last = now;
      s.elapsed += dt;

      const swipe = swipeRef.current;
      if (swipe !== 'none' && s.prevSwipe === 'none') handleSwipe(swipe, now);
      s.prevSwipe = swipe;

      const f = s.fruit;
      if (f) {
        f.vy += s.gravity * dt;
        f.x += f.vx * dt;
        f.y += f.vy * dt;
        f.rot += f.rotSpeed * dt;
        if (!f.enteredAt && f.y < 70) f.enteredAt = now;

        // Off the bottom.
        if (f.y > 112) {
          if (f.status === 'active') {
            s.missedFruits += 1;
            s.streak = 0;
            setMissFlash(true);
            window.setTimeout(() => setMissFlash(false), 420);
          }
          s.fruit = null;
          s.spawnDelay = 450;
        }
      } else {
        s.spawnDelay -= dt * 1000;
        if (s.spawnDelay <= 0 && s.presented < MAX_FRUITS) spawnFruit(s);
      }

      const misses = s.missedFruits + s.wrong;
      setFruit(s.fruit ? { ...s.fruit } : null);
      setRequired(s.nextDir);
      setHud({ presented: s.presented, score: s.score, misses, elapsed: s.elapsed });

      const ended =
        misses >= MAX_MISSES ||
        (s.presented >= MAX_FRUITS && !s.fruit && s.spawnDelay <= 0);
      if (ended) {
        finishGame();
        return;
      }
      s.raf = requestAnimationFrame(tick);
    };

    s.raf = requestAnimationFrame(tick);
    return () => {
      s.running = false;
      cancelAnimationFrame(s.raf);
    };
  }, [phase, sliceGoal, onSlice, onGoalReached, finishGame]);

  const restart = () => {
    g.current = freshState();
    setFruit(null);
    setHalves([]);
    setParticles([]);
    setFloaters([]);
    setCombo(null);
    setStats(null);
    setHud({ presented: 0, score: 0, misses: 0, elapsed: 0 });
    setRequired('left');
    setPhase('countdown');
  };

  const misses = hud.misses;
  const resolved = hud.score + misses;
  const accuracy = resolved ? Math.round((hud.score / resolved) * 100) : 100;

  return (
    <div className="fsg">
      <div className={`fsg-card ${shake ? 'shake' : ''}`}>
        {phase !== 'over' && (
          <>
            <div className="fsg-top">
              <Stat label="Fruits" value={`${hud.presented}/${MAX_FRUITS}`} />
              <Stat label="Score" value={hud.score} accent />
              <Stat label="Accuracy" value={`${accuracy}%`} />
              <Stat label="Misses" value={`${misses}/${MAX_MISSES}`} danger={misses >= 5} flash={missFlash} />
              <Stat label="Time" value={fmtTime(hud.elapsed)} />
            </div>

            <div className="fsg-progress">
              <div className="fsg-progress-bar">
                <i style={{ width: `${(hud.presented / MAX_FRUITS) * 100}%` }} />
              </div>
            </div>

            <div className={`fsg-arena ${wrongFx ? 'is-wrong' : ''}`}>
              <Clouds />

              <div className={`fsg-arrow fsg-arrow--${required}`} key={required}>
                <span>{required === 'left' ? '←' : '→'}</span>
                <em>Slice {required === 'left' ? 'Left' : 'Right'}</em>
              </div>

              {fruit && fruit.status !== 'sliced' && (
                <div
                  className={`fsg-fruit ${fruit.status === 'wrong' ? 'is-wrong' : ''}`}
                  style={{ left: `${fruit.x}%`, top: `${fruit.y}%`, transform: `translate(-50%, -50%) rotate(${fruit.rot}deg)` }}
                >
                  <div className="fsg-fruit-glow" />
                  <span>{fruit.emoji}</span>
                  {fruit.status === 'active' && (
                    <div className={`fsg-fruit-tag fsg-fruit-tag--${fruit.requiredDir}`}>
                      {fruit.requiredDir === 'left' ? '← Slice Left' : 'Slice Right →'}
                    </div>
                  )}
                </div>
              )}

              {halves.map((h) => (
                <div
                  key={h.id}
                  className={`fsg-half fsg-half--${h.dir < 0 ? 'l' : 'r'}`}
                  style={{ left: `${h.x}%`, top: `${h.y}%`, ['--dir']: h.dir }}
                >
                  <span>{h.emoji}</span>
                </div>
              ))}

              {particles.map((b) => (
                <i
                  key={b.id}
                  className="fsg-particle"
                  style={{ left: `${b.x}%`, top: `${b.y}%`, background: b.color, ['--dx']: `${b.dx}px`, ['--dy']: `${b.dy}px` }}
                />
              ))}

              {floaters.map((f) => (
                <span key={f.id} className="fsg-floater" style={{ left: `${f.x}%`, top: `${f.y}%` }}>+1</span>
              ))}

              {combo && <div className="fsg-combo">{combo}</div>}
              {wrongFx && <div className="fsg-wrong">✕ Wrong Direction</div>}

              {phase === 'countdown' && (
                <div className="fsg-countdown"><span key={countText}>{countText}</span></div>
              )}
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

function Clouds() {
  return (
    <div className="fsg-clouds" aria-hidden="true">
      <i style={{ top: '12%', animationDuration: '26s' }} />
      <i style={{ top: '30%', animationDuration: '34s', animationDelay: '-8s' }} />
      <i style={{ top: '20%', animationDuration: '30s', animationDelay: '-16s' }} />
    </div>
  );
}

function Stat({ label, value, accent, danger, flash }) {
  return (
    <div className={`fsg-stat ${accent ? 'accent' : ''} ${danger ? 'danger' : ''} ${flash ? 'flash' : ''}`}>
      <span className="fsg-stat-val">{value}</span>
      <span className="fsg-stat-label">{label}</span>
    </div>
  );
}

function Dashboard({ stats, onPlayAgain, onMenu }) {
  return (
    <div className="fsg-dash">
      <span className="fsg-dash-kicker">Exercise complete</span>
      <div className="fsg-rating" style={{ color: stats.rating.color }}>{stats.rating.dot} {stats.rating.name}</div>

      <div className="fsg-dash-grid">
        <DashCell label="Presented" value={stats.presented} />
        <DashCell label="Sliced" value={stats.sliced} good />
        <DashCell label="Missed" value={stats.missed} />
        <DashCell label="Wrong dir" value={stats.wrong} />
        <DashCell label="Accuracy" value={`${stats.accuracy}%`} good />
        <DashCell label="Longest streak" value={stats.longest} />
        <DashCell label="Avg reaction" value={`${stats.avgReaction} ms`} />
        <DashCell label="Left / Right" value={`${stats.left} / ${stats.right}`} />
        <DashCell label="Duration" value={fmtTime(stats.duration)} />
      </div>

      <div className="fsg-dash-actions">
        <button type="button" className="fsg-btn fsg-btn--primary" onClick={onPlayAgain}>Play again</button>
        <button type="button" className="fsg-btn" onClick={onMenu}>Continue trail</button>
      </div>
    </div>
  );
}

function DashCell({ label, value, good }) {
  return (
    <div className={`fsg-cell ${good ? 'good' : ''}`}>
      <span className="fsg-cell-val">{value}</span>
      <span className="fsg-cell-label">{label}</span>
    </div>
  );
}

function freshState() {
  return {
    fruit: null,
    nextDir: 'left',
    presented: 0,
    score: 0,
    sliced: 0,
    missedFruits: 0,
    wrong: 0,
    streak: 0,
    longest: 0,
    leftSwipes: 0,
    rightSwipes: 0,
    reactionSum: 0,
    reactionCount: 0,
    elapsed: 0,
    gravity: 50,
    spawnDelay: 500,
    prevSwipe: 'none',
    raf: 0,
    last: 0,
    running: false,
  };
}

function spawnFruit(s) {
  const requiredDir = s.nextDir;
  s.nextDir = requiredDir === 'left' ? 'right' : 'left';
  // Rehab-friendly: fruits stay on screen a long time. Airtime shrinks only
  // very gently across the session so slow, shaky swipes still land in time.
  s.gravity = Math.min(82, 50 + s.presented * 1.6);
  const peak = 76; // % climb toward the top
  const vy0 = -Math.sqrt(2 * s.gravity * peak);
  const fromLeft = Math.random() < 0.5;
  s.fruit = {
    id: Date.now(),
    emoji: FRUITS[Math.floor(Math.random() * FRUITS.length)],
    x: fromLeft ? 26 + Math.random() * 14 : 60 + Math.random() * 14,
    y: 104,
    vx: (fromLeft ? 1 : -1) * (3 + Math.random() * 5),
    vy: vy0,
    rot: 0,
    rotSpeed: (Math.random() < 0.5 ? -1 : 1) * (45 + Math.random() * 55),
    requiredDir,
    status: 'active',
    enteredAt: 0,
  };
  s.presented += 1;
}

function ratingFor(acc) {
  if (acc >= 95) return { name: 'Excellent', dot: '🟢', color: '#2fbf71' };
  if (acc >= 85) return { name: 'Great', dot: '🔵', color: '#2f9bd8' };
  if (acc >= 70) return { name: 'Good', dot: '🟡', color: '#e8b53b' };
  if (acc >= 50) return { name: 'Needs Practice', dot: '🟠', color: '#e8843b' };
  return { name: 'Keep Training', dot: '🔴', color: '#e2483d' };
}

function fmtTime(sec) {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  return `${m}:${String(s % 60).padStart(2, '0')}`;
}
