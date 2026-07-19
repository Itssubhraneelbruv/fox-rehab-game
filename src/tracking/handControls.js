/**
 * MediaPipe Gesture Recognizer + Face Landmarker → move intents.
 *
 * Drive:  open palm → closed fist (near center) = walk forward
 * Steer:  slide both hands left / right = strafe
 * Head:   nod up / down for stop exercises
 */

import {
  FaceLandmarker,
  FilesetResolver,
  GestureRecognizer,
} from '@mediapipe/tasks-vision';

const T = {
  /** MediaPipe min score to even return a gesture label. */
  modelScoreThreshold: 0.22,
  /** Closed_Fist at 90%+ — keep this; loosen everything else around it. */
  closedScore: 0.9,
  /** Stay walking if confidence dips briefly after a 90% lock. */
  keepClosedScore: 0.75,
  /** Open palm (easy) — preferred re-arm, not required. */
  openScore: 0.32,
  openHoldSec: 0.03,
  closedHoldSec: 0.03,
  /** Blocks flicker double-counts; Character also counts only +1. */
  squeezeCooldownSec: 0.3,
  /** Almost no center gate — off-center 90% fists still count. */
  driveCenterPan: 0.95,
  maxPanVelForSqueeze: 5,
  /** Head pitch: positive = up, negative = down. */
  headDeadzone: 0.22,
  headFull: 0.55,
  headHitThreshold: 0.62,
  headRecenter: 0.2,
  cameraWidth: 1280,
  cameraHeight: 720,
};

function clamp(v, lo = -1, hi = 1) {
  return Math.min(hi, Math.max(lo, v));
}

/** Shared mutable snapshot — Character reads this every frame (no React lag). */
export const handState = {
  ready: false,
  tracking: false,
  /** Edge-triggered walk pulse (true for one sample after a fist squeeze). */
  squeeze: false,
  /** Monotonic counter — increments on each closed-fist squeeze (safe to poll). */
  squeezeCount: 0,
  /** Hold-to-walk while fists stay closed near center. */
  walk: false,
  /** -1..1 hand pan for strafe (left…right). */
  pan: 0,
  /** -1..1 head pitch (down…up). */
  headPitch: 0,
  /** Last strong head nod: -1 down | 0 | 1 up. */
  headHit: 0,
  /** Increments whenever a strong head nod is registered. */
  headHitCount: 0,
  fist: 0,
  gestureLabel: '—',
  hint: 'Allow camera access to use hand exercises.',
};

export class HandControls {
  constructor(video, previewCanvas, labelEl) {
    this.video = video;
    this.previewCanvas = previewCanvas;
    this.labelEl = labelEl;
    this.recognizer = null;
    this.faceLandmarker = null;
    this.stream = null;
    this.running = false;
    this.lastVideoTime = -1;
    this.fistState = 'unknown';
    this.openHold = 0;
    this.closedHold = 0;
    this.squeezeCool = 0;
    this.baselineX = 0.5;
    this.prevMidX = 0.5;
    this.panVel = 0;
    this.smoothedPan = 0;
    this.headBaseline = null;
    this.smoothedHead = 0;
    this.headArmed = true;
    this._raf = 0;
  }

  async start() {
    if (this.running) return;
    if (this.labelEl) this.labelEl.textContent = 'Loading gesture model…';

    const vision = await FilesetResolver.forVisionTasks(
      'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.32/wasm',
    );

    this.recognizer = await GestureRecognizer.createFromOptions(vision, {
      baseOptions: {
        modelAssetPath:
          'https://storage.googleapis.com/mediapipe-models/gesture_recognizer/gesture_recognizer/float16/1/gesture_recognizer.task',
        delegate: 'GPU',
      },
      runningMode: 'VIDEO',
      numHands: 2,
      cannedGesturesClassifierOptions: {
        categoryAllowlist: ['Closed_Fist', 'Open_Palm'],
        scoreThreshold: T.modelScoreThreshold,
      },
    });

    this.faceLandmarker = await FaceLandmarker.createFromOptions(vision, {
      baseOptions: {
        modelAssetPath:
          'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task',
        delegate: 'GPU',
      },
      runningMode: 'VIDEO',
      numFaces: 1,
    });

    this.stream = await navigator.mediaDevices.getUserMedia({
      video: {
        facingMode: 'user',
        width: { ideal: T.cameraWidth },
        height: { ideal: T.cameraHeight },
      },
      audio: false,
    });
    this.video.srcObject = this.stream;
    await this.video.play();
    this.running = true;
    handState.ready = true;
    if (this.labelEl) this.labelEl.textContent = 'Hands ready';
    this.loop();
  }

