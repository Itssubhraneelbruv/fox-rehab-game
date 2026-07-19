import { useEffect, useState } from 'react';
import { STOP_EXERCISES, stopState } from './exercises';
import { handState } from '../tracking/handControls';
import './StopMinigame.css';

/**
 * At each stop, a themed mini-challenge that reacts live to the drill.
 * Successful reps visibly unlock the path so the exercise feels consequential.
 */
export default function StopMinigame({ visible }) {
  const [ui, setUi] = useState(() => snap());

  useEffect(() => {
    const id = window.setInterval(() => setUi(snap()), 50);
    return () => window.clearInterval(id);
  }, []);

  if (!visible || !ui.active) return null;

  const pct = ui.need ? Math.min(1, ui.done / ui.need) : 0;
  const live = ui.live;

  return (
    <div
      className={`mini-game mini-game--${ui.type} ${ui.doneFlash ? 'is-pulse' : ''} ${ui.complete ? 'is-done' : ''}`}
      aria-label="Exercise minigame"
    >
      <header className="mini-game-head">
        <span>Path challenge</span>
        <strong>{ui.goal}</strong>
      </header>

      <div className="mini-game-stage">
        <MinigameScene type={ui.type} pct={pct} live={live} done={ui.done} need={ui.need} />
        <div className="mini-game-meter">
          <i style={{ width: `${Math.round(pct * 100)}%` }} />
        </div>
      </div>

      <p className="mini-game-status">
        {ui.complete
          ? 'Path unlocked — moving on!'
          : ui.hint}
      </p>
    </div>
  );
}

function MinigameScene({ type, pct, live, done, need }) {
  switch (type) {
    case 'fist':
      return (
        <div className="mg-scene">
          <div className="mg-fox" style={{ transform: `translateX(${pct * 42}%)` }} />
          <div className={`mg-rock ${rockClass(pct)}`}>
            <span />
            <span />
            <span />
          </div>
          <div className="mg-caption">Smash the barrier</div>
        </div>
      );
    case 'open':
      return (
        <div className="mg-scene">
          <div
            className="mg-door mg-door--l"
            style={{ transform: `translateX(${-pct * 55}%)` }}
          />
          <div
            className="mg-door mg-door--r"
            style={{ transform: `translateX(${pct * 55}%)` }}
          />
          <div className="mg-portal" style={{ opacity: 0.25 + pct * 0.75 }} />
          <div className="mg-caption">Open the gate</div>
        </div>
      );
    case 'head':
      return (
        <div className="mg-scene">
          <div
            className="mg-beam"
            style={{ transform: `rotate(${live.head * 28 + (pct - 0.5) * 8}deg)` }}
          />
          <div className="mg-pegs">
            {Array.from({ length: need }, (_, i) => (
              <i key={i} className={i < done ? 'on' : ''} />
            ))}
          </div>
          <div className="mg-caption">Balance the plank</div>
        </div>
      );
    case 'wave':
      return (
        <div className="mg-scene">
          <div className="mg-cliffs">
            <div className="mg-cliff" />
            <div className="mg-cliff" />
          </div>
          <div className="mg-bridge">
            {Array.from({ length: need }, (_, i) => (
              <i
                key={i}
                className={i < done ? 'on' : ''}
                style={{
                  transform: `translateX(${live.pan * 10}px) rotate(${(i - need / 2) * 4}deg)`,
                }}
              />
            ))}
          </div>
          <div className="mg-caption">Build the bridge</div>
        </div>
      );
    case 'thumb':
      return (
        <div className="mg-scene">
          <div className="mg-lift-shaft" />
          <div
            className="mg-lift"
            style={{ transform: `translateY(${(1 - pct) * 54}px)` }}
          >
            <div className="mg-fox mg-fox--sm" />
          </div>
          <div className="mg-caption">Raise the lift</div>
        </div>
      );
    case 'victory':
      return (
        <div className="mg-scene">
          <div className="mg-stars">
            {Array.from({ length: Math.max(need, 3) }, (_, i) => (
              <i
                key={i}
                className={i < done ? 'on' : ''}
                style={{
                  left: `${18 + i * (60 / Math.max(need - 1, 1))}%`,
                  top: `${30 + (i % 2) * 28}%`,
                }}
              />
            ))}
          </div>
          <div className="mg-caption">Light the stars</div>
        </div>
      );
    case 'hold':
      return (
        <div className="mg-scene">
          <div className="mg-beam-hold">
            <i style={{ height: `${Math.round(pct * 100)}%`, opacity: live.open ? 1 : 0.45 }} />
          </div>
          <div className={`mg-crystal ${pct >= 1 ? 'on' : ''} ${live.open ? 'charging' : ''}`} />
          <div className="mg-caption">Charge the crystal</div>
        </div>
      );
    default:
      return (
        <div className="mg-scene">
          <div className="mg-meter-big">
            <i style={{ width: `${Math.round(pct * 100)}%` }} />
          </div>
          <div className="mg-caption">Power the path</div>
        </div>
      );
  }
}

function rockClass(pct) {
  if (pct >= 1) return 'mg-rock--gone';
  if (pct >= 0.66) return 'mg-rock--crack2';
  if (pct >= 0.33) return 'mg-rock--crack1';
  return '';
}

function snap() {
  const ex = STOP_EXERCISES[stopState.stopIndex];
  const active =
    stopState.arrived && !stopState.complete && ex != null;
  const need = ex?.reps ?? 1;
  const done = stopState.repsDone;
  const goals = {
    fist: 'Break the barrier',
    open: 'Push the gate open',
    head: 'Level the beam',
    wave: 'Span the gap',
    thumb: 'Lift the platform',
    victory: 'Ignite the sky',
    hold: 'Fill the crystal',
  };
  const hints = {
    fist: 'Each fist strike cracks the rock.',
    open: 'Open palms shove the doors wider.',
    head: 'Nod to tip the plank onto each peg.',
    wave: 'Wave L/R to lay bridge planks.',
    thumb: 'Thumbs-up ratchets the lift up.',
    victory: 'Victory poses light each star.',
    hold: 'Keep palms open to charge the beam.',
  };
  return {
    // Show while parked at a stop (during the drill and the unlock moment).
    active,
    type: ex?.type ?? 'fist',
    goal: goals[ex?.type] ?? 'Power the path',
    hint: hints[ex?.type] ?? 'Complete the drill to unlock the path.',
    done,
    need,
    complete: stopState.exerciseDone,
    doneFlash: stopState.repPulse,
    live: {
      head: handState.headPitch,
      pan: handState.pan,
      open: handState.openHeld,
      fist: handState.fist,
    },
  };
}
