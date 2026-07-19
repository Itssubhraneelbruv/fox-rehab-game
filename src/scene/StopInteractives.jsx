import { useEffect, useMemo, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import { RigidBody } from '@react-three/rapier';
import * as THREE from 'three';
import { STOP_EXERCISES, stopState } from '../stops/exercises';
import { allWorldGamePoses } from '../stops/worldGames';
import { handState } from '../tracking/handControls';

const WOOD = '#8b5a2b';
const WOOD_DARK = '#5c3a1a';
const STONE = '#6b7280';
const STONE_DARK = '#3f4450';
const METAL = '#9aa4b2';
const GLOW = '#e8c27a';

/**
 * Physical path challenges at each stop — doors, rocks + hammer, bridges, etc.
 * Driven by the current stop's exercise progress.
 */
export default function StopInteractives() {
  const poses = useMemo(() => allWorldGamePoses(), []);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    const id = window.setInterval(() => setTick((n) => n + 1), 50);
    return () => window.clearInterval(id);
  }, []);

  void tick;

  return (
    <group>
      {poses.map((pose) => (
        <StopChallenge key={pose.stopIndex} pose={pose} />
      ))}
    </group>
  );
}

function StopChallenge({ pose }) {
  const active = stopState.stopIndex === pose.stopIndex && stopState.arrived;
  const done = active && stopState.exerciseDone;
  const pct = active
    ? Math.min(1, stopState.repsDone / Math.max(1, stopState.repsNeeded))
    : pose.stopIndex < stopState.stopIndex || stopState.complete
      ? 1
      : 0;
  const pulse = stopState.repPulse;
  const live = {
    head: handState.headPitch,
    pan: handState.pan,
    open: handState.openHeld,
  };

  // Keep completed challenges open/cleared; hide future ones lightly.
  const visible = pct > 0 || active || pose.stopIndex <= stopState.stopIndex;

  if (!visible && pose.stopIndex > stopState.stopIndex + 1) return null;

  const common = { pose, pct, done, active, pulse, live };

  switch (pose.type) {
    case 'open':
      return <GateDoors {...common} />;
    case 'fist':
      return <RockAndHammer {...common} />;
    case 'head':
      return <BalanceBeam {...common} />;
    case 'wave':
      return <BridgePlanks {...common} />;
    case 'thumb':
      return <LiftPad {...common} />;
    case 'victory':
      return <StarLanterns {...common} />;
    case 'hold':
      return <ChargeCrystal {...common} />;
    default:
      return <RockAndHammer {...common} />;
  }
}

/* ---------- Open palms: hinged double doors ---------- */
function GateDoors({ pose, pct, done, active }) {
  const open = done ? 1 : pct;
  const yaw = pose.yaw;
  const block = active && !done;

  return (
    <group position={pose.position} rotation={[0, yaw, 0]}>
      <DoorLeaf side={-1} open={open} />
      <DoorLeaf side={1} open={open} />
      {block && (
        <RigidBody type="fixed" colliders="cuboid" position={[0, 0.09, 0]}>
          <mesh visible={false}>
            <boxGeometry args={[0.22, 0.18, 0.04]} />
          </mesh>
        </RigidBody>
      )}
      {active && !done && <HintRing y={0.22} />}
    </group>
  );
}

function DoorLeaf({ side, open }) {
  const hingeX = side * 0.11;
  const swing = side * open * (Math.PI * 0.72);
  return (
    <group position={[hingeX, 0.09, 0]} rotation={[0, swing, 0]}>
      <mesh position={[side * 0.055, 0, 0]} castShadow>
        <boxGeometry args={[0.11, 0.18, 0.025]} />
        <meshStandardMaterial color={WOOD} roughness={0.75} />
      </mesh>
      <mesh position={[side * 0.09, 0.02, 0.016]}>
        <boxGeometry args={[0.015, 0.02, 0.01]} />
        <meshStandardMaterial color={METAL} metalness={0.6} roughness={0.35} />
      </mesh>
    </group>
  );
}

