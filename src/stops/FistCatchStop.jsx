import { useCallback, useEffect, useRef, useState } from 'react';
import FistCatchGame from './FistCatchGame';
import { STOP_EXERCISES, stopState, markExerciseProgress, forceCompleteStop } from './exercises';
import { handState } from '../tracking/handControls';

/**
 * Bridges the decoupled FistCatchGame to the live game:
 *  - feeds handState.fistClosed as the boolean input
 *  - each catch advances the stop drill
 *  - holds the guided route (stopState.miniActive) until the player exits
 */
export default function FistCatchStop({ visible }) {
  const [session, setSession] = useState(null); // { stopIndex, goal } | null
  const [fist, setFist] = useState(false);
  const dismissed = useRef(new Set());

  // Watch for arrival at a fist stop.
  useEffect(() => {
    const id = window.setInterval(() => {
      const ex = STOP_EXERCISES[stopState.stopIndex];
      const isFistStop =
        visible &&
        ex?.type === 'fist' &&
        stopState.arrived &&
        !stopState.complete;
      const key = stopState.stopIndex;

      if (isFistStop && !dismissed.current.has(key)) {
        setSession((cur) => (cur && cur.stopIndex === key ? cur : { stopIndex: key, goal: ex.reps }));
        stopState.miniActive = true;
      } else if (!isFistStop && session) {
        // Left the stop by other means — tidy up.
        stopState.miniActive = false;
        setSession(null);
      }
    }, 80);
    return () => window.clearInterval(id);
  }, [visible, session]);

  // Poll the fist boolean, only re-render on change (edge-friendly, cheap).
  useEffect(() => {
    if (!session) return undefined;
    let raf = 0;
    let prev = false;
    const loop = () => {
      const now = handState.fistClosed === true;
      if (now !== prev) {
        prev = now;
        setFist(now);
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [session]);

  const handleCatch = useCallback(() => {
    markExerciseProgress();
  }, []);

  const handleExit = useCallback(() => {
    if (!session) return;
    // Ensure the drill counts as done so the route can continue.
    forceCompleteStop();
    stopState.miniActive = false;
    dismissed.current.add(session.stopIndex);
    setSession(null);
  }, [session]);

  if (!session) return null;

  return (
    <FistCatchGame
      key={session.stopIndex}
      isFistClosed={fist}
      catchGoal={session.goal}
      onCatch={handleCatch}
      onExit={handleExit}
    />
  );
}
