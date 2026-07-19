/**
 * MediaPipe Gesture Recognizer → character move intents.
 *
 * Drive:  open palm → closed fist (near center) = walk forward
 * Steer:  slide both hands left / right = strafe
 * Stop:   open palms near center
 */

import {
  FilesetResolver,
  GestureRecognizer,
} from '@mediapipe/tasks-vision';

const T = {
  modelScoreThreshold: 0.28,
  closedScore: 0.38,
  openScore: 0.32,
  openHoldSec: 0.06,
  closedHoldSec: 0.07,
  squeezeCooldownSec: 0.22,
  driveCenterPan: 0.4,
  maxPanVelForSqueeze: 2.4,
  leanDeadzone: 0.2,
  leanFull: 0.55,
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
  /** -1..1 continuous strafe / turn intent. */
  lean: 0,
  /** Last strong lean side hit: -1 | 0 | 1. */
  leanHit: 0,
  /** Increments whenever a strong lean hit is registered. */
  leanHitCount: 0,
  fist: 0,
  pan: 0,
  gestureLabel: '—',
  hint: 'Allow camera access to use hand exercises.',
};

export class HandControls {
  constructor(video, previewCanvas, labelEl) {
    this.video = video;
    this.previewCanvas = previewCanvas;
    this.labelEl = labelEl;
    this.recognizer = null;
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
    this.leanArmed = true;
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
    this.drawPreview(hands, result.gestures);

    if (hands.length === 0) {
      this.fistState = 'unknown';
      this.openHold = 0;
      this.closedHold = 0;
      handState.tracking = false;
      handState.walk = false;
      handState.lean = handState.lean * 0.85;
      handState.gestureLabel = 'none';
      handState.hint = 'Show both hands clearly to the camera.';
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

    const { state: seen, score, label } = bestFist(result.gestures);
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
      const armed =
        this.fistState === 'open' ||
        (this.fistState === 'unknown' && this.openHold >= T.openHoldSec * 0.4);
      const nearCenter = Math.abs(pan) < T.driveCenterPan;

      if (
        armed &&
        this.closedHold >= T.closedHoldSec &&
        score >= T.closedScore &&
        this.squeezeCool <= 0 &&
        Math.abs(this.panVel) < T.maxPanVelForSqueeze &&
        nearCenter
      ) {
        squeeze = true;
        this.squeezeCool = T.squeezeCooldownSec;
        this.fistState = 'closed';
        this.openHold = 0;
      } else if (this.closedHold >= T.closedHoldSec) {
        this.fistState = 'closed';
        this.openHold = 0;
      }

      // Hold fists to keep walking (also while leaning to strafe-walk).
      walk =
        this.fistState === 'closed' &&
        score >= T.closedScore &&
        this.closedHold >= T.closedHoldSec;
    } else {
      this.openHold = Math.max(0, this.openHold - dt * 0.25);
      this.closedHold = Math.max(0, this.closedHold - dt * 0.25);
    }

    // Continuous lean from hand position
    let lean = 0;
    const a = Math.abs(pan);
    if (a > T.leanDeadzone) {
      lean = Math.sign(pan) * clamp((a - T.leanDeadzone) / (T.leanFull - T.leanDeadzone));
    }

    handState.squeeze = squeeze;
    if (squeeze) handState.squeezeCount += 1;
    handState.walk = walk;
    handState.lean = lean;

    // Edge lean hits for stop exercises (return to center to re-arm).
    handState.leanHit = 0;
    if (Math.abs(lean) < 0.22) {
      this.leanArmed = true;
    } else if (this.leanArmed && Math.abs(lean) > 0.55) {
      handState.leanHit = lean < 0 ? -1 : 1;
      handState.leanHitCount += 1;
      this.leanArmed = false;
    }

    if (walk && Math.abs(lean) > 0.35) {
      handState.hint =
        lean < 0 ? 'Walking left — keep fists closed.' : 'Walking right — keep fists closed.';
    } else if (walk || squeeze) {
      handState.hint = 'Fist locked — walking forward.';
    } else if (Math.abs(lean) > 0.35) {
      handState.hint = 'Make fists to walk while leaning that way.';
    } else if (this.fistState === 'open') {
      handState.hint = 'Open palm ready — close fists near center to walk.';
    } else {
      handState.hint = 'Open palms, then make fists to walk. Slide hands to steer.';
    }
  }

  drawPreview(hands, gestures) {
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

function bestFist(gestures) {
  let bestClosed = 0;
  let bestOpen = 0;
  let label = '—';
  for (const hand of gestures) {
    const top = hand?.[0];
    if (!top) continue;
    if (top.categoryName === 'Closed_Fist' && top.score >= T.closedScore) {
      if (top.score > bestClosed) {
        bestClosed = top.score;
        label = `Closed_Fist ${Math.round(top.score * 100)}%`;
      }
    }
    if (top.categoryName === 'Open_Palm' && top.score > bestOpen) {
      bestOpen = top.score;
      label = `Open_Palm ${Math.round(top.score * 100)}%`;
    }
  }
  if (bestClosed >= T.closedScore && bestClosed >= bestOpen) {
    return { state: 'closed', score: bestClosed, label };
  }
  if (bestOpen >= T.openScore && bestOpen > bestClosed) {
    return { state: 'open', score: bestOpen, label };
  }
  return { state: 'unknown', score: Math.max(bestClosed, bestOpen), label };
}
