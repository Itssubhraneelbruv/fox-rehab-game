/**
 * Exercise at each guided-route stop.
 *
 * Flow:
 *   1. Arrive / start at a stop
 *   2. Complete the hand / head exercise (MediaPipe)
 *   3. Auto-advance with the matching number (1 = level, 2 = height)
 *
 * Stop 0 = spawn on the floor (before first route press).
 * Stops 1..N correspond to arriving at ROUTE[i-1].
 */

export const STOP_EXERCISES = [
  {
    id: 'spawn',
    title: 'Floor start',
    blurb: 'Warm up before the plank ramp.',
    type: 'fist',
    reps: 3,
    prompt: 'Fist squeeze × 3',
    nextKey: '1',
    nextHint: 'Heading to the ramp…',
  },
  {
    id: 'ramp-base',
    title: 'At the ramp',
    blurb: 'You reached the wooden plank. Steady fists, then climb.',
    type: 'fist',
    reps: 3,
    prompt: 'Fist squeeze × 3',
    nextKey: '2',
    nextHint: 'Climbing the plank…',
  },
  {
    id: 'ramp-top',
    title: 'Top of the plank',
    blurb: 'Nod your head up and down — balance on the high plank.',
    type: 'head',
    reps: 4,
    prompt: 'Nod UP, then DOWN × 2 each',
    nextKey: '1',
    nextHint: 'Walking across…',
  },
  {
    id: 'before-ladder-1',
    title: 'Before the ladder',
    blurb: 'Strong fists ready for the first climb.',
    type: 'fist',
    reps: 3,
    prompt: 'Fist squeeze × 3',
    nextKey: '2',
    nextHint: 'Climbing the first ladder…',
  },
  {
    id: 'after-ladder-1',
    title: 'First ledge',
    blurb: 'One ladder down — another climb ahead.',
    type: 'fist',
    reps: 3,
    prompt: 'Fist squeeze × 3',
    nextKey: '2',
    nextHint: 'Climbing the second ladder…',
  },
  {
    id: 'after-ladder-2',
    title: 'Second ledge',
    blurb: 'Nod to settle before crossing toward the rope.',
    type: 'head',
    reps: 4,
    prompt: 'Nod UP, then DOWN × 2 each',
    nextKey: '1',
    nextHint: 'Crossing the mid ledge…',
  },
  {
    id: 'mid-ledge',
    title: 'Mid path',
    blurb: 'Fists ready — next rise goes toward the rope.',
    type: 'fist',
    reps: 3,
    prompt: 'Fist squeeze × 3',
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
    blurb: 'You made the high beams — walk toward the apple.',
    type: 'fist',
    reps: 3,
    prompt: 'Fist squeeze × 3',
    nextKey: '1',
    nextHint: 'Across the ceiling…',
  },
  {
    id: 'ceiling-mid',
    title: 'Mid beam',
    blurb: 'Steady across the ceiling path.',
    type: 'head',
    reps: 4,
    prompt: 'Nod UP, then DOWN × 2 each',
    nextKey: '1',
    nextHint: 'Continuing across…',
  },
  {
    id: 'ceiling-far',
    title: 'Far beam',
    blurb: 'Almost to the end of the trail.',
    type: 'fist',
    reps: 3,
    prompt: 'Fist squeeze × 3',
    nextKey: '1',
    nextHint: 'Final stretch…',
  },
  {
    id: 'summit',
    title: 'Trail complete',
    blurb: 'Ceiling end — great work all the way up.',
    type: 'fist',
    reps: 2,
    prompt: 'Victory fists × 2',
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
  headPhase: 'up', // for head exercises: expect up then down
  title: STOP_EXERCISES[0].title,
  blurb: STOP_EXERCISES[0].blurb,
  prompt: STOP_EXERCISES[0].prompt,
  repsNeeded: STOP_EXERCISES[0].reps,
  nextKey: STOP_EXERCISES[0].nextKey,
  nextHint: STOP_EXERCISES[0].nextHint,
  canAdvance: false,
  complete: false,
  /** Set automatically when exercise finishes, or by HUD click / key. */
  advanceRequest: null, // '1' | '2' | null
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
  stopState.headPhase = 'up';
  stopState.exerciseDone = false;
  stopState.canAdvance = false;
  stopState.complete = index >= STOP_EXERCISES.length - 1 && stopState.exerciseDone;
}

export function beginStop(index) {
  syncStopUi(index);
  stopState.arrived = true;
  stopState.complete = false;
  if (index >= STOP_EXERCISES.length - 1) {
    // Summit stop: finishing the drill marks the run complete.
    stopState.nextKey = null;
  }
}

export function markExerciseProgress() {
  const ex = STOP_EXERCISES[stopState.stopIndex];
  if (!ex || stopState.exerciseDone || !stopState.arrived) return;

  stopState.repsDone = Math.min(stopState.repsNeeded, stopState.repsDone + 1);
  if (stopState.repsDone >= stopState.repsNeeded) {
    stopState.exerciseDone = true;
    stopState.canAdvance = ex.nextKey != null;
    if (ex.nextKey != null) {
      // Auto-press the route key — no waiting for the player.
      stopState.advanceRequest = ex.nextKey;
    } else {
      stopState.complete = true;
    }
  }
}
