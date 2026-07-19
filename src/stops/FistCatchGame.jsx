import { useCallback, useEffect, useRef, useState } from 'react';
import './FistCatchGame.css';

/**
 * Polished 2D hand-reaction catch game.
 *
 * Fully decoupled from computer vision: it only consumes a boolean
 * `isFistClosed`. Whenever that goes false → true, the player attempts to
 * catch whatever object is currently inside the fixed catch zone.
 *
 * Props:
 *   isFistClosed : boolean     — the only gameplay input
 *   catchGoal    : number      — catches that mark the linked exercise done (optional)
 *   onCatch()                  — fired on every successful catch
 *   onGoalReached()            — fired once when catches hit catchGoal
 *   onExit(reason)             — 'continue' | 'menu'
 */

const MAX_MISSES = 7;
const ZONE_TOP = 68; // % of play height
const ZONE_BOTTOM = 84;
const ZONE_CENTER = (ZONE_TOP + ZONE_BOTTOM) / 2;

const SPAWN_START = 1350; // ms
const SPAWN_MIN = 560;
const SPEED_START = 26; // % per second
const SPEED_MAX = 58;
const RAMP_SECONDS = 60;

const OBJECT_EMOJIS = ['🍎', '🫐', '🍊', '🥝', '🍋', '🍒'];

