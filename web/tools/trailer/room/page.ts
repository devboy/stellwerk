// A page whose words stand on planes of the room: flat type, placed in every frame by the camera of the filmed
// picture. White on clear; the light of the room is given to it when it is painted into the picture.
import { el } from '../titles/page/stage.ts';
import type { Laid } from './lettering.ts';
import { planeTransform, type View } from './project.ts';
import './page.css';

export type RoomSheet = {
  width: number;
  height: number;
  frames: number;
  lettering: readonly Laid[];
  /** The camera of every frame. */
  views: readonly View[];
};

const FACE = '"Stellwerk Sans"';

type Drawn = { draw(frame: number, view: View): void };

/** How many pixels of the element stand for a millimetre: more than the picture ever shows, so that it stays crisp. */
const densityFor = (size: number) => 600 / size;

function line(root: Element, laid: Laid): Drawn {
  const { text, at, along, down, size, stretch = 115, from = 0, until = Infinity } = laid;
  const density = densityFor(size),
    type = size * density,
    element = el('div', 'room-line', text);
  Object.assign(element.style, { fontSize: `${type}px`, fontWeight: '850', fontStretch: `${stretch}%` });
  root.append(element);
  let box: { width: number; baseline: number } | undefined;
  return {
    draw(frame, view) {
      element.hidden = frame < from || frame >= until;
      if (element.hidden) return;
      // The element's corner lies so that the middle of the baseline is the point the lettering names.
      box ??= { width: element.offsetWidth, baseline: element.offsetHeight * 0.8 };
      const u = -box.width / 2 / density,
        v = -box.baseline / density,
        corner = [0, 1, 2].map(axis => at[axis]! + u * along[axis]! + v * down[axis]!) as [number, number, number],
        matrix = planeTransform(view, { origin: corner, along, down }, density);
      element.hidden = !matrix;
      if (matrix) element.style.transform = `matrix3d(${matrix.join(',')})`;
    },
  };
}

const root = document.getElementById('titles')!;
let parts: Drawn[] = [];
let views: readonly View[] = [];

window.titles = {
  async mount(given) {
    const sheet = given as RoomSheet;
    const faces = await document.fonts.load(`850 100px ${FACE}`);
    if (!faces.length) throw new Error('the app’s font did not load');
    root.replaceChildren();
    views = sheet.views;
    parts = sheet.lettering.map(lettering => line(root, lettering));
  },
  draw(frame) {
    for (const part of parts) part.draw(frame, views[frame]!);
    return root.innerHTML;
  },
};
