import { useEffect, useRef, useMemo } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { useGLTF, useAnimations, useKeyboardControls } from '@react-three/drei';
import { RigidBody, CapsuleCollider, useRapier } from '@react-three/rapier';
import * as THREE from 'three';
import { CHARACTER, GROUND_Y, CAM_BOUNDS, PROPS, ROUTE } from '../config';
import { handState } from '../tracking/handControls';
import { gameFlow, triggerVictory } from '../flow/gameFlow';
import {
  STOP_EXERCISES,
  altPrompt,
  beginStop,
  markExerciseProgress,
  stopState,
} from '../stops/exercises';

// Climbables (ladders + ropes) derived from placed props. Both GLBs are ~1.0
// unit tall at scale 1 with origin at the base. We compute the base AND top
// world points (applying the prop's rotation) so the climb follows the ladder's
// actual lean instead of always going straight up.
const CLIMB_NATURAL_H = 1.0;
const LADDERS = PROPS.filter((p) => /ladder|rope/i.test(p.url)).map((p) => {
  const s = p.scale ?? 1;
  const base = new THREE.Vector3(p.position[0], p.position[1], p.position[2]);
  const up = new THREE.Vector3(0, CLIMB_NATURAL_H * s, 0).applyEuler(
    new THREE.Euler(...(p.rotation ?? [0, 0, 0]))
  );
  const top = base.clone().add(up);
  return { base: [base.x, base.y, base.z], top: [top.x, top.y, top.z] };
});

