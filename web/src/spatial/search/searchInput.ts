import * as THREE from 'three';
import type { SceneProps } from '../../views/scene.ts';
import type { SearchView } from './searchView.ts';

/** A press that moves less than this is a click. */
const CLICK_PX = 6;
/** A second click this soon, at the same place, takes what the first one chose. */
const TWICE_MS = 400;
/** This much turning of the wheel goes on to the next module. */
const WHEEL_STEP = 60;

/**
 * Lets the pointer use the row a search shows: a click brings a module to the middle, a second one takes it, and the row
 * can be dragged or turned with the wheel. While a search is open, all of the pointer is its own. It has to be set up
 * before whatever else listens to the canvas.
 */
export function createSearchInput({
  canvas,
  camera,
  search,
  found,
  wake,
}: {
  canvas: HTMLCanvasElement;
  camera: THREE.Camera;
  search: SearchView;
  found(): SceneProps['found'];
  wake(): void;
}): { dispose(): void } {
  const raycaster = new THREE.Raycaster(),
    cursor = new THREE.Vector2();
  let press: { id: number; x: number; y: number; last: number; time: number; speed: number; dragging: boolean } | null =
    null;
  let clicked: { index: number; x: number; y: number; time: number } | null = null,
    turned = 0;

  const under = ({ clientX, clientY }: MouseEvent) => {
    const { left, top, width, height } = canvas.getBoundingClientRect();
    cursor.set(((clientX - left) / width) * 2 - 1, (-(clientY - top) / height) * 2 + 1);
    raycaster.setFromCamera(cursor, camera);
    return search.pick(raycaster.ray);
  };
  const click = (event: PointerEvent) => {
    const open = found()!;
    if (
      clicked &&
      event.timeStamp - clicked.time < TWICE_MS &&
      Math.hypot(event.clientX - clicked.x, event.clientY - clicked.y) < CLICK_PX
    ) {
      const { index } = clicked;
      clicked = null;
      open.take(index);
      return;
    }
    const index = under(event);
    clicked = index === null ? null : { index, x: event.clientX, y: event.clientY, time: event.timeStamp };
    if (index === null) open.close();
    else open.choose(index);
  };

  const listeners: { [Type in keyof HTMLElementEventMap]?: (event: HTMLElementEventMap[Type]) => void } = {
    pointerdown(event) {
      if (event.button !== 0 || press) return;
      canvas.setPointerCapture(event.pointerId);
      press = {
        id: event.pointerId,
        x: event.clientX,
        y: event.clientY,
        last: event.clientX,
        time: event.timeStamp,
        speed: 0,
        dragging: false,
      };
    },
    pointermove(event) {
      if (!press) {
        canvas.style.cursor = under(event) === null ? '' : 'pointer';
        return;
      }
      if (press.id !== event.pointerId) return;
      press.dragging ||= Math.abs(event.clientX - press.x) > CLICK_PX;
      if (!press.dragging) return;
      const part = (press.last - event.clientX) / canvas.clientWidth,
        seconds = Math.max(1, event.timeStamp - press.time) / 1000;
      press.speed += (part / seconds - press.speed) * 0.5;
      press.last = event.clientX;
      press.time = event.timeStamp;
      canvas.style.cursor = 'grabbing';
      search.drag(part);
      wake();
    },
    pointerup(event) {
      if (press?.id !== event.pointerId) return;
      const { dragging, speed, time } = press;
      press = null;
      canvas.style.cursor = '';
      if (!dragging) {
        click(event);
        return;
      }
      clicked = null;
      // A row held still before letting go was put there, not thrown.
      const index = search.release(event.timeStamp - time < 80 ? speed : 0);
      if (index !== null) found()!.choose(index);
      wake();
    },
    pointercancel(event) {
      if (press?.id !== event.pointerId) return;
      press = null;
      search.release(0);
      wake();
    },
    wheel(event) {
      event.preventDefault();
      const open = found()!,
        along = Math.abs(event.deltaX) > Math.abs(event.deltaY) ? event.deltaX : event.deltaY;
      turned += along * (event.deltaMode === 1 ? 20 : 1);
      const steps = Math.trunc(turned / WHEEL_STEP);
      if (!steps || !open.instances.length) return;
      turned -= steps * WHEEL_STEP;
      open.choose(Math.max(0, Math.min(open.instances.length - 1, open.chosen + steps)));
    },
    // The keys stay with the search field.
    mousedown(event) {
      event.preventDefault();
    },
    contextmenu(event) {
      event.preventDefault();
    },
    pointerleave() {},
    lostpointercapture() {},
  };
  const wrapped = Object.entries(listeners).map(([type, listener]) => {
    const own = (event: Event) => {
      if (!found()) {
        press = null;
        return;
      }
      event.stopImmediatePropagation();
      (listener as (event: Event) => void)(event);
    };
    canvas.addEventListener(type, own, { passive: type !== 'wheel' && type !== 'contextmenu' && type !== 'mousedown' });
    return [type, own] as const;
  });
  return {
    dispose() {
      for (const [type, own] of wrapped) canvas.removeEventListener(type, own);
    },
  };
}
