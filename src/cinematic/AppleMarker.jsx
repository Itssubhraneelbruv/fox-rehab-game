import { useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';

/** Glowing apple goal marker on the ceiling beam (no apple.glb in repo). */
export const APPLE_POS = [-0.1, 2.32, 5.9];

export default function AppleMarker() {
  const group = useRef(null);
  const glow = useRef(null);

  useFrame(({ clock }) => {
    const t = clock.elapsedTime;
    if (group.current) {
      group.current.position.y = APPLE_POS[1] + Math.sin(t * 2.2) * 0.04;
      group.current.rotation.y = t * 0.7;
    }
    if (glow.current) {
      glow.current.material.opacity = 0.35 + Math.sin(t * 3) * 0.12;
    }
  });

  return (
    <group ref={group} position={APPLE_POS}>
      {/* apple body */}
      <mesh castShadow>
        <sphereGeometry args={[0.08, 24, 24]} />
        <meshStandardMaterial color="#c23b2e" roughness={0.35} metalness={0.1} />
      </mesh>
      {/* highlight cheek */}
      <mesh position={[0.035, 0.02, 0.05]} scale={0.45}>
        <sphereGeometry args={[0.08, 16, 16]} />
        <meshStandardMaterial color="#e85a4a" roughness={0.3} />
      </mesh>
      {/* stem */}
      <mesh position={[0, 0.09, 0]} rotation={[0.2, 0, 0.15]}>
        <cylinderGeometry args={[0.008, 0.01, 0.05, 8]} />
        <meshStandardMaterial color="#3d2a1a" />
      </mesh>
      {/* leaf */}
      <mesh position={[0.03, 0.1, 0]} rotation={[0, 0, -0.8]}>
        <sphereGeometry args={[0.025, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.5]} />
        <meshStandardMaterial color="#5a9a3a" side={THREE.DoubleSide} />
      </mesh>
      {/* soft glow */}
      <mesh ref={glow} scale={1.8}>
        <sphereGeometry args={[0.08, 16, 16]} />
        <meshBasicMaterial color="#ff6b4a" transparent opacity={0.35} depthWrite={false} />
      </mesh>
    </group>
  );
}