const clamp = (v, lo, hi) => Math.min(Math.max(v, lo), hi);
// Shortest-path angular lerp.
function lerpAngle(a, b, t) {
  let d = ((b - a + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (d < -Math.PI) d += Math.PI * 2;
  return a + d * t;
}
function nearestLadder(x, z, preferTopY) {
  let best = null;
  let bestScore = Infinity;
  for (const L of LADDERS) {
    const d = Math.hypot(x - L.base[0], z - L.base[2]);
    // When climbing to a route height, prefer the rope/ladder whose top matches.
    const heightPenalty =
      preferTopY == null ? 0 : Math.abs(L.top[1] - preferTopY) * 0.35;
    const score = d + heightPenalty;
    if (score < bestScore) {
      bestScore = score;
      best = L;
    }
  }
  return best;
}

const _camDir = new THREE.Vector3();
const _camRight = new THREE.Vector3();
const _move = new THREE.Vector3();
const _camGoal = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);

export default function Character({ active = true }) {
  const body = useRef(null);
  const visual = useRef(null); // useAnimations root
  const facing = useRef(null); // rotated to movement direction
  const heading = useRef(0); // world facing angle (0 = +Z); start facing up the corridor
  const currentClip = useRef(null);
  const climbing = useRef(null); // the ladder/rope being climbed (with locked grab x/z), or null
  const dismount = useRef(null); // post-climb walk-off { timeLeft, dx, dz }, or null

  // Guided-route state.
  const routeIdx = useRef(-1); // current target waypoint (-1 = not started)
  const arrived = useRef(true); // reached the current target? (then hold)
  const manualOverride = useRef(false); // WASD paused the route?
  const stuckTime = useRef(0); // how long auto-walk has made no progress
  const lastDist = useRef(Infinity); // last horizontal distance to the target
  const lastSqueezeCount = useRef(0);
  const lastOpenCount = useRef(0);
  const lastThumbCount = useRef(0);
  const lastVictoryCount = useRef(0);
  const lastHeadHitCount = useRef(0);
  const lastPanHitCount = useRef(0);
  const lastAltSide = useRef(0);
  const lastRepPulse = useRef(0);
  const lastHoldFloor = useRef(0);

  const { scene, animations } = useGLTF('/character/character.glb');
  const { actions, names } = useAnimations(animations, visual);
  const [, getKeys] = useKeyboardControls();
  const camera = useThree((s) => s.camera);
  const { world, rapier } = useRapier();

  // Spawn stop exercise (floor) before the first 1/2 press.
  useEffect(() => {
    beginStop(0);
    syncDrillCounters();
  }, []);

  const syncDrillCounters = () => {
    lastSqueezeCount.current = handState.squeezeCount;
    lastOpenCount.current = handState.openCount;
    lastThumbCount.current = handState.thumbCount;
    lastVictoryCount.current = handState.victoryCount;
    lastHeadHitCount.current = handState.headHitCount;
    lastPanHitCount.current = handState.panHitCount;
    lastAltSide.current = 0;
  };

  const dims = useMemo(() => {
    const box = new THREE.Box3();
    scene.traverse((o) => {
      if (o.isMesh && o.geometry) {
        if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
        box.union(o.geometry.boundingBox);
      }
    });
    const size = new THREE.Vector3();
    box.getSize(size);
    const s = size.y > 0 ? CHARACTER.height / size.y : 1; // VISUAL scale
    const ch = CHARACTER.height;
    const cs = CHARACTER.colliderScale ?? 1;
    const baseR = Math.max(ch * 0.12, (Math.max(size.x, size.z) / 2) * s * 0.6);
    const radius = baseR * cs;
    const halfH = Math.max(ch * 0.08, ch / 2 - baseR) * cs;
    return { fitScale: s, footOffset: -box.min.y * s, radius, halfH };
  }, [scene, CHARACTER.height, CHARACTER.colliderScale]);

  const playClip = (name) => {
    if (!name || currentClip.current === name) return;
    const next = actions[name];
    const prev = currentClip.current && actions[currentClip.current];
    if (prev) prev.fadeOut(0.2);
    if (next) next.reset().fadeIn(0.2).play();
    currentClip.current = name;
  };

  useEffect(() => {
    playClip(names[CHARACTER.idleIndex]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [actions, names]);

  // Park at a waypoint and start that stop's hand exercise.
  const arriveAtStop = () => {
    arrived.current = true;
    const stopIdx = Math.min(routeIdx.current + 1, STOP_EXERCISES.length - 1);
    beginStop(stopIdx);
    syncDrillCounters();
    const ex = STOP_EXERCISES[stopIdx];
    if (ex?.type === 'head' || ex?.type === 'wave') {
      stopState.prompt = altPrompt(ex, 'a');
    }
  };

  // Try to advance the guided route with key "1" (level) or "2" (height).
  // Gated on finishing the current stop exercise (same as the clickable HUD).
  const tryAdvance = (key) => {
    if (!stopState.canAdvance || stopState.nextKey !== key) return false;
    const cand = routeIdx.current + 1;
    if (cand >= ROUTE.length) return false;
    const prevY = routeIdx.current >= 0 ? ROUTE[routeIdx.current].pos[1] : GROUND_Y;
    const heightMove = Math.abs(ROUTE[cand].pos[1] - prevY) >= 0.15;
    const wantHeight = key === '2';
    if (wantHeight !== heightMove) return false;

    routeIdx.current = cand;
    arrived.current = false;
    manualOverride.current = false;
    stuckTime.current = 0;
    lastDist.current = Infinity;
    stopState.arrived = false;
    stopState.canAdvance = false;
    stopState.exerciseDone = false;
    stopState.advanceRequest = null;
    return true;
  };

  useEffect(() => {
    const onKey = (e) => {
      if (e.code === 'Digit1') tryAdvance('1');
      else if (e.code === 'Digit2') tryAdvance('2');
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useFrame((_, dtRaw) => {
    const rb = body.current;
    if (!rb) return;
    const dt = Math.min(dtRaw, 0.05);

    const keys = active ? getKeys() : {};
    const { forward, back, left, right, brake } = keys;

    // While parked at a stop doing an exercise, hands only count for the drill
    // (they do not steer the fox or cancel the guided route).
    const exercising = stopState.arrived && !stopState.exerciseDone;
    const hand = handState;

    // Poll the current stop drill (mixed exercise types). Skipped while a
    // full-screen stop game owns the moment — that game drives progress.
    if (exercising && active && !stopState.miniActive) {
      const ex = STOP_EXERCISES[stopState.stopIndex];
      const type = ex?.type;

      if (type === 'fist' && hand.squeezeCount > lastSqueezeCount.current) {
        lastSqueezeCount.current = hand.squeezeCount;
        markExerciseProgress();
      } else if (type === 'open' && hand.openCount > lastOpenCount.current) {
        lastOpenCount.current = hand.openCount;
        markExerciseProgress();
      } else if (type === 'thumb' && hand.thumbCount > lastThumbCount.current) {
        lastThumbCount.current = hand.thumbCount;
        markExerciseProgress();
      } else if (type === 'victory' && hand.victoryCount > lastVictoryCount.current) {
        lastVictoryCount.current = hand.victoryCount;
        markExerciseProgress();
      } else if (type === 'hold') {
        const need = ex.holdSec ?? ex.reps;
        if (hand.openHeld) stopState.holdAccum += dt;
        else stopState.holdAccum = Math.max(0, stopState.holdAccum - dt * 0.6);
        const floorSec = Math.floor(stopState.holdAccum);
        stopState.repsDone = Math.min(stopState.repsNeeded, floorSec);
        if (floorSec > lastHoldFloor.current) {
          lastHoldFloor.current = floorSec;
          stopState.repPulse += 1;
        }
        stopState.prompt = `Hold open palms… ${Math.min(need, stopState.holdAccum).toFixed(1)}s / ${need}s`;
        if (stopState.holdAccum >= need && !stopState.exerciseDone) {
          stopState.repsDone = stopState.repsNeeded;
          stopState.exerciseDone = true;
          stopState.canAdvance = ex.nextKey != null;
          if (ex.nextKey != null) stopState.advanceRequest = ex.nextKey;
          else {
            stopState.complete = true;
            triggerVictory();
          }
        }
      } else if (type === 'head' && hand.headHitCount > lastHeadHitCount.current) {
        lastHeadHitCount.current = hand.headHitCount;
        const side = hand.headHit;
        const want = stopState.altPhase === 'a' ? 1 : -1;
        if (side === want && side !== lastAltSide.current) {
          lastAltSide.current = side;
          markExerciseProgress();
          stopState.altPhase = stopState.altPhase === 'a' ? 'b' : 'a';
          if (!stopState.exerciseDone) {
            stopState.prompt = altPrompt(ex, stopState.altPhase);
          }
        }
      } else if (type === 'wave' && hand.panHitCount > lastPanHitCount.current) {
        lastPanHitCount.current = hand.panHitCount;
        const side = hand.panHit;
        const want = stopState.altPhase === 'a' ? -1 : 1; // left then right
        if (side === want && side !== lastAltSide.current) {
          lastAltSide.current = side;
          markExerciseProgress();
          stopState.altPhase = stopState.altPhase === 'a' ? 'b' : 'a';
          if (!stopState.exerciseDone) {
            stopState.prompt = altPrompt(ex, stopState.altPhase);
          }
        }
      }
    } else {
      syncDrillCounters();
      lastHoldFloor.current = 0;
    }

    // Auto (or HUD) 1/2 — run AFTER the drill so the last rep advances
    // in the same frame. A full-screen stop game (fist catch) holds the route
    // until the player exits it.
    if (stopState.advanceRequest && !stopState.miniActive) {
      const k = stopState.advanceRequest;
      if (tryAdvance(k)) stopState.advanceRequest = null;
    }

    // Guided auto-walk owns movement; fists must not yank us into free mode.
    const onGuidedRoute =
      routeIdx.current >= 0 && !manualOverride.current && !arrived.current;
    const handDriveOk =
      active && !exercising && !stopState.arrived && !onGuidedRoute;
    const handForward =
      handDriveOk && (hand.walk || hand.squeeze) ? 1 : 0;
    const handStrafe =
      handDriveOk && hand.tracking && Math.abs(hand.pan) > 0.2 ? hand.pan : 0;

    const f = clamp(
      (forward ? 1 : 0) - (back ? 1 : 0) + handForward,
      -1,
      1,
    ); // W / fist = +1
    const r = clamp(
      (right ? 1 : 0) -
        (left ? 1 : 0) +
        (right || left ? 0 : handStrafe),
      -1,
      1,
    ); // D / hand slide right = +1
    const t = rb.translation();

    // Floor clamp: a mesh-sized (tiny) collider can penetrate the floor slab, so
    // hard-stop the feet at GROUND_Y instead of relying on the collider alone.
    if (!climbing.current && t.y < GROUND_Y - 0.001) {
      rb.setTranslation({ x: t.x, y: GROUND_Y, z: t.z }, true);
      const lv = rb.linvel();
      if (lv.y < 0) rb.setLinvel({ x: lv.x, y: 0, z: lv.z }, true);
      t.y = GROUND_Y;
    }

    // Only WASD cancels the guided route — holding a fist after a drill
    // must not drop the fox into free roam.
    const keyboardDrive = forward || back || left || right;
    if (active && keyboardDrive && !exercising) {
      if (routeIdx.current >= 0) manualOverride.current = true;
      if (climbing.current && climbing.current.targetY !== undefined) {
        rb.setBodyType(rapier.RigidBodyType.Dynamic, true);
        rb.setGravityScale(1, true);
        climbing.current = null;
      }
      dismount.current = null;
    }

    // --- Helpers (walk toward a world horizontal dir, or stand still) ---
    const walkDir = (dx, dz) => {
      const len = Math.hypot(dx, dz) || 1;
      const mx = dx / len;
      const mz = dz / len;
      // Probe ahead + a bit higher so we catch and mount even steep ramps
      // before the tiny capsule wedges into the ramp's bottom lip.
      const down = new rapier.Ray(
        { x: t.x + mx * 0.12, y: t.y + 0.2, z: t.z + mz * 0.12 },
        { x: 0, y: -1, z: 0 }
      );
      const gh = world.castRayAndGetNormal(down, 0.6, true, undefined, undefined, undefined, body.current);
      const n = gh ? gh.normal : { x: 0, y: 1, z: 0 };
      const walkable = gh && (gh.timeOfImpact ?? gh.toi) < 0.5 && n.y > 0.25;
      const v = rb.linvel();
      if (walkable) {
        const d = mx * n.x + mz * n.z;
        let vx = mx - n.x * d;
        let vy = -n.y * d;
        let vz = mz - n.z * d;
        const l = Math.hypot(vx, vy, vz) || 1;
        rb.setLinvel(
          { x: (vx / l) * CHARACTER.moveSpeed, y: (vy / l) * CHARACTER.moveSpeed, z: (vz / l) * CHARACTER.moveSpeed },
          true
        );
      } else {
        rb.setLinvel({ x: mx * CHARACTER.moveSpeed, y: v.y, z: mz * CHARACTER.moveSpeed }, true);
      }
      heading.current = lerpAngle(heading.current, Math.atan2(mx, mz), 1 - Math.exp(-CHARACTER.turnLerp * dt));
      playClip(names[CHARACTER.walkIndex]);
    };
    const standStill = () => {
      const v = rb.linvel();
      const down = new rapier.Ray({ x: t.x, y: t.y + 0.05, z: t.z }, { x: 0, y: -1, z: 0 });
      const gh = world.castRay(down, 0.4, true, undefined, undefined, undefined, body.current);
      const grounded = gh && (gh.timeOfImpact ?? gh.toi) < 0.25;
      rb.setLinvel({ x: 0, y: grounded ? 0 : v.y, z: 0 }, true);
      playClip(names[CHARACTER.idleIndex]);
    };
    // Latch onto a ladder/rope: kinematic (rides straight up, no shove-off),
    // gravity off as a safety, climbing from wherever we grabbed.
    const grabClimb = (L, extra) => {
      climbing.current = { ...L, ...extra };
      rb.setBodyType(rapier.RigidBodyType.KinematicPositionBased, true);
      rb.setGravityScale(0, true);
      rb.setLinvel({ x: 0, y: 0, z: 0 }, true);
    };

    // Parked at a stop (spawn or waypoint): hold still until 1/2 advances.
    if (active && stopState.arrived && !climbing.current && !dismount.current) {
      standStill();
    } else if (climbing.current) {
      // ---- CLIMBING (manual: W/S; auto-path: rises to targetY) ----
      const L = climbing.current;
      const auto = L.targetY !== undefined;
      const up = auto ? 1 : f;
      // AUTO climbs to the waypoint's height (the platform top) + an overshoot to
      // clear the lip — this is usually ABOVE the ladder's own top, so it doesn't
      // stop at the side of the platform. MANUAL just goes to the ladder top.
      const ceiling = auto
        ? Math.max(L.top[1], L.targetY) + (CHARACTER.climbOvershoot ?? 0.1)
        : L.top[1];
      const newY = clamp(t.y + up * CHARACTER.climbSpeed * dt, L.base[1], ceiling);
      // Follow the ladder's actual line (base -> top) by height, so a leaning
      // ladder carries the fox forward onto the platform, not just straight up.
      // Above the ladder top the horizontal is clamped (straight up), then the
      // walk-off carries it forward onto the platform. Kinematic = no shove-off.
      const span = L.top[1] - L.base[1] || 1;
      const p = clamp((newY - L.base[1]) / span, 0, 1);
      const cx = L.base[0] + (L.top[0] - L.base[0]) * p;
      const cz = L.base[2] + (L.top[2] - L.base[2]) * p;
      rb.setNextKinematicTranslation({ x: cx, y: newY, z: cz });
      const hdx = L.top[0] - L.base[0];
      const hdz = L.top[2] - L.base[2];
      if (Math.hypot(hdx, hdz) > 0.001) heading.current = Math.atan2(hdx, hdz); // face up the lean
      playClip(names[up !== 0 ? CHARACTER.climbIndex : CHARACTER.idleIndex]);

      // Reaching the ladder top: AUTO (route) steps off by itself; MANUAL holds
      // until you keep pushing up (step off) or press Space (drop).
      const atTop = newY >= ceiling - 1e-3;
      const stepOff = !auto && atTop && f > 0;
      const done = auto ? atTop : brake || stepOff;
      if (done) {
        rb.setBodyType(rapier.RigidBodyType.Dynamic, true);
        rb.setGravityScale(1, true);
        if (auto || stepOff) {
          // Walk-off: head onto the platform for a moment, then stop. Grounded
          // (not a hop) and it halts at an edge, so it won't overshoot and fall.
          // Auto aims at the next route waypoint; manual uses the facing dir.
          let sx = Math.sin(heading.current);
          let sz = Math.cos(heading.current);
          const nextWp = auto ? ROUTE[routeIdx.current + 1] : null;
          if (nextWp) {
            const nx = nextWp.pos[0] - t.x;
            const nz = nextWp.pos[2] - t.z;
            const nl = Math.hypot(nx, nz) || 1;
            sx = nx / nl;
            sz = nz / nl;
          }
          dismount.current = { timeLeft: CHARACTER.dismountTime ?? 1.5, dx: sx, dz: sz };
        }
        const cb = L.onDone;
        climbing.current = null;
        if (cb) cb();
      }
    } else if (dismount.current) {
      // ---- WALK-OFF after a climb: go forward onto the platform, then stop.
      // Halt early if there's no ground ahead (platform edge) so we don't fall.
      const D = dismount.current;
      D.timeLeft -= dt;
      const ahead = new rapier.Ray(
        { x: t.x + D.dx * 0.1, y: t.y + 0.12, z: t.z + D.dz * 0.1 },
        { x: 0, y: -1, z: 0 }
      );
      const gh = world.castRay(ahead, 0.5, true, undefined, undefined, undefined, body.current);
      const groundAhead = gh && (gh.timeOfImpact ?? gh.toi) < 0.35;
      if (D.timeLeft <= 0 || !groundAhead) {
        dismount.current = null;
        standStill();
      } else {
        walkDir(D.dx, D.dz);
      }
    } else if (active && routeIdx.current >= 0 && !manualOverride.current) {
      // ---- GUIDED ROUTE: auto-walk/climb toward the current waypoint ----
      const wp = ROUTE[routeIdx.current];
      if (arrived.current) {
        standStill(); // reached this waypoint; wait for the stop exercise + next key
      } else if (wp.mode === 'climb') {
        const L = nearestLadder(t.x, t.z, wp.pos[1]);
        if (!L) {
          arriveAtStop();
        } else if (Math.hypot(L.base[0] - t.x, L.base[2] - t.z) < CHARACTER.ladderGrabRange) {
          // grab and auto-climb up the ladder, then step off toward the next wp
          grabClimb(L, {
            targetY: wp.pos[1],
            onDone: () => {
              arriveAtStop();
            },
          });
        } else {
          walkDir(L.base[0] - t.x, L.base[2] - t.z);
        }
      } else {
        const dx = wp.pos[0] - t.x;
        const dz = wp.pos[2] - t.z;
        const dist = Math.hypot(dx, dz);
        if (dist > 0.06) {
          walkDir(dx, dz);
          // Stuck recovery: if we stop making progress (caught on a plank edge),
          // hop up to clear the lip.
          if (lastDist.current - dist < 0.0015) {
            stuckTime.current += dt;
            if (stuckTime.current > 0.3) {
              const v = rb.linvel();
              rb.setLinvel({ x: v.x, y: 1.5, z: v.z }, true);
              stuckTime.current = 0;
            }
          } else {
            stuckTime.current = 0;
          }
          lastDist.current = dist;
        } else {
          standStill();
          arriveAtStop();
        }
      }
    } else if (active) {
      // ---- MANUAL: camera-relative movement (W = into screen, D = right) ----
      camera.getWorldDirection(_camDir);
      _camDir.y = 0;
      if (_camDir.lengthSq() < 1e-6) _camDir.set(0, 0, -1);
      _camDir.normalize();
      _camRight.crossVectors(_camDir, UP).normalize();
      _move.set(0, 0, 0).addScaledVector(_camDir, f).addScaledVector(_camRight, r);
      const moving = _move.lengthSq() > 1e-4;
      if (moving) {
        _move.normalize();
        walkDir(_move.x, _move.z);
      } else {
        standStill();
        // Grab a ladder: press forward near one.
        if (f > 0) {
          const near = LADDERS.find(
            (L) => Math.hypot(t.x - L.base[0], t.z - L.base[2]) < CHARACTER.ladderGrabRange && t.y <= L.top[1] + 0.1
          );
          if (near) grabClimb(near);
        }
      }
      // Allow grabbing while walking into a ladder too.
      if (moving && f > 0) {
        const near = LADDERS.find(
          (L) => Math.hypot(t.x - L.base[0], t.z - L.base[2]) < CHARACTER.ladderGrabRange && t.y <= L.top[1] + 0.1
        );
        if (near) grabClimb(near);
      }
    } else {
      playClip(names[CHARACTER.idleIndex]); // freecam: idle
    }

    // Each counted rep: little hop so the fox "feels" the exercise
    // (applied after standStill so it isn't zeroed the same frame).
    if (stopState.repPulse > lastRepPulse.current) {
      lastRepPulse.current = stopState.repPulse;
      if (!climbing.current) {
        const lv = rb.linvel();
        rb.setLinvel({ x: lv.x, y: Math.max(lv.y, 1.15), z: lv.z }, true);
        playClip(names[CHARACTER.climbIndex] ?? names[CHARACTER.walkIndex]);
      }
    }

    // Victory: hop clip + spin in place.
    const celebrating = gameFlow.phase === 'victory' || stopState.complete;
    if (celebrating) {
      playClip(names[CHARACTER.climbIndex] ?? names[CHARACTER.idleIndex]);
      heading.current += dt * 1.8;
    }

    if (facing.current) facing.current.rotation.y = heading.current + CHARACTER.modelYawOffset;

    // Chase camera: 45° up-and-behind the heading, looking down at the head,
    // with collision (pull in past walls/props/platforms so it never clips).
    // Skipped during the opening fly-through (IntroFlight owns the camera).
    if (active && gameFlow.phase !== 'intro') {
      const hx = Math.sin(heading.current);
      const hz = Math.cos(heading.current);
      const lookY = t.y + CHARACTER.camLookHeight;
      const horiz = CHARACTER.camDistance * Math.cos(CHARACTER.camAngle);
      const vert = CHARACTER.camDistance * Math.sin(CHARACTER.camAngle);
      const rx = -hx * horiz;
      const ry = vert;
      const rz = -hz * horiz;
      const rayLen = Math.hypot(rx, ry, rz) || 1; // == camDistance
      const ndx = rx / rayLen;
      const ndy = ry / rayLen;
      const ndz = rz / rayLen;

      const ray = new rapier.Ray({ x: t.x, y: lookY, z: t.z }, { x: ndx, y: ndy, z: ndz });
      const hit = world.castRay(ray, rayLen, true, undefined, undefined, undefined, body.current);
      let dist = rayLen;
      if (hit) {
        const toi = hit.timeOfImpact ?? hit.toi;
        dist = clamp(toi - 0.03, 0.1, rayLen);
      }
      _camGoal.set(t.x + ndx * dist, lookY + ndy * dist, t.z + ndz * dist);
      camera.position.lerp(_camGoal, 1 - Math.exp(-CHARACTER.camLerp * dt));
      camera.position.set(
        clamp(camera.position.x, CAM_BOUNDS.min[0], CAM_BOUNDS.max[0]),
        clamp(camera.position.y, CAM_BOUNDS.min[1], CAM_BOUNDS.max[1]),
        clamp(camera.position.z, CAM_BOUNDS.min[2], CAM_BOUNDS.max[2])
      );
      camera.lookAt(t.x, lookY, t.z);
    }
  });

  return (
    <RigidBody
      ref={body}
      colliders={false}
      position={CHARACTER.spawn}
      enabledRotations={[false, false, false]} // stays upright, no spin
      ccd
      canSleep={false}
    >
      <group ref={visual}>
        <group ref={facing}>
          {/* Scale/offset live on this wrapper — never on the shared scene. */}
          <group scale={dims.fitScale} position={[0, dims.footOffset + CHARACTER.groundOffset, 0]}>
            <primitive object={scene} />
          </group>
        </group>
      </group>
      {/* Center at halfH+radius so the capsule BOTTOM sits at the feet (y=0). */}
      <CapsuleCollider args={[dims.halfH, dims.radius]} position={[0, dims.halfH + dims.radius, 0]} />
    </RigidBody>
  );
}

useGLTF.preload('/character/character.glb');
