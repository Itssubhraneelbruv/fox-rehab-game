/**
 * High-level run phases shared by App, Character, and cinematic overlays.
 *   intro    — opening camera fly (apple → path → player)
 *   playing  — hand drills + guided route
 *   victory  — end celebration
 */
export const gameFlow = {
  phase: 'intro', // 'intro' | 'playing' | 'victory'
  introT: 0,
  /** Bumps when a new stop demo should play full-screen. */
  demoToken: 0,
  demoStopIndex: 0,
};

export function startPlaying() {
  gameFlow.phase = 'playing';
}

export function triggerStopDemo(stopIndex) {
  gameFlow.demoStopIndex = stopIndex;
  gameFlow.demoToken += 1;
}

export function triggerVictory() {
  gameFlow.phase = 'victory';
}
