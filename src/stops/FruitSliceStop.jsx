import { useCallback, useEffect, useRef, useState } from 'react';
import FruitSliceGame from './FruitSliceGame';
import { STOP_EXERCISES, stopState, markExerciseProgress, forceCompleteStop } from './exercises';
import { handState } from '../tracking/handControls';

/**
 * Bridges FruitSliceGame to the live game at wave stops:
 *  - turns left/right wave hits into swipeDirection pulses
 *  - each correct slice advances the stop drill
 *  - holds the guided route until the player exits
 */
export default function FruitSliceStop({ visible }) {
  const [session, setSession] = useState(null);
  const [swipe, setSwipe] = useState('none');
  const dismissed = useRef(new Set());
  const resetTimer = useRef(0);

  useEffect(() => {
    const id = window.setInterval(() => {
      const ex = STOP_EXERCISES[stopState.stopIndex];
      const isWaveStop =
        visible && ex?.type === 'wave' && stopState.arrived && !stopState.complete;
      const key = stopState.stopIndex;

      if (isWaveStop && !dismissed.current.has(key)) {
        setSession((cur) => (cur && cur.stopIndex === key ? cur : { stopIndex: key, goal: ex.reps }));
        stopState.miniActive = true;
      } else if (!isWaveStop && session) {
        stopState.miniActive = false;
        setSession(null);
      }
    }, 80);
    return () => window.clearInterval(id);
  }, [visible, session]);

  // Convert wave hits (panHitCount edges) into brief swipeDirection pulses.
  useEffect(() => {
    if (!session) return undefined;
    let raf = 0;
    let lastCount = handState.panHitCount;
    const loop = () => {
      if (handState.panHitCount !== lastCount) {
        lastCount = handState.panHitCount;
        const dir = handState.panHit < 0 ? 'left' : 'right';
        setSwipe(dir);
        window.clearTimeout(resetTimer.current);
        resetTimer.current = window.setTimeout(() => setSwipe('none'), 140);
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(raf);
      window.clearTimeout(resetTimer.current);
    };
  }, [session]);

  const handleSlice = useCallback(() => {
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
    <FruitSliceGame
      key={session.stopIndex}
      swipeDirection={swipe}
      sliceGoal={session.goal}
      onSlice={handleSlice}
      onExit={handleExit}
    />
  );
}
