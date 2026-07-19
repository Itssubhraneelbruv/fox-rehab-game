import { useState, useEffect, useCallback, Suspense, useRef } from 'react';
import { Canvas } from '@react-three/fiber';
import { OrbitControls, KeyboardControls } from '@react-three/drei';
import { Physics } from '@react-three/rapier';
import World from './scene/World';
import Character from './scene/Character';
import Boundaries from './scene/Boundaries';
import Props from './scene/Props';
import WorldTuner from './dev/WorldTuner';
import FlyCam from './dev/FlyCam';
import Probe from './dev/Probe';
import PropPlacer from './dev/PropPlacer';
import PropReadout from './dev/PropReadout';
import IntroFlight from './cinematic/IntroFlight';
import IntroBanner from './cinematic/IntroBanner';
import { WORLD_TRANSFORM, GROUND_Y } from './config';
import { HandControls, handState } from './tracking/handControls';
import { gameFlow } from './flow/gameFlow';
import StopHud from './stops/StopHud';
import ExerciseDemo from './stops/ExerciseDemo';
import BirdGame from './stops/BirdGame';
import FistCatchStop from './stops/FistCatchStop';
import FruitSliceStop from './stops/FruitSliceStop';
import SnipperStop from './stops/SnipperStop';
import LighthouseStop from './stops/LighthouseStop';
import MasterpieceStop from './stops/MasterpieceStop';
import VictoryScreen from './stops/VictoryScreen';
import './handHud.css';

// Show collider wireframes (floor/walls). Set false for the clean look.
const DEBUG = false;
const DEG = Math.PI / 180;
const PROP_URLS = ['/models/rope.glb', '/models/apple.glb','/models/plank.glb', '/models/books.glb'];

const KEYMAP = [
  { name: 'forward', keys: ['ArrowUp', 'KeyW'] },
  { name: 'back', keys: ['ArrowDown', 'KeyS'] },
  { name: 'left', keys: ['ArrowLeft', 'KeyA'] },
  { name: 'right', keys: ['ArrowRight', 'KeyD'] },
  { name: 'brake', keys: ['Space'] },
  // Fly-cam only (freecam mode).
  { name: 'up', keys: ['KeyE'] },
  { name: 'down', keys: ['KeyQ'] },
  { name: 'boost', keys: ['ShiftLeft', 'ShiftRight'] },
];