export default function FistCatchGame({
  isFistClosed = false,
  catchGoal = 0,
  onCatch,
  onGoalReached,
  onExit,
}) {
  const [phase, setPhase] = useState('countdown'); // countdown | playing | over
  const [countText, setCountText] = useState('3');
  const [objects, setObjects] = useState([]);
  const [particles, setParticles] = useState([]);
  const [floaters, setFloaters] = useState([]);
  const [hud, setHud] = useState({ score: 0, misses: 0, spawned: 0 });
  const [missFlash, setMissFlash] = useState(false);
  const [zoneAlert, setZoneAlert] = useState(false);
  const [goalHit, setGoalHit] = useState(false);
  const [stats, setStats] = useState(null);

  // Latest fist input, read inside the rAF loop without re-subscribing.
  const fistRef = useRef(isFistClosed);
  useEffect(() => {
    fistRef.current = isFistClosed;
  }, [isFistClosed]);

  const g = useRef(null);
  if (!g.current) {
    g.current = {
      objects: [],
      nextId: 1,
      elapsed: 0,
      spawnTimer: 700,
      prevFist: false,
      score: 0,
      misses: 0,
      spawned: 0,
      caught: 0,
      streak: 0,
      longest: 0,
      reactionSum: 0,
      reactionCount: 0,
      raf: 0,
      last: 0,
      running: false,
    };
  }

  const finishGame = useCallback(() => {
    const s = g.current;
    s.running = false;
    const resolved = s.caught + s.misses;
    const acc = resolved ? Math.round((s.caught / resolved) * 100) : 0;
    const avgReaction = s.reactionCount
      ? Math.round(s.reactionSum / s.reactionCount)
      : 0;
    setStats({
      spawned: s.spawned,
      caught: s.caught,
      missed: s.misses,
      accuracy: acc,
      avgReaction,
      longest: s.longest,
      rating: ratingFor(acc, s.caught),
    });
    setPhase('over');
  }, []);

  // Countdown → playing.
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

  // Main loop.
  useEffect(() => {
    if (phase !== 'playing') return undefined;
    const s = g.current;
    s.running = true;
    s.last = performance.now();

    const spawn = () => {
      const speed = Math.min(
        SPEED_MAX,
        SPEED_START + (s.elapsed / RAMP_SECONDS) * (SPEED_MAX - SPEED_START),
      );
      s.objects.push({
        id: s.nextId++,
        x: 8 + Math.random() * 84,
        y: -6,
        vy: speed * (0.9 + Math.random() * 0.25),
        emoji: OBJECT_EMOJIS[Math.floor(Math.random() * OBJECT_EMOJIS.length)],
        status: 'falling',
        enteredZone: 0,
      });
      s.spawned += 1;
    };

    const attemptCatch = (now) => {
      let best = null;
      let bestDist = Infinity;
      for (const o of s.objects) {
        if (o.status !== 'falling') continue;
        if (o.y >= ZONE_TOP - 3 && o.y <= ZONE_BOTTOM + 3) {
          const d = Math.abs(o.y - ZONE_CENTER);
          if (d < bestDist) {
            bestDist = d;
            best = o;
          }
        }
      }
      if (!best) return;
      best.status = 'caught';
      best.caughtAt = now;
      s.caught += 1;
      s.score += 1;
      s.streak += 1;
      s.longest = Math.max(s.longest, s.streak);
      if (best.enteredZone) {
        s.reactionSum += now - best.enteredZone;
        s.reactionCount += 1;
      }
      burst(best.x, ZONE_CENTER);
      addFloater(best.x, ZONE_CENTER);
      onCatch?.();
      if (catchGoal && s.caught === catchGoal) {
        setGoalHit(true);
        onGoalReached?.();
      }
    };

    const tick = (now) => {
      if (!s.running) return;
      const dt = Math.min(0.05, (now - s.last) / 1000);
      s.last = now;
      s.elapsed += dt;

      // Rising-edge fist → attempt a catch.
      const fist = fistRef.current;
      if (fist && !s.prevFist) attemptCatch(now);
      s.prevFist = fist;

      // Spawn cadence tightens over time.
      const interval = Math.max(
        SPAWN_MIN,
        SPAWN_START - (s.elapsed / RAMP_SECONDS) * (SPAWN_START - SPAWN_MIN),
      );
      s.spawnTimer -= dt * 1000;
      if (s.spawnTimer <= 0) {
        spawn();
        s.spawnTimer = interval;
      }

      let missedThisFrame = false;
      for (const o of s.objects) {
        if (o.status === 'falling') {
          o.y += o.vy * dt;
          if (!o.enteredZone && o.y >= ZONE_TOP) o.enteredZone = now;
          if (o.y > ZONE_BOTTOM + 4) {
            o.status = 'missed';
            o.missedAt = now;
            s.misses += 1;
            s.streak = 0;
            missedThisFrame = true;
          }
        }
      }

      // Drop finished objects after their exit animation.
      s.objects = s.objects.filter((o) => {
        if (o.status === 'caught') return now - o.caughtAt < 420;
        if (o.status === 'missed') return now - o.missedAt < 520;
        return o.y < 112;
      });

      if (missedThisFrame) {
        setMissFlash(true);
        setZoneAlert(true);
        window.setTimeout(() => setMissFlash(false), 380);
        window.setTimeout(() => setZoneAlert(false), 480);
      }

      setObjects(s.objects.map((o) => ({ ...o })));
      setHud({ score: s.score, misses: s.misses, spawned: s.spawned });

      if (s.misses >= MAX_MISSES) {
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
  }, [phase, catchGoal, onCatch, onGoalReached, finishGame]);

  const burst = (x, y) => {
    const id = Date.now() + Math.random();
    const bits = Array.from({ length: 8 }, (_, i) => {
      const a = (Math.PI * 2 * i) / 8 + Math.random() * 0.4;
      const dist = 30 + Math.random() * 34;
      return {
        id: `${id}-${i}`,
        x,
        y,
        dx: Math.cos(a) * dist,
        dy: Math.sin(a) * dist,
        hue: 165 + Math.random() * 40,
      };
    });
    setParticles((p) => [...p, ...bits]);
    window.setTimeout(
      () => setParticles((p) => p.filter((b) => !bits.some((n) => n.id === b.id))),
      680,
    );
  };

  const addFloater = (x, y) => {
    const id = Date.now() + Math.random();
    setFloaters((f) => [...f, { id, x, y }]);
    window.setTimeout(() => setFloaters((f) => f.filter((n) => n.id !== id)), 780);
  };

  const restart = () => {
    const s = g.current;
    Object.assign(s, {
      objects: [],
      nextId: 1,
      elapsed: 0,
      spawnTimer: 700,
      prevFist: false,
      score: 0,
      misses: 0,
      spawned: 0,
      caught: 0,
      streak: 0,
      longest: 0,
      reactionSum: 0,
      reactionCount: 0,
      running: false,
    });
    setObjects([]);
    setParticles([]);
    setFloaters([]);
    setHud({ score: 0, misses: 0, spawned: 0 });
    setStats(null);
    setGoalHit(false);
    setPhase('countdown');
  };

  const resolved = hud.score + hud.misses;
  const accuracy = resolved ? Math.round((hud.score / resolved) * 100) : 100;

  return (
    <div className="fcg">
      <div className="fcg-card">
        {phase !== 'over' && (
          <>
            <div className="fcg-top">
              <Stat label="Score" value={hud.score} accent />
              <Stat label="Accuracy" value={`${accuracy}%`} />
              <Stat label="Misses" value={`${hud.misses}/${MAX_MISSES}`} danger={hud.misses >= 5} flash={missFlash} />
            </div>

            <div className="fcg-progress">
              <div className="fcg-progress-bar">
                <i style={{ width: `${(hud.misses / MAX_MISSES) * 100}%` }} />
              </div>
              <span>Exercise in progress · reps {Math.min(hud.score, catchGoal || hud.score)}{catchGoal ? `/${catchGoal}` : ''}</span>
            </div>

            <div className="fcg-arena">
              <div className={`fcg-zone ${zoneAlert ? 'is-miss' : ''} ${goalHit ? 'is-goal' : ''}`}>
                <span className="fcg-zone-label">Catch zone — close fist here</span>
              </div>

              {objects.map((o) => (
                <div
                  key={o.id}
                  className={`fcg-obj fcg-obj--${o.status}`}
                  style={{ left: `${o.x}%`, top: `${o.y}%` }}
                >
                  <span>{o.emoji}</span>
                </div>
              ))}

              {particles.map((b) => (
                <i
                  key={b.id}
                  className="fcg-particle"
                  style={{
                    left: `${b.x}%`,
                    top: `${b.y}%`,
                    background: `hsl(${b.hue} 70% 60%)`,
                    ['--dx']: `${b.dx}px`,
                    ['--dy']: `${b.dy}px`,
                  }}
                />
              ))}

              {floaters.map((f) => (
                <span key={f.id} className="fcg-floater" style={{ left: `${f.x}%`, top: `${f.y}%` }}>
                  +1
                </span>
              ))}

              {phase === 'countdown' && (
                <div className="fcg-countdown">
                  <span key={countText}>{countText}</span>
                </div>
              )}
            </div>

            {goalHit && phase === 'playing' && (
              <button type="button" className="fcg-btn fcg-btn--go" onClick={() => onExit?.('continue')}>
                Reps done — Continue ▶
              </button>
            )}
          </>
        )}

        {phase === 'over' && stats && (
          <Dashboard
            stats={stats}
            onPlayAgain={restart}
            onMenu={() => onExit?.('menu')}
          />
        )}
      </div>
    </div>
  );
}

function Stat({ label, value, accent, danger, flash }) {
  return (
    <div className={`fcg-stat ${accent ? 'accent' : ''} ${danger ? 'danger' : ''} ${flash ? 'flash' : ''}`}>
      <span className="fcg-stat-val">{value}</span>
      <span className="fcg-stat-label">{label}</span>
    </div>
  );
}

function Dashboard({ stats, onPlayAgain, onMenu }) {
  return (
    <div className="fcg-dash">
      <span className="fcg-dash-kicker">Exercise complete</span>
      <div className="fcg-rating">{'⭐'.repeat(stats.rating.stars)}</div>
      <strong className="fcg-rating-name">{stats.rating.name}</strong>

      <div className="fcg-dash-grid">
        <DashCell label="Objects spawned" value={stats.spawned} />
        <DashCell label="Caught" value={stats.caught} good />
        <DashCell label="Missed" value={stats.missed} />
        <DashCell label="Accuracy" value={`${stats.accuracy}%`} good />
        <DashCell label="Avg reaction" value={`${stats.avgReaction} ms`} />
        <DashCell label="Longest streak" value={stats.longest} />
      </div>

      <div className="fcg-dash-actions">
        <button type="button" className="fcg-btn fcg-btn--primary" onClick={onPlayAgain}>
          Play again
        </button>
        <button type="button" className="fcg-btn" onClick={onMenu}>
          Continue trail
        </button>
      </div>
    </div>
  );
}

function DashCell({ label, value, good }) {
  return (
    <div className={`fcg-cell ${good ? 'good' : ''}`}>
      <span className="fcg-cell-val">{value}</span>
      <span className="fcg-cell-label">{label}</span>
    </div>
  );
}

function ratingFor(accuracy, caught) {
  if (caught <= 0) return { stars: 1, name: 'Beginner' };
  if (accuracy >= 90) return { stars: 5, name: 'Outstanding' };
  if (accuracy >= 75) return { stars: 4, name: 'Excellent' };
  if (accuracy >= 60) return { stars: 3, name: 'Great' };
  if (accuracy >= 40) return { stars: 2, name: 'Good' };
  return { stars: 1, name: 'Beginner' };
}
