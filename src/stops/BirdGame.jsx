import { useEffect, useState } from 'react';
import { STOP_EXERCISES, stopState } from './exercises';
import { handState } from '../tracking/handControls';
import './BirdGame.css';

/**
 * Bird-rescue minigame overlay — one themed scene per exercise type,
 * driven live by the same hand/head signals that gate route progress.
 * The exercise IS the game input: no separate controls.
 */
export default function BirdGame({ visible }) {
  const [ui, setUi] = useState(() => snap());

  useEffect(() => {
    const id = window.setInterval(() => setUi(snap()), 50);
    return () => window.clearInterval(id);
  }, []);

  if (!visible || !ui.active) return null;

  const pct = ui.need ? Math.min(1, ui.done / ui.need) : 0;

  return (
    <div
      className={`bird-game bird-game--${ui.type} ${ui.complete ? 'is-done' : ''}`}
      aria-label="Bird rescue minigame"
    >
      <header className="bg-head">
        <span>Bird rescue</span>
        <strong>{ui.goal}</strong>
      </header>

      <div className="bg-stage">
        <BirdScene ui={ui} pct={pct} />
      </div>

      <div className="bg-meter">
        <i style={{ width: `${Math.round(pct * 100)}%` }} />
      </div>
      <p className="bg-status">{ui.complete ? 'All safe — flying on!' : ui.hint}</p>
    </div>
  );
}

function BirdScene({ ui, pct }) {
  const { type, need, done, live, pulseKey } = ui;

  switch (type) {
    case 'open':
      return (
        <div className="bg-scene">
          {Array.from({ length: need }, (_, i) => (
            <Cage key={i} open={i < done} index={i} total={need} />
          ))}
          <div className="bg-caption">Open palms to swing cage doors</div>
        </div>
      );

    case 'fist':
      return (
        <div className="bg-scene">
          <FallingChick key={pulseKey} rescued={done >= need} />
          <div className="bg-nest">
            {Array.from({ length: need }, (_, i) => (
              <span key={i} className={`bg-chick ${i < done ? 'on' : ''}`} />
            ))}
          </div>
          <div className="bg-caption">Squeeze a fist to catch each chick</div>
        </div>
      );

    case 'head': {
      const y = -live.head * 26; // up = negative pitch offset visually (moves up)
      return (
        <div className="bg-scene bg-scene--sky">
          <div className="bg-branch bg-branch--top" />
          <div className="bg-branch bg-branch--bottom" />
          <div className="bg-bird" style={{ transform: `translateY(${y}px) rotate(${-live.head * 12}deg)` }} />
          <div className="bg-gap-count">
            {Array.from({ length: need }, (_, i) => (
              <i key={i} className={i < done ? 'on' : ''} />
            ))}
          </div>
          <div className="bg-caption">Nod up / down to fly through the gaps</div>
        </div>
      );
    }

    case 'wave': {
      const x = live.pan * 46;
      return (
        <div className="bg-scene bg-scene--wind">
          <div className="bg-gust bg-gust--l" />
          <div className="bg-gust bg-gust--r" />
          <div className="bg-bird" style={{ transform: `translateX(${x}px) rotate(${live.pan * 10}deg)` }} />
          <div className="bg-gap-count">
            {Array.from({ length: need }, (_, i) => (
              <i key={i} className={i < done ? 'on' : ''} />
            ))}
          </div>
          <div className="bg-caption">Wave left / right to dodge the gusts</div>
        </div>
      );
    }

    case 'thumb': {
      const liftY = (1 - pct) * 62;
      return (
        <div className="bg-scene">
          <div className="bg-lift-track" />
          <div className="bg-lift" style={{ transform: `translateY(${liftY}px)` }}>
            <span className="bg-lift-cage">
              <span className="bg-lift-bird" />
            </span>
          </div>
          <div className="bg-caption">Thumbs up to raise the rescue lift</div>
        </div>
      );
    }

    case 'victory':
      return (
        <div className="bg-scene bg-scene--sky">
          <div className="bg-flock" style={{ transform: `translateX(${pct * 60}%)` }}>
            <span /><span /><span />
          </div>
          {Array.from({ length: need }, (_, i) => (
            <span
              key={i}
              className={`bg-star ${i < done ? 'on' : ''}`}
              style={{ left: `${16 + i * (68 / Math.max(need - 1, 1))}%` }}
            />
          ))}
          <div className="bg-caption">Victory pose to light each star</div>
        </div>
      );

    case 'hold':
      return (
        <div className="bg-scene">
          <div className="bg-nest-bowl" />
          <div
            className="bg-warmth"
            style={{ opacity: 0.25 + pct * 0.75, transform: `scale(${0.7 + pct * 0.5})` }}
          />
          <span className={`bg-egg ${pct >= 1 ? 'hatched' : ''}`} style={{ left: '42%' }} />
          <span className={`bg-egg ${pct >= 1 ? 'hatched' : ''}`} style={{ left: '56%' }} />
          <div className="bg-caption">
            {live.open ? 'Holding warm…' : 'Open palms to keep warming'}
          </div>
        </div>
      );

    default:
      return <div className="bg-scene" />;
  }
}

function Cage({ open, index, total }) {
  const x = 12 + index * (76 / Math.max(total - 1, 1));
  return (
    <div className="bg-cage" style={{ left: `${x}%` }}>
      <div className={`bg-cage-door ${open ? 'open' : ''}`} />
      <div className={`bg-cage-bird ${open ? 'flown' : ''}`} />
      <div className="bg-cage-bars" />
    </div>
  );
}

function FallingChick({ rescued }) {
  // Re-keyed on each pulse (see BirdScene) so the fall/catch animation restarts.
  if (rescued) return null;
  return (
    <div className="bg-falling-chick">
      <span />
    </div>
  );
}

function snap() {
  const ex = STOP_EXERCISES[stopState.stopIndex];
  // fist / wave / open / head / thumb stops use dedicated full-screen games.
  const active =
    stopState.arrived &&
    !stopState.complete &&
    ex != null &&
    ex.type !== 'fist' &&
    ex.type !== 'wave' &&
    ex.type !== 'open' &&
    ex.type !== 'head' &&
    ex.type !== 'thumb';
  const need = ex?.type === 'hold' ? (ex.holdSec ?? ex.reps) : (ex?.reps ?? 1);
  const done = stopState.repsDone;

  const goals = {
    open: 'Free the caged birds',
    fist: 'Catch the falling chicks',
    head: 'Fly through the gaps',
    wave: 'Dodge the gusts',
    thumb: 'Launch the rescue lift',
    victory: "Light the flock's stars",
    hold: 'Keep the nest warm',
  };
  const hints = {
    open: 'Open your palms to swing each cage door open.',
    fist: 'Squeeze a fist the moment a chick falls.',
    head: 'Nod up, then down, to weave through each gap.',
    wave: 'Slide hands left, then right, to dodge each gust.',
    thumb: 'Thumbs-up ratchets the lift a little higher.',
    victory: 'Strike a victory pose to ignite each star.',
    hold: 'Keep palms open steadily to warm the eggs.',
  };

  return {
    active,
    type: ex?.type ?? 'fist',
    goal: goals[ex?.type] ?? 'Rescue the birds',
    hint: hints[ex?.type] ?? 'Complete the drill to rescue the birds.',
    done,
    need,
    complete: stopState.exerciseDone,
    pulseKey: stopState.repPulse,
    live: {
      head: handState.headPitch,
      pan: handState.pan,
      open: handState.openHeld,
      fist: handState.fist,
    },
  };
}
