import { useEffect, useState } from 'react';
import { STOP_EXERCISES } from './exercises';
import { gameFlow } from '../flow/gameFlow';
import './ExerciseDemo.css';

/**
 * Big motion-graphic "video" of the current stop exercise.
 * Plays full-bleed on arrival, then settles into a corner while the player copies it.
 */
export default function ExerciseDemo({ visible }) {
  const [token, setToken] = useState(0);
  const [stopIndex, setStopIndex] = useState(0);
  const [mode, setMode] = useState('hidden'); // hidden | full | mini

  useEffect(() => {
    const id = window.setInterval(() => {
      if (gameFlow.demoToken !== token) {
        setToken(gameFlow.demoToken);
        setStopIndex(gameFlow.demoStopIndex);
        setMode('full');
      }
    }, 80);
    return () => window.clearInterval(id);
  }, [token]);

  useEffect(() => {
    if (mode !== 'full') return undefined;
    const id = window.setTimeout(() => setMode('mini'), 4200);
    return () => window.clearTimeout(id);
  }, [mode, token]);

  if (!visible || mode === 'hidden') return null;

  const ex = STOP_EXERCISES[stopIndex] ?? STOP_EXERCISES[0];

  return (
    <div className={`ex-demo ex-demo--${mode}`} aria-label="Exercise demonstration">
      <div className="ex-demo-frame">
        <div className={`ex-demo-stage ex-demo-stage--${ex.type}`}>
          <DemoFigure type={ex.type} />
          <div className="ex-demo-scan" />
        </div>
        <div className="ex-demo-copy">
          <span className="ex-demo-kicker">Follow along</span>
          <strong>{ex.title}</strong>
          <p>{ex.prompt}</p>
        </div>
      </div>
    </div>
  );
}

function DemoFigure({ type }) {
  switch (type) {
    case 'fist':
      return (
        <div className="fig fig-fist">
          <div className="fig-arm" />
          <div className="fig-hand fig-hand--fist" />
          <div className="fig-hand fig-hand--open" />
        </div>
      );
    case 'open':
      return (
        <div className="fig fig-open">
          <div className="fig-arm" />
          <div className="fig-palm" />
          <div className="fig-fingers">
            <i /><i /><i /><i /><i />
          </div>
        </div>
      );
    case 'head':
      return (
        <div className="fig fig-head">
          <div className="fig-body" />
          <div className="fig-neck" />
          <div className="fig-face">
            <span className="fig-eye" />
            <span className="fig-eye" />
          </div>
        </div>
      );
    case 'wave':
      return (
        <div className="fig fig-wave">
          <div className="fig-wave-hands">
            <div className="fig-wave-hand" />
            <div className="fig-wave-hand" />
          </div>
          <div className="fig-wave-trail" />
        </div>
      );
    case 'thumb':
      return (
        <div className="fig fig-thumb">
          <div className="fig-thumb-fist" />
          <div className="fig-thumb-up" />
        </div>
      );
    case 'victory':
      return (
        <div className="fig fig-victory">
          <div className="fig-v-palm" />
          <div className="fig-v-finger fig-v-finger--l" />
          <div className="fig-v-finger fig-v-finger--r" />
        </div>
      );
    case 'hold':
      return (
        <div className="fig fig-hold">
          <div className="fig-hold-ring" />
          <div className="fig-hold-palms">
            <div className="fig-hold-palm" />
            <div className="fig-hold-palm" />
          </div>
          <div className="fig-hold-timer" />
        </div>
      );
    default:
      return <div className="fig fig-open" />;
  }
}
