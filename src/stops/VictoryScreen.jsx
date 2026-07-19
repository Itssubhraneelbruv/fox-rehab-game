import { useEffect, useMemo, useState } from 'react';
import { stopState } from './exercises';
import { gameFlow, triggerVictory } from '../flow/gameFlow';
import './VictoryScreen.css';

/**
 * End-of-trail celebration — confetti burst + title when the summit drill finishes.
 */
export default function VictoryScreen({ visible }) {
  const [show, setShow] = useState(false);
  const bits = useMemo(() => makeBits(48), []);

  useEffect(() => {
    const id = window.setInterval(() => {
      if (stopState.complete && gameFlow.phase !== 'victory') {
        triggerVictory();
      }
      setShow(gameFlow.phase === 'victory' || stopState.complete);
    }, 100);
    return () => window.clearInterval(id);
  }, []);

  if (!visible || !show) return null;

  return (
    <div className="victory" role="status" aria-live="polite">
      <div className="victory-glow" />
      <div className="victory-confetti" aria-hidden="true">
        {bits.map((b) => (
          <i
            key={b.id}
            style={{
              left: `${b.x}%`,
              animationDelay: `${b.delay}s`,
              animationDuration: `${b.dur}s`,
              background: b.color,
              width: b.size,
              height: b.size * (b.rect ? 2.2 : 1),
              borderRadius: b.rect ? '2px' : '50%',
              ['--dx']: `${b.dx}px`,
            }}
          />
        ))}
      </div>
      <div className="victory-card">
        <span className="victory-kicker">Trail complete</span>
        <h1>You made it</h1>
        <p>From the floor to the apple — every stop cleared. Beautiful work.</p>
        <div className="victory-burst" aria-hidden="true">★</div>
      </div>
    </div>
  );
}

function makeBits(n) {
  const colors = ['#e8c27a', '#d4a574', '#8fa8b8', '#eef2f0', '#c23b2e', '#5a9a3a'];
  return Array.from({ length: n }, (_, id) => ({
    id,
    x: Math.random() * 100,
    delay: Math.random() * 2.5,
    dur: 2.8 + Math.random() * 2.4,
    color: colors[id % colors.length],
    size: 6 + Math.random() * 8,
    rect: id % 3 === 0,
    dx: -40 + Math.random() * 80,
  }));
}
