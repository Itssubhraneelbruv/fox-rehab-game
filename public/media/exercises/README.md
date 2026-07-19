# Exercise demo videos

Drop your own demo clips here. The game plays them in the big “Follow along” panel at each stop.

## File names (by exercise type)

| Exercise type | Preferred file |
|---------------|----------------|
| `open`        | `open.webm` or `open.mp4` |
| `fist`        | `fist.webm` or `fist.mp4` |
| `head`        | `head.webm` or `head.mp4` |
| `wave`        | `wave.webm` or `wave.mp4` |
| `thumb`       | `thumb.webm` or `thumb.mp4` |
| `victory`     | `victory.webm` or `victory.mp4` |
| `hold`        | `hold.webm` or `hold.mp4` |

Paths resolve to `/media/exercises/<name>.webm` (mp4 is tried as fallback).

## Per-stop override

In `src/stops/exercises.js`, set an optional `video` on any stop:

```js
{
  id: 'ramp-base',
  type: 'fist',
  video: '/media/exercises/my-custom-fist.webm',
  // ...
}
```

## Tips

- Keep clips short (3–8s), looping, muted-friendly (UI mutes audio by default).
- Landscape 16:10 or 16:9 works best.
- If a file is missing, the animated figure demo is used instead.
