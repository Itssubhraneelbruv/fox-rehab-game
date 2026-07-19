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
 * Flow: arrive → demo video → bird-rescue minigame for the drill → auto-advance.
 *
 * Videos: drop clips in public/media/exercises/ (see README there),
 * or set `video: '/media/exercises/my-clip.webm'` per stop below.
 *
 * Each exercise type drives a themed bird-rescue minigame (see BirdGame.jsx):
 *   open    → free caged birds
 *   fist    → catch falling chicks
 *   head    → fly the bird through gaps (up/down)
 *   wave    → dodge gusts (left/right)
 *   thumb   → launch the rescue lift
 *   victory → light the flock's guiding stars
 *   hold    → keep the nest warm
 *
 * Stop 0 = spawn. Stops 1..N = arriving at ROUTE[i-1].
 */

import { triggerStopDemo, triggerVictory } from '../flow/gameFlow';

export const STOP_EXERCISES = [
  {
    id: 'spawn',
    title: 'Floor start',
    blurb: 'Warm up — guide the ships by looking where the beacon points.',
    type: 'head',
    // video: '/media/exercises/head.webm',
    reps: 4,
    prompt: 'Look toward each ship — hold to guide it',
    nextKey: '1',
    nextHint: 'Heading to the ramp…',
  },
  {
    id: 'ramp-base',
    title: 'At the ramp',
    blurb: 'Catch the falling chicks with fist squeezes.',
    type: 'fist',
    // video: '/media/exercises/fist.webm',
    reps: 3,
    prompt: 'Fist squeeze × 3 — catch the chicks',
    nextKey: '2',
    nextHint: 'Climbing the plank…',
  },
  {
    id: 'ramp-top',
    title: 'Top of the plank',
    blurb: 'Steady your gaze — guide the ships home.',
    type: 'head',
    // video: '/media/exercises/head.webm',
    reps: 4,
    prompt: 'Look toward each ship — hold to guide it',
    nextKey: '1',
    nextHint: 'Walking across…',
  },
  {
    id: 'before-ladder-1',
    title: 'Before the ladder',
    blurb: 'Wave left and right to dodge the gusts.',
    type: 'wave',
    // video: '/media/exercises/wave.webm',
    reps: 4,
    prompt: 'Wave LEFT / RIGHT — dodge the gusts',
    nextKey: '2',
    nextHint: 'Climbing the first ladder…',
  },
  {
    id: 'after-ladder-1',
    title: 'First ledge',
    blurb: 'Restore the painting — reach to each glowing section.',
    type: 'thumb',
    // video: '/media/exercises/thumb.webm',
    reps: 3,
    prompt: 'Reach & hold to restore the artwork',
    nextKey: '2',
    nextHint: 'Climbing the second ladder…',
  },
  {
    id: 'after-ladder-2',
    title: 'Second ledge',
    blurb: 'Hold open palms to keep the nest warm.',
    type: 'hold',
    // video: '/media/exercises/hold.webm',
    reps: 3,
    holdSec: 3,
    prompt: 'Hold open palms — warm the nest',
    nextKey: '1',
    nextHint: 'Crossing the mid ledge…',
  },
  {
    id: 'mid-ledge',
    title: 'Mid path',
    blurb: 'Victory poses light the flock\'s guiding stars.',
    type: 'victory',
    // video: '/media/exercises/victory.webm',
    reps: 3,
    prompt: 'Victory × 3 — light the stars',
    nextKey: '2',
    nextHint: 'Up toward the rope…',
  },
  {
    id: 'rope-base',
    title: 'At the rope',
    blurb: 'Guide a few last ships before the climb.',
    type: 'head',
    reps: 3,
    prompt: 'Look toward each ship — hold to guide it',
    nextKey: '2',
    nextHint: 'Climbing the rope…',
  },
  {
    id: 'ceiling-apple',
    title: 'Ceiling reached',
    blurb: 'Catch the last chicks on the high beams.',
    type: 'fist',
    reps: 3,
    prompt: 'Fist squeeze × 3 — catch the chicks',
    nextKey: '1',
    nextHint: 'Across the ceiling…',
  },
  {
    id: 'ceiling-mid',
    title: 'Mid beam',
    blurb: 'Dodge the gusts across the ceiling path.',
    type: 'wave',
    reps: 4,
    prompt: 'Wave LEFT / RIGHT — dodge the gusts',
    nextKey: '1',
    nextHint: 'Continuing across…',
  },
  {
    id: 'ceiling-far',
    title: 'Far beam',
    blurb: 'Snip the cages open to free the birds.',
    type: 'open',
    reps: 3,
    prompt: 'Snip left / right — free the birds',
    nextKey: '1',
    nextHint: 'Final stretch…',
  },
  {
    id: 'summit',
    title: 'Trail complete',
    blurb: 'Restore one last masterpiece to finish the trail.',
    type: 'thumb',
    reps: 3,
    prompt: 'Reach & hold to restore the artwork',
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
  /** A full-screen stop game (e.g. fist catch) owns the moment — hold the route. */
  miniActive: false,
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
  stopState.miniActive = false;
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

/** Force the current stop's drill complete (used when a stop game is exited). */
export function forceCompleteStop() {
  const ex = STOP_EXERCISES[stopState.stopIndex];
  if (!ex) return;
  stopState.repsDone = stopState.repsNeeded;
  if (!stopState.exerciseDone) {
    stopState.exerciseDone = true;
    stopState.canAdvance = ex.nextKey != null;
    if (ex.nextKey != null) stopState.advanceRequest = ex.nextKey;
    else {
      stopState.complete = true;
      triggerVictory();
    }
  }
}
