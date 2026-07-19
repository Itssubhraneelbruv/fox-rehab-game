import { useCallback, useEffect, useRef, useState } from 'react';
import LighthouseGame from './LighthouseGame';
import { STOP_EXERCISES, stopState, markExerciseProgress, forceCompleteStop } from './exercises';
import { handState } from '../tracking/handControls';

/**
 * Bridges LighthouseGame to head stops:
 *  - feeds handState.faceDir as headDirection
 *  - each guided ship advances the drill; holds the route until continue
 */
export default function LighthouseStop({ visible }) {
  const [session, setSession] = useState(null);
  const [dir, setDir] = useState('center');
  const dismissed = useRef(new Set());

  useEffect(() => {
    const id = window.setInterval(() => {
      const ex = STOP_EXERCISES[stopState.stopIndex];
      const isHeadStop =
        visible && ex?.type === 'head' && stopState.arrived && !stopState.complete;
      const key = stopState.stopIndex;

      if (isHeadStop && !dismissed.current.has(key)) {
        setSession((cur) => (cur && cur.stopIndex === key ? cur : { stopIndex: key, goal: ex.reps }));
        stopState.miniActive = true;
      } else if (!isHeadStop && session) {
        stopState.miniActive = false;
        setSession(null);
      }
    }, 80);
    return () => window.clearInterval(id);
  }, [visible, session]);

  useEffect(() => {
    if (!session) return undefined;
    let raf = 0;
    const loop = () => {
      setDir(handState.faceDir || 'center');
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [session]);

  const handleGuide = useCallback(() => {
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
    <LighthouseGame
      key={session.stopIndex}
      headDirection={dir}
      guideGoal={session.goal}
      onGuide={handleGuide}
      onExit={handleExit}
    />
  );
}
