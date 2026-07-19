/**
 * Demo video paths for stop exercises.
 *
 * Drop files in public/media/exercises/ — see that folder's README.
 * Prefer .webm; .mp4 is used as a fallback source.
 *
 * Override any stop with `video: '/media/exercises/your-clip.webm'`
 * in STOP_EXERCISES.
 */

/** Default clip per exercise type (no extension — we try webm then mp4). */
export const DEMO_VIDEO_STEM_BY_TYPE = {
  open: '/media/exercises/open',
  fist: '/media/exercises/fist',
  head: '/media/exercises/head',
  wave: '/media/exercises/wave',
  thumb: '/media/exercises/thumb',
  victory: '/media/exercises/victory',
  hold: '/media/exercises/hold',
};

/** Resolve sources for an exercise: explicit video, else type defaults. */
export function demoSourcesFor(ex) {
  if (!ex) return [];
  if (ex.video) {
    // Allow a full path with extension, or a stem.
    if (/\.(webm|mp4|mov|ogg)$/i.test(ex.video)) return [ex.video];
    return [`${ex.video}.webm`, `${ex.video}.mp4`];
  }
  const stem = DEMO_VIDEO_STEM_BY_TYPE[ex.type];
  if (!stem) return [];
  return [`${stem}.webm`, `${stem}.mp4`];
}
