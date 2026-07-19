import { CHARACTER, GROUND_Y, ROUTE } from '../config';
import { STOP_EXERCISES } from './exercises';

/**
 * World-space anchors for each stop's physical challenge.
 * Placed just ahead of the fox, blocking the way to the next route step.
 */
export function stopWorldPose(stopIndex) {
  const here =
    stopIndex <= 0
      ? [CHARACTER.spawn[0], GROUND_Y, CHARACTER.spawn[2]]
      : ROUTE[stopIndex - 1]?.pos ?? [0, GROUND_Y, 0];
  const next =
    stopIndex < ROUTE.length
      ? ROUTE[stopIndex].pos
      : [here[0], here[1], here[2] + 0.4];

  const dx = next[0] - here[0];
  const dz = next[2] - here[2];
  const len = Math.hypot(dx, dz) || 1;
  // Sit a short step toward the next waypoint, facing that direction.
  const dist = Math.min(0.28, len * 0.45);
  const x = here[0] + (dx / len) * dist;
  const z = here[2] + (dz / len) * dist;
  const y = here[1];
  const yaw = Math.atan2(dx, dz);
  const ex = STOP_EXERCISES[stopIndex];
  return {
    stopIndex,
    type: ex?.type ?? 'fist',
    position: [x, y, z],
    yaw,
    here,
    next,
  };
}

export function allWorldGamePoses() {
  return STOP_EXERCISES.map((_, i) => stopWorldPose(i));
}