/* ---------- Fist: rock barrier + swinging hammer ---------- */
function RockAndHammer({ pose, pct, done, active, pulse }) {
  const hammer = useRef(null);
  const swing = useRef(0);
  const lastPulse = useRef(pulse);
  const block = active && !done;

  useFrame((_, dt) => {
    if (pulse !== lastPulse.current) {
      lastPulse.current = pulse;
      swing.current = 1;
    }
    swing.current = Math.max(0, swing.current - dt * 2.8);
    if (hammer.current) {
      // Rest raised, smash down on pulse.
      const a = -0.35 + Math.sin((1 - swing.current) * Math.PI) * -1.1 * (swing.current > 0 ? 1 : 0);
      hammer.current.rotation.z = a;
    }
  });

  const crack = done ? 3 : pct >= 0.66 ? 2 : pct >= 0.33 ? 1 : 0;

  return (
    <group position={pose.position} rotation={[0, pose.yaw, 0]}>
      {/* Hammer in fox's "hands" area — swings on each fist rep */}
      <group ref={hammer} position={[-0.08, 0.12, -0.02]} rotation={[0, 0, -0.35]}>
        <mesh position={[0, -0.04, 0]}>
          <cylinderGeometry args={[0.008, 0.01, 0.1, 8]} />
          <meshStandardMaterial color={WOOD_DARK} />
        </mesh>
        <mesh position={[0, -0.1, 0]} rotation={[0, 0, Math.PI / 2]}>
          <boxGeometry args={[0.045, 0.028, 0.028]} />
          <meshStandardMaterial color={METAL} metalness={0.55} roughness={0.4} />
        </mesh>
      </group>

      {/* Rock chunks */}
      {!done && (
        <group position={[0.06, 0.05, 0.02]}>
          <RockChunk
            pos={[0, 0, 0]}
            scale={1}
            rot={[0.1, 0.2, 0]}
            offset={crack >= 1 ? [-0.02, -0.01, 0.01] : [0, 0, 0]}
          />
          <RockChunk
            pos={[0.03, 0.02, -0.01]}
            scale={0.7}
            rot={[-0.2, 0.4, 0.1]}
            offset={crack >= 2 ? [0.04, 0.01, -0.02] : [0, 0, 0]}
          />
          <RockChunk
            pos={[-0.02, 0.03, 0.02]}
            scale={0.55}
            rot={[0.3, -0.2, 0.2]}
            offset={crack >= 3 ? [-0.05, -0.02, 0.03] : [0, 0, 0]}
          />
        </group>
      )}

      {done && (
        <group>
          <RockChunk pos={[0.12, 0.01, 0.04]} scale={0.6} rot={[0.5, 1, 0.2]} />
          <RockChunk pos={[-0.05, 0.01, -0.06]} scale={0.5} rot={[-0.4, 0.8, -0.3]} />
          <RockChunk pos={[0.04, 0.01, -0.08]} scale={0.4} rot={[0.2, -0.6, 0.5]} />
        </group>
      )}

      {block && (
        <RigidBody type="fixed" colliders="cuboid" position={[0.05, 0.06, 0]}>
          <mesh visible={false}>
            <boxGeometry args={[0.16, 0.12, 0.1]} />
          </mesh>
        </RigidBody>
      )}
      {active && !done && <HintRing y={0.2} />}
    </group>
  );
}

function RockChunk({ pos, scale, rot, offset = [0, 0, 0] }) {
  return (
    <mesh
      position={[pos[0] + offset[0], pos[1] + offset[1], pos[2] + offset[2]]}
      rotation={rot}
      scale={scale}
      castShadow
    >
      <dodecahedronGeometry args={[0.055, 0]} />
      <meshStandardMaterial color={STONE} roughness={0.9} />
    </mesh>
  );
}

/* ---------- Head: tilting balance plank ---------- */
function BalanceBeam({ pose, pct, done, active, live }) {
  const tilt = active && !done ? live.head * 0.55 : 0;
  const settled = done ? 0 : (1 - pct) * 0.15;
  return (
    <group position={pose.position} rotation={[0, pose.yaw, 0]}>
      <mesh position={[-0.1, 0.03, 0]}>
        <boxGeometry args={[0.03, 0.06, 0.03]} />
        <meshStandardMaterial color={STONE_DARK} />
      </mesh>
      <mesh position={[0.1, 0.03, 0]}>
        <boxGeometry args={[0.03, 0.06, 0.03]} />
        <meshStandardMaterial color={STONE_DARK} />
      </mesh>
      <mesh
        position={[0, 0.07 + settled * 0.02, 0]}
        rotation={[0, 0, tilt + (done ? 0 : Math.sin(pct * 6) * 0.02)]}
      >
        <boxGeometry args={[0.28, 0.02, 0.06]} />
        <meshStandardMaterial color={WOOD} roughness={0.7} />
      </mesh>
      {active && !done && <HintRing y={0.18} />}
    </group>
  );
}

