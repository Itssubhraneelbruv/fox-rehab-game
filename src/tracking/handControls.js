/**
 * MediaPipe Gesture Recognizer + Face Landmarker → move intents + drills.
 *
 * Drive:  closed fist (90%+) = walk forward
 * Steer:  slide both hands left / right = strafe
 * Head:   nod up / down for stop exercises
 * Drills: fist, open palm, thumb up, victory, wave, hold
 */

import {
  FaceLandmarker,
  FilesetResolver,
  GestureRecognizer,
} from '@mediapipe/tasks-vision';

const T = {
  modelScoreThreshold: 0.22,
  /** Closed_Fist at 90%+ — keep this; loosen everything else around it. */
  closedScore: 0.9,
  keepClosedScore: 0.75,
  openScore: 0.32,
  /** Other canned gestures for stop drills (not used for driving). */
  poseScore: 0.7,
  openHoldSec: 0.03,
  closedHoldSec: 0.03,
  squeezeCooldownSec: 0.3,
  poseCooldownSec: 0.35,
  driveCenterPan: 0.95,
  maxPanVelForSqueeze: 5,
  headDeadzone: 0.22,
  headFull: 0.55,
  headHitThreshold: 0.62,
  headRecenter: 0.2,
  /**
   * Rehab swipe detection is motion-based: any sideways hand movement fires a
   * swipe in that direction. Very forgiving — no centering or precise path.
   */
  panHitThreshold: 0.16, // fallback: a small held sideways reach also counts
  swipeTrigger: 0.28, // smoothed sideways speed to fire a swipe (catches flicks)
  swipeArmBelow: 0.18, // must dip below this to re-arm (gap avoids double-fire)
  swipeCooldownSec: 0.28, // shorter — allow rapid flicks
  /** Forgiving pinch/snip detection (thumb–index) for the Snipper game. */
  pinchClose: 0.6, // normalized thumb–index distance to count as a snip
  pinchOpen: 0.68, // small reopen re-arms the next snip
  pinchCooldownSec: 0.28,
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
  squeeze: false,
  squeezeCount: 0,
  walk: false,
  /** True while a strong fist is held (boolean input for the catch game). */
  fistClosed: false,
  /** Pinch/snip signals (thumb–index) for the Snipper game. */
  pinch: 0, // 0 open … 1 fully pinched
  snip: false, // one-frame edge on a fresh snip
  snipCount: 0, // monotonic snip counter
  /** Current hand direction (corrected L/R): 'left' | 'right' | 'none'. */
  handDir: 'none',
  /** Normalized hand cursor (0..1, mirrored to screen) for reach games. */
  handX: 0.5,
  handY: 0.5,
  handDetected: false,
  /** True while Open_Palm is held (for hold drills). */
  openHeld: false,
  /** Edge: newly opened palm. */
  openCount: 0,
  /** Edge: Thumb_Up. */
  thumbCount: 0,
  /** Edge: Victory. */
  victoryCount: 0,
  pan: 0,
  /** Last strong hand wave: -1 left | 0 | 1 right. */
  panHit: 0,
  panHitCount: 0,
  headPitch: 0,
  headHit: 0,
  headHitCount: 0,
  /** Head yaw (-1 left … +1 right) and combined facing for Lighthouse. */
  headYaw: 0,
  faceDir: 'center', // 'left' | 'right' | 'up' | 'down' | 'center'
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
    this.poseCool = 0;
    this.prevPose = 'none';
    this.baselineX = 0.5;
    this.prevMidX = 0.5;
    this.panVel = 0;
    this.smoothedPan = 0;
    this.headBaseline = null;
    this.smoothedHead = 0;
    this.yawBaseline = null;
    this.smoothedYaw = 0;
    this.headArmed = true;
    this.panArmed = true;
    this.swipeCool = 0;
    this.pinchArmed = true;
    this.pinchCool = 0;
    this.smoothHandX = 0.5;
    this.smoothHandY = 0.5;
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
        categoryAllowlist: [
          'Closed_Fist',
          'Open_Palm',
          'Thumb_Up',
          'Victory',
          'Pointing_Up',
        ],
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
    handState.panHit = 0;
    handState.snip = false;
    handState.openHeld = false;
    this.squeezeCool = Math.max(0, this.squeezeCool - dt);
    this.poseCool = Math.max(0, this.poseCool - dt);
    this.pinchCool = Math.max(0, this.pinchCool - dt);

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

    const headPitch = this.sampleHead(face);
    handState.headPitch = headPitch;
    const headYaw = this.sampleYaw(face);
    handState.headYaw = headYaw;

    // Combined facing for the Lighthouse game. Wide neutral zone so a shaky
    // head at rest still reads 'center'. L/R mapping corrected.
    {
      const ay = Math.abs(headYaw);
      const ap = Math.abs(headPitch);
      const DZ = 0.52;
      let faceDir = 'center';
      if (ay >= DZ || ap >= DZ) {
        if (ay >= ap) faceDir = headYaw < 0 ? 'right' : 'left';
        else faceDir = headPitch > 0 ? 'up' : 'down';
      }
      handState.faceDir = faceDir;
    }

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
      this.prevPose = 'none';
      handState.tracking = false;
      handState.walk = false;
      handState.fistClosed = false;
      handState.pinch = 0;
      handState.handDir = 'none';
      handState.handDetected = false;
      // faceDir is face-based — keep it even when no hands are visible.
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

    const rawPan = clamp((this.baselineX - midX) / 0.14);
    this.smoothedPan = this.smoothedPan * 0.45 + rawPan * 0.55;
    const pan = this.smoothedPan;

    // Wave / swipe hits — motion-based and rehab-forgiving. A sideways hand
    // movement (velocity) OR a held sideways reach fires a swipe in that
    // direction. Re-arm as soon as the hand slows; a cooldown swallows the
    // natural return stroke so it isn't read as an opposite swipe.
    // L/R mapping corrected so the on-screen arrow matches the user.
    this.swipeCool = Math.max(0, this.swipeCool - dt);
    const speed = Math.abs(this.panVel);
    const moving = speed >= T.swipeTrigger;
    const reaching = Math.abs(pan) >= T.panHitThreshold;
    if (speed < T.swipeArmBelow) this.panArmed = true;
    if (this.panArmed && this.swipeCool <= 0 && (moving || reaching)) {
      const dir = moving ? (this.panVel > 0 ? 1 : -1) : pan < 0 ? 1 : -1;
      handState.panHit = dir; // -1 = user-left, +1 = user-right
      handState.panHitCount += 1;
      this.panArmed = false;
      this.swipeCool = T.swipeCooldownSec;
    }

    // Continuous hand direction (corrected + deadzoned) for the Snipper game.
    handState.handDir = pan > 0.14 ? 'left' : pan < -0.14 ? 'right' : 'none';

    // Pinch / snip (thumb tip 4 ↔ index tip 8), normalized by hand span, with
    // hysteresis + cooldown. Forgiving thresholds for shaky/partial pinches.
    let pinchN = Infinity;
    for (const h of hands) {
      const thumb = h[4];
      const index = h[8];
      const wrist = h[0];
      const midMcp = h[9];
      if (!thumb || !index || !wrist || !midMcp) continue;
      const d = Math.hypot(thumb.x - index.x, thumb.y - index.y);
      const span = Math.hypot(wrist.x - midMcp.x, wrist.y - midMcp.y) || 0.2;
      pinchN = Math.min(pinchN, d / span);
    }
    if (Number.isFinite(pinchN)) {
      handState.pinch = clamp(1 - pinchN / 0.9, 0, 1);
      if (pinchN > T.pinchOpen) this.pinchArmed = true;
      if (this.pinchArmed && pinchN < T.pinchClose && this.pinchCool <= 0) {
        handState.snip = true;
        handState.snipCount += 1;
        this.pinchArmed = false;
        this.pinchCool = T.pinchCooldownSec;
      }
    }

    // Normalized hand cursor for reach games (index-finger tip, mirrored to
    // screen). Smoothed to tame tremors.
    {
      const h0 = hands[0];
      const tip = h0[8] || h0[0];
      if (tip) {
        const rx = clamp(1 - tip.x, 0, 1);
        const ry = clamp(tip.y, 0, 1);
        this.smoothHandX = this.smoothHandX * 0.6 + rx * 0.4;
        this.smoothHandY = this.smoothHandY * 0.6 + ry * 0.4;
        handState.handX = this.smoothHandX;
        handState.handY = this.smoothHandY;
        handState.handDetected = true;
      }
    }

    const g = bestGestures(result.gestures, this.fistState === 'closed');
    handState.fist =
      g.state === 'closed' ? g.score : g.state === 'open' ? 1 - g.score : 0.45;
    handState.pan = pan;
    handState.gestureLabel = g.label;
    handState.tracking = true;
    handState.openHeld = g.state === 'open';

    // Pose edges for thumb / victory / open-palm drills.
    if (this.poseCool <= 0) {
      if (g.pose === 'open' && this.prevPose !== 'open') {
        handState.openCount += 1;
        this.poseCool = T.poseCooldownSec;
      } else if (g.pose === 'thumb' && this.prevPose !== 'thumb') {
        handState.thumbCount += 1;
        this.poseCool = T.poseCooldownSec;
      } else if (g.pose === 'victory' && this.prevPose !== 'victory') {
        handState.victoryCount += 1;
        this.poseCool = T.poseCooldownSec;
      }
    }
    if (g.pose !== 'none') this.prevPose = g.pose;
    else if (this.poseCool <= 0) this.prevPose = 'none';

    let squeeze = false;
    let walk = false;
    const seen = g.state;
    const score = g.score;

    if (seen === 'open') {
      this.openHold += dt;
      this.closedHold = 0;
      if (this.openHold >= T.openHoldSec) this.fistState = 'open';
    } else if (seen === 'closed') {
      this.closedHold += dt;
      const strongFist = score >= T.closedScore;
      const holdingFist =
        strongFist || (this.fistState === 'closed' && score >= T.keepClosedScore);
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

      walk = holdingFist && this.closedHold >= T.closedHoldSec;
    } else {
      this.openHold = Math.max(0, this.openHold - dt * 0.12);
      this.closedHold = Math.max(0, this.closedHold - dt * 0.2);
      if (this.closedHold <= 0 && this.fistState === 'closed') {
        this.fistState = 'unknown';
      }
    }

    handState.squeeze = squeeze;
    if (squeeze) handState.squeezeCount += 1;
    handState.walk = walk;
    handState.fistClosed = this.fistState === 'closed';

    const hh = headHint(headPitch);
    if (hh) {
      handState.hint = hh;
    } else if (walk || squeeze) {
      handState.hint = 'Fist locked — walking forward.';
    } else if (Math.abs(pan) > 0.35) {
      handState.hint = 'Slide hands to steer / wave. Fist (90%+) to walk.';
    } else if (this.fistState === 'open') {
      handState.hint = 'Open palm ready — fist (90%+) to walk.';
    } else {
      handState.hint = 'Fist to walk · wave · nod · thumb / victory at stops.';
    }
  }

  sampleHead(face) {
    if (!face) {
      this.smoothedHead *= 0.85;
      return this.smoothedHead;
    }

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

    const raw = clamp((this.headBaseline - noseRel) / 0.12);
    // Heavier smoothing so small tremors average out toward center.
    this.smoothedHead = this.smoothedHead * 0.72 + raw * 0.28;

    let pitch = 0;
    const a = Math.abs(this.smoothedHead);
    if (a > T.headDeadzone) {
      pitch =
        Math.sign(this.smoothedHead) *
        clamp((a - T.headDeadzone) / (T.headFull - T.headDeadzone));
    }
    return pitch;
  }

  sampleYaw(face) {
    if (!face) {
      this.smoothedYaw *= 0.85;
      return this.smoothedYaw;
    }
    // Self-centering yaw: compare nose distance to each cheek. Equal ⇒ facing
    // forward (0). Turning moves the nose toward one cheek. No baseline needed,
    // so it can't drift or get stuck to one side.
    const nose = face[1];
    const left = face[234]; // one cheek contour
    const right = face[454]; // other cheek contour
    if (!nose || !left || !right) {
      this.smoothedYaw *= 0.9;
      return this.smoothedYaw;
    }
    const dl = Math.hypot(nose.x - left.x, nose.y - left.y);
    const dr = Math.hypot(nose.x - right.x, nose.y - right.y);
    const ratio = (dl - dr) / (dl + dr || 1); // -1..1, 0 at center

    const raw = clamp(ratio / 0.22);
    // Heavier smoothing so small tremors average out toward center.
    this.smoothedYaw = this.smoothedYaw * 0.72 + raw * 0.28;

    let yaw = 0;
    const a = Math.abs(this.smoothedYaw);
    if (a > T.headDeadzone) {
      yaw =
        Math.sign(this.smoothedYaw) *
        clamp((a - T.headDeadzone) / (T.headFull - T.headDeadzone));
    }
    return yaw;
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
      const name = g?.categoryName;
      const color =
        name === 'Closed_Fist'
          ? '#d4a574'
          : name === 'Thumb_Up' || name === 'Victory'
            ? '#a8c99a'
            : '#8fa8b8';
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

function bestGestures(gestures, alreadyClosed = false) {
  let bestClosed = 0;
  let bestOpen = 0;
  let bestThumb = 0;
  let bestVictory = 0;
  let label = '—';

  for (const hand of gestures) {
    const top = hand?.[0];
    if (!top) continue;
    const pct = `${Math.round(top.score * 100)}%`;
    if (top.categoryName === 'Closed_Fist' && top.score > bestClosed) {
      bestClosed = top.score;
      label = `Closed_Fist ${pct}`;
    }
    if (top.categoryName === 'Open_Palm' && top.score > bestOpen) {
      bestOpen = top.score;
      if (bestOpen >= bestClosed) label = `Open_Palm ${pct}`;
    }
    if (top.categoryName === 'Thumb_Up' && top.score > bestThumb) {
      bestThumb = top.score;
      if (bestThumb >= Math.max(bestClosed, bestOpen, bestVictory)) {
        label = `Thumb_Up ${pct}`;
      }
    }
    if (top.categoryName === 'Victory' && top.score > bestVictory) {
      bestVictory = top.score;
      if (bestVictory >= Math.max(bestClosed, bestOpen, bestThumb)) {
        label = `Victory ${pct}`;
      }
    }
  }

  const closedFloor = alreadyClosed ? T.keepClosedScore : T.closedScore;
  let state = 'unknown';
  let score = Math.max(bestClosed, bestOpen);
  if (bestClosed >= closedFloor && bestClosed >= bestOpen) {
    state = 'closed';
    score = bestClosed;
  } else if (bestOpen >= T.openScore && bestOpen > bestClosed) {
    state = 'open';
    score = bestOpen;
  }

  let pose = 'none';
  if (bestVictory >= T.poseScore && bestVictory >= bestThumb && bestVictory >= bestOpen) {
    pose = 'victory';
  } else if (bestThumb >= T.poseScore && bestThumb >= bestOpen) {
    pose = 'thumb';
  } else if (state === 'open') {
    pose = 'open';
  }

  return { state, score, label, pose };
}
