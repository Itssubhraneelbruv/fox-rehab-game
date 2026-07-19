import { useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { CAM_BOUNDS, CHARACTER, ROUTE } from '../config';
import { gameFlow, startPlaying, triggerStopDemo } from '../flow/gameFlow';

/** Matches the placed apple.glb in config PROPS. */
const APPLE_POS = [-0.1, 2.32, 5.9];

/** Keep the intro cam inside the splat corridor (inset from walls/ceiling). */
const INTRO_BOUNDS = {
  min: [
    Math.max(CAM_BOUNDS.min[0], -1.85),
    Math.max(CAM_BOUNDS.min[1], -0.45),
    Math.max(CAM_BOUNDS.min[2], -11.5),
  ],
  max: [
    Math.min(CAM_BOUNDS.max[0], 1.95),
    Math.min(CAM_BOUNDS.max[1], 3.15),
    Math.min(CAM_BOUNDS.max[2], 6.15),
  ],
};

const _pos = new THREE.Vector3();
const _look = new THREE.Vector3();
const _tmpA = new THREE.Vector3();
const _tmpB = new THREE.Vector3();

/**
 * Opening cinematic: hold on the apple, trace the route back to the floor,
 * settle on the player, then hand control to gameplay.
 */
export default function IntroFlight({ enabled = true }) {
  const { camera } = useThree();
  const keys = useRef(null);
  const started = useRef(false);

  if (!keys.current) {
    keys.current = buildKeyframes();
  }

  useFrame((_, dtRaw) => {
    if (!enabled || gameFlow.phase !== 'intro') return;
    const dt = Math.min(dtRaw, 0.05);
    gameFlow.introT += dt;

    const duration = keys.current[keys.current.length - 1].t;
    const t = Math.min(gameFlow.introT, duration);
    samplePath(keys.current, t, _pos, _look);
    clampVec(_pos, INTRO_BOUNDS);
    camera.position.copy(_pos);
    camera.lookAt(_look);

    if (!started.current && gameFlow.introT >= duration) {
      started.current = true;
      startPlaying();
      // Kick the spawn-stop exercise demo now that gameplay begins.
      triggerStopDemo(0);
    }
  });

  return null;
}

function buildKeyframes() {
  const spawn = CHARACTER.spawn;
  const apple = APPLE_POS;
  // Reverse the guided path: apple → ceiling → rope → ladders → ramp → floor.
  const path = [
    apple,
    ...[...ROUTE].reverse().map((w) => w.pos),
    [spawn[0], spawn[1], spawn[2]],
  ];

  const frames = [];
  let t = 0;

  // Beat 1 — linger on the apple from inside the corridor (not past the end wall).
  frames.push(camFrame(t, apple, {
    along: -0.55, // toward lower z (into the room)
    side: 0.35, // slight +x
    up: 0.28,
  }));
  t += 2.0;
  frames.push(camFrame(t, apple, {
    along: -0.45,
    side: 0.15,
    up: 0.22,
  }));

  // Beat 2 — fly the route backward with a short, in-corridor offset.
  for (let i = 1; i < path.length; i += 1) {
    const p = path[i];
    const prev = path[i - 1];
    const dist = Math.hypot(p[0] - prev[0], p[1] - prev[1], p[2] - prev[2]);
    t += clamp(0.5 + dist * 0.32, 0.65, 1.45);

    // Travel direction (prev → p). Sit a little behind that motion, biased
    // toward corridor center so we don't punch through the right wall.
    const dx = p[0] - prev[0];
    const dz = p[2] - prev[2];
    const len = Math.hypot(dx, dz) || 1;
    const fdx = dx / len;
    const fdz = dz / len;

    const elevated = p[1] > 1.2;
    const along = elevated ? -0.4 : -0.55; // behind travel
    const side = preferredSide(p[0]); // pull toward x≈0
    const up = elevated ? 0.22 : 0.38;

    frames.push({
      t,
      pos: clampPos([
        p[0] + fdx * along + side,
        p[1] + up,
        p[2] + fdz * along,
      ]),
      look: [p[0], p[1] + 0.06, p[2]],
    });
  }

  // Beat 3 — settle into the chase-cam seat behind the fox.
  t += 1.25;
  const lookY = spawn[1] + CHARACTER.camLookHeight;
  const horiz = CHARACTER.camDistance * Math.cos(CHARACTER.camAngle);
  const vert = CHARACTER.camDistance * Math.sin(CHARACTER.camAngle);
  const seat = clampPos([spawn[0], lookY + vert, spawn[2] - horiz]);
  frames.push({
    t,
    pos: seat,
    look: [spawn[0], lookY, spawn[2]],
  });

  t += 0.9;
  frames.push({
    t,
    pos: seat,
    look: [spawn[0], lookY, spawn[2]],
  });

  return frames;
}

/** Camera frame looking at `target`, offset in "room" space (not world axes alone). */
function camFrame(t, target, { along, side, up }) {
  // Default "along" is -Z (into the corridor from the apple end).
  return {
    t,
    pos: clampPos([target[0] + side, target[1] + up, target[2] + along]),
    look: [target[0], target[1] + 0.04, target[2]],
  };
}

/** Prefer an offset toward corridor center so right-wall platforms don't clip. */
function preferredSide(x) {
  if (x > 1.2) return -0.55; // path is on the right — stand left of it
  if (x < -1.0) return 0.45; // far-left ceiling — stand right of it
  return 0.1;
}

function clampPos(p) {
  return [
    clamp(p[0], INTRO_BOUNDS.min[0], INTRO_BOUNDS.max[0]),
    clamp(p[1], INTRO_BOUNDS.min[1], INTRO_BOUNDS.max[1]),
    clamp(p[2], INTRO_BOUNDS.min[2], INTRO_BOUNDS.max[2]),
  ];
}

function clampVec(v, b) {
  v.x = clamp(v.x, b.min[0], b.max[0]);
  v.y = clamp(v.y, b.min[1], b.max[1]);
  v.z = clamp(v.z, b.min[2], b.max[2]);
}

function samplePath(frames, t, outPos, outLook) {
  if (t <= frames[0].t) {
    outPos.set(...frames[0].pos);
    outLook.set(...frames[0].look);
    return;
  }
  for (let i = 1; i < frames.length; i += 1) {
    if (t <= frames[i].t) {
      const a = frames[i - 1];
      const b = frames[i];
      const u = smoothstep((t - a.t) / Math.max(1e-4, b.t - a.t));
      _tmpA.set(...a.pos);
      _tmpB.set(...b.pos);
      outPos.lerpVectors(_tmpA, _tmpB, u);
      _tmpA.set(...a.look);
      _tmpB.set(...b.look);
      outLook.lerpVectors(_tmpA, _tmpB, u);
      return;
    }
  }
  const last = frames[frames.length - 1];
  outPos.set(...last.pos);
  outLook.set(...last.look);
}

function smoothstep(x) {
  const u = Math.min(1, Math.max(0, x));
  return u * u * (3 - 2 * u);
}

function clamp(v, lo, hi) {
  return Math.min(hi, Math.max(lo, v));
}