/* ---------- Wave: bridge planks appear ---------- */
function BridgePlanks({ pose, pct, done, active, live }) {
  const need = STOP_EXERCISES[pose.stopIndex]?.reps ?? 4;
  const laid = done ? need : Math.floor(pct * need + 0.001);
  return (
    <group position={pose.position} rotation={[0, pose.yaw, 0]}>
      <mesh position={[-0.14, 0.02, 0]}>
        <boxGeometry args={[0.06, 0.05, 0.08]} />
        <meshStandardMaterial color={STONE_DARK} />
      </mesh>
      <mesh position={[0.14, 0.02, 0]}>
        <boxGeometry args={[0.06, 0.05, 0.08]} />
        <meshStandardMaterial color={STONE_DARK} />
      </mesh>
      {Array.from({ length: need }, (_, i) => {
        const on = i < laid;
        const x = -0.1 + (i / Math.max(need - 1, 1)) * 0.2;
        const sway = active && !done ? live.pan * 0.02 : 0;
        return (
          <mesh
            key={i}
            position={[x + sway, on ? 0.045 : -0.08, 0]}
            rotation={[0, 0, (i - need / 2) * 0.03]}
            visible={on || active}
          >
            <boxGeometry args={[0.04, 0.015, 0.07]} />
            <meshStandardMaterial
              color={on ? WOOD : '#3a3030'}
              transparent={!on}
              opacity={on ? 1 : 0.25}
            />
          </mesh>
        );
      })}
      {active && !done && <HintRing y={0.16} />}
    </group>
  );
}

/* ---------- Thumb: rising lift pad ---------- */
function LiftPad({ pose, pct, done, active }) {
  const y = 0.02 + pct * 0.14;
  return (
    <group position={pose.position} rotation={[0, pose.yaw, 0]}>
      <mesh position={[0, 0.08, 0]}>
        <cylinderGeometry args={[0.01, 0.01, 0.2, 8]} />
        <meshStandardMaterial color={METAL} metalness={0.5} />
      </mesh>
      <mesh position={[0, y, 0]}>
        <cylinderGeometry args={[0.08, 0.08, 0.02, 16]} />
        <meshStandardMaterial color={WOOD} />
      </mesh>
      {done && (
        <pointLight position={[0, y + 0.05, 0]} intensity={0.4} distance={0.6} color={GLOW} />
      )}
      {active && !done && <HintRing y={0.22} />}
    </group>
  );
}

/* ---------- Victory: lantern stars light up ---------- */
function StarLanterns({ pose, pct, done, active }) {
  const need = STOP_EXERCISES[pose.stopIndex]?.reps ?? 3;
  const lit = done ? need : Math.floor(pct * need + 0.001);
  return (
    <group position={pose.position} rotation={[0, pose.yaw, 0]}>
      {Array.from({ length: need }, (_, i) => {
        const on = i < lit;
        const a = (i / need) * Math.PI - Math.PI / 2;
        return (
          <mesh key={i} position={[Math.cos(a) * 0.12, 0.12 + (i % 2) * 0.04, Math.sin(a) * 0.08]}>
            <octahedronGeometry args={[0.025, 0]} />
            <meshStandardMaterial
              color={on ? GLOW : STONE}
              emissive={on ? GLOW : '#000'}
              emissiveIntensity={on ? 1.2 : 0}
            />
          </mesh>
        );
      })}
      {active && !done && <HintRing y={0.2} />}
    </group>
  );
}

/* ---------- Hold: charging crystal ---------- */
function ChargeCrystal({ pose, pct, done, active, live }) {
  const charge = done ? 1 : active ? Math.max(pct, live.open ? pct : pct * 0.85) : pct;
  return (
    <group position={pose.position} rotation={[0, pose.yaw, 0]}>
      <mesh position={[0, 0.02, 0]}>
        <cylinderGeometry args={[0.04, 0.05, 0.03, 8]} />
        <meshStandardMaterial color={STONE_DARK} />
      </mesh>
      <mesh position={[0, 0.08 + charge * 0.02, 0]} rotation={[0, Math.PI / 4, 0]}>
        <octahedronGeometry args={[0.05, 0]} />
        <meshStandardMaterial
          color={GLOW}
          emissive={GLOW}
          emissiveIntensity={0.3 + charge * 1.4}
          transparent
          opacity={0.55 + charge * 0.45}
        />
      </mesh>
      <mesh position={[0, 0.04, 0]}>
        <cylinderGeometry args={[0.012, 0.012, 0.12 * charge + 0.01, 8]} />
        <meshStandardMaterial
          color={GLOW}
          emissive={GLOW}
          emissiveIntensity={live.open ? 1.5 : 0.4}
        />
      </mesh>
      {active && !done && <HintRing y={0.22} />}
    </group>
  );
}

function HintRing({ y }) {
  const ref = useRef(null);
  useFrame(({ clock }) => {
    if (ref.current) {
      const s = 1 + Math.sin(clock.elapsedTime * 3) * 0.08;
      ref.current.scale.set(s, 1, s);
      ref.current.material.opacity = 0.35 + Math.sin(clock.elapsedTime * 3) * 0.15;
    }
  });
  return (
    <mesh ref={ref} position={[0, y, 0]} rotation={[-Math.PI / 2, 0, 0]}>
      <ringGeometry args={[0.1, 0.12, 24]} />
      <meshBasicMaterial color={GLOW} transparent opacity={0.4} side={THREE.DoubleSide} />
    </mesh>
  );
}
