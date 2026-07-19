import { useEffect, useState } from 'react';
import { STOP_EXERCISES, stopState } from './exercises';
import './StopHud.css';

/**
 * Shows the current stop exercise. Advance (1 / 2) fires automatically
 * when the drill finishes; buttons remain as a manual fallback.
 */
export default function StopHud() {
  const [ui, setUi] = useState(() => snapshot());

  useEffect(() => {
    const id = window.setInterval(() => setUi(snapshot()), 80);
    return () => window.clearInterval(id);
  }, []);

  const request = (key) => {
    if (!ui.canAdvance || ui.nextKey !== key) return;
    stopState.advanceRequest = key;
  };

  const pct = ui.repsNeeded
    ? Math.round((ui.repsDone / ui.repsNeeded) * 100)
    : 0;

  return (
    <aside className="stop-hud" aria-label="Stop exercise">
      <header>
        <span className="stop-kicker">
          Stop {ui.stopIndex + 1} / {ui.total}
        </span>
        <strong>{ui.title}</strong>
      </header>
      <p className="stop-blurb">{ui.blurb}</p>
      <p className="stop-prompt">{ui.prompt}</p>

      <div className="stop-progress">
        <div className="stop-bar">
          <i style={{ width: `${pct}%` }} />
        </div>
        <span>
          {ui.repsDone} / {ui.repsNeeded}
          {ui.exerciseDone ? ' · done' : ''}
        </span>
      </div>

      {ui.complete ? (
        <p className="stop-next ok">All stops cleared — great work.</p>
      ) : ui.canAdvance ? (
        <p className="stop-next ok">{ui.nextHint}</p>
      ) : (
        <p className="stop-next">
          Clear the path ahead with this drill — it moves the real props in the world.
        </p>
      )}

      <div className="stop-keys">
        <button
          type="button"
          className={`stop-key ${ui.nextKey === '1' && ui.canAdvance ? 'hot' : ''}`}
          disabled={!(ui.canAdvance && ui.nextKey === '1')}
          onClick={() => request('1')}
        >
          <kbd>1</kbd>
          <span>Level</span>
        </button>
        <button
          type="button"
          className={`stop-key ${ui.nextKey === '2' && ui.canAdvance ? 'hot' : ''}`}
          disabled={!(ui.canAdvance && ui.nextKey === '2')}
          onClick={() => request('2')}
        >
          <kbd>2</kbd>
          <span>Height</span>
        </button>
      </div>
    </aside>
  );
}

function snapshot() {
  return {
    stopIndex: stopState.stopIndex,
    total: STOP_EXERCISES.length,
    title: stopState.title,
    blurb: stopState.blurb,
    prompt: stopState.prompt,
    repsDone: stopState.repsDone,
    repsNeeded: stopState.repsNeeded,
    exerciseDone: stopState.exerciseDone,
    canAdvance: stopState.canAdvance,
    nextKey: stopState.nextKey,
    nextHint: stopState.nextHint,
    complete: stopState.complete,
  };
}