  stop() {
    this.running = false;
    cancelAnimationFrame(this._raf);
    this.stream?.getTracks().forEach((t) => t.stop());
    this.stream = null;
    handState.ready = false;
    handState.tracking = false;
  }

  loop = () => {
    if (!this.running) return;
    const now = performance.now();
    const dt = 0.016;
    this.sample(now, dt);
    this._raf = requestAnimationFrame(this.loop);
  };

  sample(now, dt) {
    handState.squeeze = false;
    handState.headHit = 0;
    this.squeezeCool = Math.max(0, this.squeezeCool - dt);

    if (!this.recognizer || this.video.readyState < 2) {
      handState.tracking = false;
      handState.hint = 'Allow camera access, or use WASD.';
      return;
    }

    if (this.video.currentTime === this.lastVideoTime) return;
    this.lastVideoTime = this.video.currentTime;

    const result = this.recognizer.recognizeForVideo(this.video, now);
    const hands = result.landmarks ?? [];
    const faceResult = this.faceLandmarker?.detectForVideo(this.video, now);
    const face = faceResult?.faceLandmarks?.[0] ?? null;
    this.drawPreview(hands, result.gestures, face);

    const headPitch = this.sampleHead(face, dt);
    handState.headPitch = headPitch;

    // Edge head nods for stop exercises (return near neutral to re-arm).
    if (Math.abs(headPitch) < T.headRecenter) {
      this.headArmed = true;
    } else if (this.headArmed && Math.abs(headPitch) >= T.headHitThreshold) {
      handState.headHit = headPitch > 0 ? 1 : -1;
      handState.headHitCount += 1;
      this.headArmed = false;
    }

    if (hands.length === 0) {
      this.fistState = 'unknown';
      this.openHold = 0;
      this.closedHold = 0;
      handState.tracking = false;
      handState.walk = false;
      handState.gestureLabel = 'none';
      handState.hint = headHint(headPitch) ?? 'Show both hands clearly to the camera.';
      return;
    }

    const midX = hands.reduce((s, h) => s + h[0].x, 0) / hands.length;
    const dx = midX - this.prevMidX;
    this.panVel = this.panVel * 0.55 + (dx / Math.max(dt, 0.008)) * 0.45;
    this.prevMidX = midX;

    if (Math.abs(midX - 0.5) < 0.22 && Math.abs(this.panVel) < 0.7) {
      this.baselineX = this.baselineX * 0.88 + midX * 0.12;
    }

    // Player-view pan: -1 left … +1 right
    const rawPan = clamp((this.baselineX - midX) / 0.14);
    this.smoothedPan = this.smoothedPan * 0.45 + rawPan * 0.55;
    const pan = this.smoothedPan;

    const { state: seen, score, label } = bestFist(
      result.gestures,
      this.fistState === 'closed',
    );
    handState.fist = seen === 'closed' ? score : seen === 'open' ? 1 - score : 0.45;
    handState.pan = pan;
    handState.gestureLabel = label;
    handState.tracking = true;

    let squeeze = false;
    let walk = false;

    if (seen === 'open') {
      this.openHold += dt;
      this.closedHold = 0;
      if (this.openHold >= T.openHoldSec) this.fistState = 'open';
    } else if (seen === 'closed') {
      this.closedHold += dt;
      const strongFist = score >= T.closedScore;
      const holdingFist =
        strongFist || (this.fistState === 'closed' && score >= T.keepClosedScore);
      // Lenient: any newly closed 90%+ fist counts (open preferred, not required).
      // Cooldown + Character +1 prevent double-counting while held.
      const newlyClosing = this.fistState !== 'closed';

      if (
        newlyClosing &&
        strongFist &&
        this.closedHold >= T.closedHoldSec &&
        this.squeezeCool <= 0 &&
        Math.abs(this.panVel) < T.maxPanVelForSqueeze &&
        Math.abs(pan) < T.driveCenterPan
      ) {
        squeeze = true;
        this.squeezeCool = T.squeezeCooldownSec;
        this.fistState = 'closed';
        this.openHold = 0;
      } else if (holdingFist && this.closedHold >= T.closedHoldSec) {
        this.fistState = 'closed';
        this.openHold = 0;
      }

      // Walk on a held 90%+ fist — no open-palm cycle needed.
      walk = holdingFist && this.closedHold >= T.closedHoldSec;
    } else {
      // Soft decay — brief unknown frames shouldn't drop open/closed streaks.
      this.openHold = Math.max(0, this.openHold - dt * 0.12);
      this.closedHold = Math.max(0, this.closedHold - dt * 0.2);
      if (this.closedHold <= 0 && this.fistState === 'closed') {
        this.fistState = 'unknown';
      }
    }

    handState.squeeze = squeeze;
    if (squeeze) handState.squeezeCount += 1;
    handState.walk = walk;

    const hh = headHint(headPitch);
    if (hh) {
      handState.hint = hh;
    } else if (walk || squeeze) {
      handState.hint = 'Fist locked — walking forward.';
    } else if (Math.abs(pan) > 0.35) {
      handState.hint = 'Slide hands to steer. Make fists to walk.';
    } else if (this.fistState === 'open') {
      handState.hint = 'Open palm ready — make a fist (90%+) to walk.';
    } else {
      handState.hint = 'Make a fist (90%+) to walk. Nod head up/down at stops.';
    }
  }

