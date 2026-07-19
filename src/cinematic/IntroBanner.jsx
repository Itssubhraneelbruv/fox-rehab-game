import { useEffect, useState } from 'react';
import { gameFlow } from '../flow/gameFlow';
import './IntroBanner.css';

/** Soft title card over the opening apple → path → player fly-through. */
export default function IntroBanner({ visible }) {
  const [phase, setPhase] = useState('intro');

  useEffect(() => {
    const id = window.setInterval(() => setPhase(gameFlow.phase), 80);
    return () => window.clearInterval(id);
  }, []);

  if (!visible || phase !== 'intro') return null;

  return (
    <div className="intro-banner" aria-hidden="true">
      <span>Your trail</span>
      <strong>From the apple home</strong>
      <p>Watch the path — then follow it with your hands.</p>
    </div>
  );
}
