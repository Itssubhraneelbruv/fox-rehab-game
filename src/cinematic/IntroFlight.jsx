import { useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { CHARACTER, ROUTE } from '../config';
import { gameFlow, startPlaying, triggerStopDemo } from '../flow/gameFlow';
/** Matches the placed apple.glb in config PROPS. */
const APPLE_POS = [-0.1, 2.32, 5.9];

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

  // Beat 1 — linger on the apple.
  frames.push(frame(t, apple, [0.9, 0.55, 1.1], [0, 0.05, 0]));
  t += 2.2;
  frames.push(frame(t, apple, [0.7, 0.45, 0.9], [0, 0.02, 0]));

  // Beat 2 — fly the route backward (path index 0 is apple, already covered).
  for (let i = 1; i < path.length; i += 1) {
    const p = path[i];
    const prev = path[i - 1];
    const dist = Math.hypot(p[0] - prev[0], p[1] - prev[1], p[2] - prev[2]);
    t += clamp(0.55 + dist * 0.35, 0.7, 1.6);
    const elevated = p[1] > 1.5;
    const off = elevated
      ? [0.55, 0.35, -0.7]
      : [0.75, 0.55, -1.0];
    frames.push(frame(t, p, off, [0, 0.05, 0]));
  }

  // Beat 3 — settle into the chase-cam seat behind the fox.
  t += 1.4;
  const hx = 0;
  const hz = 1;
  const lookY = spawn[1] + CHARACTER.camLookHeight;
  const horiz = CHARACTER.camDistance * Math.cos(CHARACTER.camAngle);
  const vert = CHARACTER.camDistance * Math.sin(CHARACTER.camAngle);
  frames.push({
    t,
    pos: [
      spawn[0] - hx * horiz,
      lookY + vert,
      spawn[2] - hz * horiz,
    ],
    look: [spawn[0], lookY, spawn[2]],
  });

  // Hold a breath on the player before gameplay.
  t += 1.0;
  frames.push({
    t,
    pos: [
      spawn[0] - hx * horiz,
      lookY + vert,
      spawn[2] - hz * horiz,
    ],
    look: [spawn[0], lookY, spawn[2]],
  });

  return frames;
}

function frame(t, target, offset, lookBias) {
  return {
    t,
    pos: [target[0] + offset[0], target[1] + offset[1], target[2] + offset[2]],
    look: [target[0] + lookBias[0], target[1] + lookBias[1], target[2] + lookBias[2]],
  };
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
