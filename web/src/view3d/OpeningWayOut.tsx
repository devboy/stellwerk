import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Button } from '../design';
import { studioGate } from './studioGate';

/** A wait this long after the page was asked for is one worth leaving. */
const OFFER_AFTER_MS = 10_000;

/** Offers the flat view on the start screen, once the wait for the studio has grown long. */
export function OpeningWayOut() {
  const [due, setDue] = useState(false);
  useEffect(() => {
    const timer = window.setTimeout(() => setDue(true), Math.max(0, OFFER_AFTER_MS - performance.now()));
    return () => window.clearTimeout(timer);
  }, []);
  const screen = document.getElementById('start');
  return due && screen ? createPortal(<Button onClick={studioGate.leave}>Open in 2D instead</Button>, screen) : null;
}
