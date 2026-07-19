/**
 * Exercise at each guided-route stop.
 *
 * Types:
 *   fist    — closed-fist squeezes
 *   open    — open-palm flashes
 *   thumb   — thumbs-up poses
 *   victory — peace / victory poses
 *   head    — nod up / down (alternating)
 *   wave    — slide hands left / right (alternating)
 *   hold    — hold open palms for holdSec seconds
 *
 * Flow: arrive → demo video → physical world challenge (doors/rocks/…) → auto-advance.
 *
 * Videos: drop clips in public/media/exercises/ (see README there),
 * or set `video: '/media/exercises/my-clip.webm'` per stop below.
 *
 * Stop 0 = spawn. Stops 1..N = arriving at ROUTE[i-1].
 */

import { triggerStopDemo, triggerVictory } from '../flow/gameFlow';

export const STOP_EXERCISES = [
  {
    id: 'spawn',
    title: 'Floor start',
    blurb: 'Open the wooden gate ahead with your palms.',
    type: 'open',
    // video: '/media/exercises/open.webm',
    reps: 3,
    prompt: 'Open palm × 3 — swing the doors',
    nextKey: '1',
    nextHint: 'Heading to the ramp…',
  },
  {
    id: 'ramp-base',
    title: 'At the ramp',
    blurb: 'Grab the hammer — smash the rock blocking the ramp.',
    type: 'fist',
    // video: '/media/exercises/fist.webm',
    reps: 3,
    prompt: 'Fist squeeze × 3 — break the rock',
    nextKey: '2',
    nextHint: 'Climbing the plank…',
  },
  {
    id: 'ramp-top',
    title: 'Top of the plank',
    blurb: 'Nod to level the balance beam on the plank.',
    type: 'head',
    // video: '/media/exercises/head.webm',
    reps: 4,
    prompt: 'Nod UP / DOWN — settle the beam',
    nextKey: '1',
    nextHint: 'Walking across…',
  },
  {
    id: 'before-ladder-1',
    title: 'Before the ladder',
    blurb: 'Wave to lay bridge planks across the gap.',
    type: 'wave',
    // video: '/media/exercises/wave.webm',
    reps: 4,
    prompt: 'Wave LEFT / RIGHT — build the bridge',
    nextKey: '2',
    nextHint: 'Climbing the first ladder…',
  },
  {
    id: 'after-ladder-1',
    title: 'First ledge',
    blurb: 'Thumbs up to raise the lift platform.',
    type: 'thumb',
    // video: '/media/exercises/thumb.webm',
    reps: 3,
    prompt: 'Thumbs up × 3 — raise the lift',
    nextKey: '2',
    nextHint: 'Climbing the second ladder…',
  },
  {
    id: 'after-ladder-2',
    title: 'Second ledge',
    blurb: 'Hold open palms to charge the crystal.',
    type: 'hold',
    // video: '/media/exercises/hold.webm',
    reps: 3,
    holdSec: 3,
    prompt: 'Hold open palms — charge the crystal',
    nextKey: '1',
    nextHint: 'Crossing the mid ledge…',
  },
  {
    id: 'mid-ledge',
    title: 'Mid path',
    blurb: 'Victory poses light the path lanterns.',
    type: 'victory',
    // video: '/media/exercises/victory.webm',
    reps: 3,
    prompt: 'Victory × 3 — light the lanterns',
    nextKey: '2',
    nextHint: 'Up toward the rope…',
  },
  {
    id: 'rope-base',
    title: 'At the rope',
    blurb: 'Look up — the ceiling is one climb away.',
    type: 'head',
    reps: 2,
    prompt: 'Nod UP, then DOWN',
    nextKey: '2',
    nextHint: 'Climbing the rope…',
  },
  {
    id: 'ceiling-apple',
    title: 'Ceiling reached',
    blurb: 'Fist squeezes on the high beams.',
    type: 'fist',
    reps: 3,
    prompt: 'Fist squeeze × 3',
    nextKey: '1',
    nextHint: 'Across the ceiling…',
  },
  {
    id: 'ceiling-mid',
    title: 'Mid beam',
    blurb: 'Wave across the ceiling path.',
    type: 'wave',
    reps: 4,
    prompt: 'Wave LEFT, then RIGHT × 2 each',
    nextKey: '1',
    nextHint: 'Continuing across…',
  },
  {
    id: 'ceiling-far',
    title: 'Far beam',
    blurb: 'Open palms — almost to the end.',
    type: 'open',
    reps: 3,
    prompt: 'Open palm × 3',
    nextKey: '1',
    nextHint: 'Final stretch…',
  },
  {
    id: 'summit',
    title: 'Trail complete',
    blurb: 'Finish with a thumbs-up — great work.',
    type: 'thumb',
    reps: 2,
    prompt: 'Thumbs up × 2',
    nextKey: null,
    nextHint: 'All stops cleared',
  },
];

