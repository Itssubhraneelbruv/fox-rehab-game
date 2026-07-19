import { useCallback, useEffect, useRef, useState } from 'react';
import MasterpieceGame from './MasterpieceGame';
import { STOP_EXERCISES, stopState, markExerciseProgress, forceCompleteStop } from './exercises';
import { handState } from '../tracking/handControls';

/**
 * Bridges MasterpieceGame to 'thumb' stops:
 *  - feeds handState.handX/Y as handPosition + isHandDetected
 *  - each restored section advances the drill; holds route until continue
 */
export default function MasterpieceStop({ visible }) {
  const [session, setSession] = useState(null);
  const [pos, setPos] = useState({ x: 0.5, y: 0.5 });
  const [detected, setDetected] = useState(false);
  const dismissed = useRef(new Set());

  useEffect(() => {
    const id = window.setInterval(() => {
      const ex = STOP_EXERCISES[stopState.stopIndex];
      const isStop =
        visible && ex?.type === 'thumb' && stopState.arrived && !stopState.complete;
      const key = stopState.stopIndex;

      if (isStop && !dismissed.current.has(key)) {
        setSession((cur) => (cur && cur.stopIndex === key ? cur : { stopIndex: key, goal: ex.reps }));
        stopState.miniActive = true;
      } else if (!isStop && session) {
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
      setPos({ x: handState.handX, y: handState.handY });
      setDetected(handState.handDetected === true);
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [session]);

  const handleRestore = useCallback(() => {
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
    <MasterpieceGame
      key={session.stopIndex}
      handPosition={pos}
      isHandDetected={detected}
      sectionGoal={session.goal}
      onRestore={handleRestore}
      onExit={handleExit}
    />
  );
}
