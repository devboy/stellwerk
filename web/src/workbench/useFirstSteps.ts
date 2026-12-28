import { useEffect, useRef } from 'react';
import { beginPress } from '../views/rackGesture';
import type { CameraRequest } from '../views/scene';
import type { Workbench } from './api';
import { after, lessonNow, START, type Deed, type Lesson, type Progress } from './lessons';
import { usePreference } from '../client/preferences';

/** Calls `looked` once someone drags or scrolls in the rack. */
function useLookingAround(wanted: boolean, looked: () => void) {
  const latest = useRef(looked);
  latest.current = looked;
  useEffect(() => {
    if (!wanted) return;
    let press: ReturnType<typeof beginPress> | null = null;
    const onRack = (event: Event) => event.target instanceof Element && !!event.target.closest('.rack-surface');
    const down = (event: PointerEvent) => {
      press = onRack(event) ? beginPress({ x: event.clientX, y: event.clientY }, event.timeStamp) : null;
    };
    const move = (event: PointerEvent) => {
      if (event.buttons && press?.move({ x: event.clientX, y: event.clientY })) latest.current();
    };
    const wheel = (event: WheelEvent) => {
      if (onRack(event)) latest.current();
    };
    window.addEventListener('pointerdown', down, true);
    window.addEventListener('pointermove', move, true);
    window.addEventListener('wheel', wheel, { capture: true, passive: true });
    return () => {
      window.removeEventListener('pointerdown', down, true);
      window.removeEventListener('pointermove', move, true);
      window.removeEventListener('wheel', wheel, true);
    };
  }, [wanted]);
}

/** Calls `zoomed` once someone zooms the flat picture: a pinch, a wheel turn with ⌘ or Ctrl, or a key or button for it. */
function useZooming(wanted: boolean, camera: CameraRequest | undefined, zoomed: () => void) {
  const latest = useRef(zoomed);
  latest.current = zoomed;
  /** What was asked of the camera before this was wanted says nothing. */
  const before = useRef(camera?.serial);
  useEffect(() => {
    if (camera?.serial === before.current) return;
    before.current = camera?.serial;
    if (wanted && (camera?.to === 'closer' || camera?.to === 'further')) latest.current();
  }, [camera?.serial]);
  useEffect(() => {
    if (!wanted) return;
    const onRack = (event: Event) => event.target instanceof Element && !!event.target.closest('.rack-surface');
    const wheel = (event: WheelEvent) => {
      if ((event.ctrlKey || event.metaKey) && onRack(event)) latest.current();
    };
    // Two fingers: Safari says so itself, elsewhere it is a second finger coming down.
    const gesture = (event: Event) => {
      if (onRack(event)) latest.current();
    };
    const finger = (event: PointerEvent) => {
      if (event.pointerType === 'touch' && !event.isPrimary && onRack(event)) latest.current();
    };
    window.addEventListener('wheel', wheel, { capture: true, passive: true });
    window.addEventListener('gesturestart', gesture, true);
    window.addEventListener('pointerdown', finger, true);
    return () => {
      window.removeEventListener('wheel', wheel, true);
      window.removeEventListener('gesturestart', gesture, true);
      window.removeEventListener('pointerdown', finger, true);
    };
  }, [wanted]);
}

/** Follows what a newcomer does, and says what to teach next. It is kept in the browser and ends for good. */
export function useFirstSteps(
  { hand, sheet, selection, focusedId, rack, view }: Workbench,
  soundOn: boolean,
  camera: CameraRequest | undefined,
): { lesson: Lesson | null; did(deed: Deed): void } {
  const [progress, setProgress] = usePreference<Progress>('firstSteps', START);
  // Several deeds can come in before the next render.
  const latest = useRef(progress);
  latest.current = progress;
  const did = (deed: Deed) => {
    const next = after(latest.current, deed);
    if (next !== latest.current) setProgress((latest.current = next));
  };
  const flat = view === '2D';
  const project = rack?.project;
  // All there is to teach is about a rack.
  const lesson = project ? lessonNow(progress, soundOn, !project.instances.length, flat) : null;
  const adds = sheet === 'modules' || (hand.kind === 'modules' && hand.modules.added.length > 0);
  const looks = !!focusedId || selection.kind === 'modules';

  useEffect(() => {
    if (hand.kind === 'cable') did('took-cable');
  }, [hand.kind]);
  useEffect(() => {
    if (adds) did('added');
  }, [adds]);
  useEffect(() => {
    if (looks) did('looked');
  }, [looks]);
  // Plugging in leaves the new cable selected; anything else is going on from there.
  useEffect(() => {
    if (hand.kind !== 'empty' || sheet !== null) did('went-on');
  }, [hand.kind, sheet]);
  useEffect(() => {
    if (selection.kind !== 'cables') did('went-on');
  }, [selection]);
  const before = useRef({ cables: project?.patch.connections.length ?? 0, hand: hand.kind });
  const cables = project?.patch.connections.length ?? 0;
  useEffect(() => {
    if (before.current.hand === 'cable' && cables > before.current.cables) did('plugged');
    before.current = { cables, hand: hand.kind };
  }, [cables, hand.kind]);
  useLookingAround(lesson === 'look', () => did('looked'));
  useZooming(flat && !progress.learnt.includes('zoom'), camera, () => did('zoomed'));
  return { lesson, did };
}