  sampleHead(face, dt) {
    if (!face) {
      this.smoothedHead *= 0.85;
      return this.smoothedHead;
    }

    // Nose relative to brow→chin: looking up shrinks this, looking down grows it.
    const nose = face[1];
    const brow = face[10];
    const chin = face[152];
    const faceH = Math.max(0.05, chin.y - brow.y);
    const noseRel = (nose.y - brow.y) / faceH;

    if (this.headBaseline == null) {
      this.headBaseline = noseRel;
    } else if (Math.abs(noseRel - this.headBaseline) < 0.04) {
      this.headBaseline = this.headBaseline * 0.98 + noseRel * 0.02;
    }

    // Invert so looking up → positive (smaller noseRel than baseline).
    const raw = clamp((this.headBaseline - noseRel) / 0.12);
    this.smoothedHead = this.smoothedHead * 0.55 + raw * 0.45;

    let pitch = 0;
    const a = Math.abs(this.smoothedHead);
    if (a > T.headDeadzone) {
      pitch =
        Math.sign(this.smoothedHead) *
        clamp((a - T.headDeadzone) / (T.headFull - T.headDeadzone));
    }
    return pitch;
  }

  drawPreview(hands, gestures, face) {
    const canvas = this.previewCanvas;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    canvas.width = this.video.videoWidth || 320;
    canvas.height = this.video.videoHeight || 240;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(this.video, 0, 0, canvas.width, canvas.height);

    const base = this.baselineX * canvas.width;
    ctx.strokeStyle = 'rgba(232, 194, 122, 0.75)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(base, 0);
    ctx.lineTo(base, canvas.height);
    ctx.stroke();

    if (face) {
      ctx.fillStyle = '#e8c27a';
      for (const idx of [1, 10, 152]) {
        const p = face[idx];
        ctx.beginPath();
        ctx.arc(p.x * canvas.width, p.y * canvas.height, 4, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    for (let i = 0; i < hands.length; i += 1) {
      const g = gestures[i]?.[0];
      const closed = g?.categoryName === 'Closed_Fist';
      const color = closed ? '#d4a574' : '#8fa8b8';
      for (const idx of [0, 4, 8, 12, 16, 20]) {
        const p = hands[i][idx];
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.arc(p.x * canvas.width, p.y * canvas.height, 5, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
}

function headHint(pitch) {
  if (pitch > 0.45) return 'Head up — nod down to alternate.';
  if (pitch < -0.45) return 'Head down — nod up to alternate.';
  return null;
}

function bestFist(gestures, alreadyClosed = false) {
  let bestClosed = 0;
  let bestOpen = 0;
  let closedLabel = '—';
  let openLabel = '—';
  for (const hand of gestures) {
    const top = hand?.[0];
    if (!top) continue;
    if (top.categoryName === 'Closed_Fist' && top.score > bestClosed) {
      bestClosed = top.score;
      closedLabel = `Closed_Fist ${Math.round(top.score * 100)}%`;
    }
    if (top.categoryName === 'Open_Palm' && top.score > bestOpen) {
      bestOpen = top.score;
      openLabel = `Open_Palm ${Math.round(top.score * 100)}%`;
    }
  }

  const closedFloor = alreadyClosed ? T.keepClosedScore : T.closedScore;
  if (bestClosed >= closedFloor && bestClosed >= bestOpen) {
    return { state: 'closed', score: bestClosed, label: closedLabel };
  }
  if (bestOpen >= T.openScore && bestOpen > bestClosed) {
    return { state: 'open', score: bestOpen, label: openLabel };
  }
  const label =
    bestClosed >= bestOpen && bestClosed > 0
      ? closedLabel
      : bestOpen > 0
        ? openLabel
        : '—';
  return { state: 'unknown', score: Math.max(bestClosed, bestOpen), label };
}