/** Mutable UI / gate state — Character + StopHud share this. */
export const stopState = {
  stopIndex: 0,
  arrived: true,
  exerciseDone: false,
  repsDone: 0,
  /** Alternating drills: head up/down or wave left/right. */
  altPhase: 'a',
  holdAccum: 0,
  title: STOP_EXERCISES[0].title,
  blurb: STOP_EXERCISES[0].blurb,
  prompt: STOP_EXERCISES[0].prompt,
  repsNeeded: STOP_EXERCISES[0].reps,
  nextKey: STOP_EXERCISES[0].nextKey,
  nextHint: STOP_EXERCISES[0].nextHint,
  canAdvance: false,
  complete: false,
  advanceRequest: null, // '1' | '2' | null
  /** Bumps on each counted rep — minigame / fox hop listen to this. */
  repPulse: 0,
};

export function syncStopUi(index) {
  const ex = STOP_EXERCISES[index] ?? STOP_EXERCISES[STOP_EXERCISES.length - 1];
  stopState.stopIndex = index;
  stopState.title = ex.title;
  stopState.blurb = ex.blurb;
  stopState.prompt = ex.prompt;
  stopState.repsNeeded = ex.reps;
  stopState.nextKey = ex.nextKey;
  stopState.nextHint = ex.nextHint;
  stopState.repsDone = 0;
  stopState.altPhase = 'a';
  stopState.holdAccum = 0;
  stopState.exerciseDone = false;
  stopState.canAdvance = false;
  stopState.complete = index >= STOP_EXERCISES.length - 1 && stopState.exerciseDone;
}

export function beginStop(index) {
  syncStopUi(index);
  stopState.arrived = true;
  stopState.complete = false;
  if (index >= STOP_EXERCISES.length - 1) {
    stopState.nextKey = null;
  }
  // Spawn demo is kicked by IntroFlight when gameplay starts; later stops
  // show their motion demo as soon as the fox arrives.
  if (index > 0) triggerStopDemo(index);
}

export function markExerciseProgress() {
  const ex = STOP_EXERCISES[stopState.stopIndex];
  if (!ex || stopState.exerciseDone || !stopState.arrived) return;

  stopState.repsDone = Math.min(stopState.repsNeeded, stopState.repsDone + 1);
  stopState.repPulse += 1;
  if (stopState.repsDone >= stopState.repsNeeded) {
    stopState.exerciseDone = true;
    stopState.canAdvance = ex.nextKey != null;
    if (ex.nextKey != null) {
      stopState.advanceRequest = ex.nextKey;
    } else {
      stopState.complete = true;
      triggerVictory();
    }
  }
}

/** Live prompt text for alternating drills. */
export function altPrompt(ex, phase) {
  if (ex?.type === 'head') return phase === 'a' ? 'Nod UP' : 'Nod DOWN';
  if (ex?.type === 'wave') return phase === 'a' ? 'Wave LEFT' : 'Wave RIGHT';
  return ex?.prompt ?? '';
}