export default function App() {
  const [transform, setTransform] = useState(WORLD_TRANSFORM);
  // Play mode by default; press C for freecam + placing props.
  const [freeCam, setFreeCam] = useState(false);
  const [phase, setPhase] = useState(gameFlow.phase);
  const [hud, setHud] = useState({
    hint: 'Starting camera…',
    gestureLabel: '—',
    fist: 0,
    headPitch: 0,
    walk: false,
  });

  const videoRef = useRef(null);
  const previewRef = useRef(null);
  const labelRef = useRef(null);
  const handsRef = useRef(null);

  // Prop-placement tool state.
  const [propUrl, setPropUrl] = useState(PROP_URLS[0]);
  const [propPos, setPropPos] = useState([0, GROUND_Y + 0.5, 0]);
  const [propRot, setPropRot] = useState([0, 0, 0]); // radians
  const [propScale, setPropScale] = useState(1);
  const [propBaseY, setPropBaseY] = useState(GROUND_Y);
  const [captured, setCaptured] = useState([]);

  const placeProp = useCallback((x, z) => {
    setPropPos((p) => [x, p[1], z]);
  }, []);
  const dropToFloor = () => setPropPos((p) => [p[0], p[1] - (propBaseY - GROUND_Y), p[2]]);

  const playing = phase === 'playing' && !freeCam;

  // Start MediaPipe hand / fist tracking.
  useEffect(() => {
    const video = videoRef.current;
    const canvas = previewRef.current;
    const label = labelRef.current;
    if (!video || !canvas) return undefined;

    const controls = new HandControls(video, canvas, label);
    handsRef.current = controls;
    controls.start().catch((err) => {
      console.warn(err);
      if (label) label.textContent = 'Camera blocked — use WASD';
      handState.hint = 'Camera blocked. Use WASD / arrows.';
    });

    const id = window.setInterval(() => {
      setHud({
        hint: handState.hint,
        gestureLabel: handState.gestureLabel,
        fist: handState.fist,
        headPitch: handState.headPitch,
        walk: handState.walk,
      });
      setPhase(gameFlow.phase);
    }, 80);

    return () => {
      window.clearInterval(id);
      controls.stop();
    };
  }, []);

  useEffect(() => {
    const onKey = (e) => {
      if (e.code === 'KeyC') {
        setFreeCam((f) => !f);
        return;
      }
      if (!freeCam) return; // prop nudging only in freecam mode

      const big = e.shiftKey;
      const mv = big ? 1.5 : 0.25;
      const rot = (big ? 15 : 5) * DEG;
      const sc = big ? 0.5 : 0.1;

      const bump = (i, d) => setPropPos((p) => p.map((v, k) => (k === i ? v + d : v)));
      const spin = (i, d) => setPropRot((r) => r.map((v, k) => (k === i ? v + d : v)));

      switch (e.code) {
        case 'KeyJ': bump(0, -mv); break;
        case 'KeyL': bump(0, +mv); break;
        case 'KeyU': bump(1, +mv); break;
        case 'KeyO': bump(1, -mv); break;
        case 'KeyI': bump(2, -mv); break;
        case 'KeyK': bump(2, +mv); break;
        case 'BracketLeft': spin(1, -rot); break; // yaw
        case 'BracketRight': spin(1, +rot); break;
        case 'Semicolon': spin(0, -rot); break; // pitch
        case 'Quote': spin(0, +rot); break;
        case 'KeyN': spin(2, -rot); break; // roll
        case 'KeyM': spin(2, +rot); break;
        case 'Comma': setPropScale((s) => Math.max(0.01, s - sc)); break;
        case 'Period': setPropScale((s) => s + sc); break;
        default: return;
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [freeCam]);

  return (
    <>
      <KeyboardControls map={KEYMAP}>
        <Canvas gl={{ antialias: false }} camera={{ position: [0.9, 2.9, 7.2], fov: 50 }}>
          <ambientLight intensity={0.8} />
          <directionalLight position={[5, 10, 5]} intensity={1} />

          <World transform={transform} />

          <Physics debug={DEBUG} gravity={[0, -9.81, 0]}>
            <Boundaries />
            <Suspense fallback={null}>
              <Props />
            </Suspense>
            <Suspense fallback={null}>
              <Character active={playing || phase === 'victory'} />
            </Suspense>
          </Physics>

          {!freeCam && <IntroFlight enabled={phase === 'intro'} />}

          {freeCam && (
            <>
              <Suspense fallback={null}>
                <PropPlacer
                  url={propUrl}
                  position={propPos}
                  rotation={propRot}
                  scale={propScale}
                  onMeasure={({ minY }) => setPropBaseY(minY)}
                />
              </Suspense>
              <Probe onPlace={placeProp} />
              <FlyCam speed={8} />
              <OrbitControls makeDefault />
            </>
          )}
        </Canvas>
      </KeyboardControls>

      {freeCam && <WorldTuner value={transform} onChange={setTransform} />}

      <video ref={videoRef} className="hand-webcam" playsInline muted />

      <IntroBanner visible={!freeCam} />
      <ExerciseDemo visible={!freeCam && (phase === 'playing' || phase === 'victory')} />
      <BirdGame visible={!freeCam && phase === 'playing'} />
      <FistCatchStop visible={!freeCam && phase === 'playing'} />
      <FruitSliceStop visible={!freeCam && phase === 'playing'} />
      <SnipperStop visible={!freeCam && phase === 'playing'} />
      <LighthouseStop visible={!freeCam && phase === 'playing'} />
      <MasterpieceStop visible={!freeCam && phase === 'playing'} />
      <VictoryScreen visible={!freeCam} />

      <aside
        className="hand-hud"
        aria-label="Hand exercise controls"
        style={{ opacity: phase === 'intro' ? 0.35 : 1, zIndex: freeCam ? 5 : 20 }}
      >
        <header>
          <strong>Hand drive</strong>
          <span ref={labelRef}>Camera off</span>
        </header>
        <canvas ref={previewRef} className="hand-preview" />
        <div className="hand-meters">
          <label>
            Fist · <em>{hud.gestureLabel}</em>
            <i className="bar"><i style={{ width: `${Math.round(hud.fist * 100)}%` }} /></i>
          </label>
          <label>
            Head · {hud.headPitch > 0.35 ? 'up' : hud.headPitch < -0.35 ? 'down' : 'center'}
            <span className="steer">
              <i style={{ left: `${50 + hud.headPitch * 42}%` }} />
            </span>
          </label>
        </div>
        <p className="hand-hint">
          {phase === 'intro' ? 'Watch the path from the apple…' : hud.hint}
        </p>
        <ul className="hand-help">
          <li><b>At stops</b> — rescue birds by doing the drill</li>
          <li><b>Videos</b> — drop clips in public/media/exercises/</li>
          <li><b>WASD</b> — free roam · <b>C</b> freecam</li>
        </ul>
        {hud.walk && phase === 'playing' && <div className="hand-badge">Walking</div>}
      </aside>

      {!freeCam && phase !== 'intro' && <StopHud />}

      {freeCam && (
        <PropReadout
          urls={PROP_URLS}
          url={propUrl}
          setUrl={setPropUrl}
          pos={propPos}
          setPos={setPropPos}
          rotDeg={propRot.map((r) => r / DEG)}
          setRotAxisDeg={(i, d) => setPropRot((r) => r.map((v, k) => (k === i ? d * DEG : v)))}
          scale={propScale}
          setScale={setPropScale}
          onDropToFloor={dropToFloor}
          captured={captured}
          onCapture={() =>
            setCaptured((c) => [...c, { url: propUrl, position: propPos, rotation: propRot, scale: propScale }])
          }
          onUndo={() => setCaptured((c) => c.slice(0, -1))}
          onClear={() => setCaptured([])}
        />
      )}
    </>
  );
}
