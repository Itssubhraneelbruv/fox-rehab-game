import { useCallback, useEffect, useRef, useState } from 'react';
import SnipperGame from './SnipperGame';
import { STOP_EXERCISES, stopState, markExerciseProgress, forceCompleteStop } from './exercises';
import { handState } from '../tracking/handControls';

/**
 * Bridges SnipperGame to the live game at 'open' stops:
 *  - pulses snipDetected from handState.snip (pinch edge)
 *  - passes the live corrected hand direction
 *  - each freed bird advances the drill; holds the route until continue
 */
export default function SnipperStop({ visible }) {
  const [session, setSession] = useState(null);
  const [snip, setSnip] = useState(false);
  const [dir, setDir] = useState('none');
  const dismissed = useRef(new Set());
  const snipReset = useRef(0);

  useEffect(() => {
    const id = window.setInterval(() => {
      const ex = STOP_EXERCISES[stopState.stopIndex];
      const isOpenStop =
        visible && ex?.type === 'open' && stopState.arrived && !stopState.complete;
      const key = stopState.stopIndex;

      if (isOpenStop && !dismissed.current.has(key)) {
        setSession((cur) => (cur && cur.stopIndex === key ? cur : { stopIndex: key, goal: ex.reps }));
        stopState.miniActive = true;
      } else if (!isOpenStop && session) {
        stopState.miniActive = false;
        setSession(null);
      }
    }, 80);
    return () => window.clearInterval(id);
  }, [visible, session]);

  useEffect(() => {
    if (!session) return undefined;
    let raf = 0;
    let lastCount = handState.snipCount;
    const loop = () => {
      setDir(handState.handDir || 'none');
      if (handState.snipCount !== lastCount) {
        lastCount = handState.snipCount;
        setSnip(true);
        window.clearTimeout(snipReset.current);
        snipReset.current = window.setTimeout(() => setSnip(false), 130);
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(raf);
      window.clearTimeout(snipReset.current);
    };
  }, [session]);

  const handleFree = useCallback(() => {
    markExerciseProgress();
  }, []);

  const handleExit = useCallback(() => {
    if (!session) return;
    forceCompleteStop();
    stopState.miniActive = false;
    dismissed.current.add(session.stopIndex);
    setSession(null);
  }, [session]);

  if (!session) return null;

  return (
    <SnipperGame
      key={session.stopIndex}
      snipDetected={snip}
      handDirection={dir}
      freeGoal={session.goal}
      onFree={handleFree}
      onExit={handleExit}
    />
  );
}
