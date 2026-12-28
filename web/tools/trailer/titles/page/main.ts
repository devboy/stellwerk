import type { TitleSheet } from '../sheet.ts';
import { cursorLayer } from './cursor.ts';
import { endCardLayer } from './endCard.tsx';
import { logoLayer } from './logo/cable.ts';
import { stageOf, type Layer } from './stage.ts';
import { readMotion } from './tokens.ts';
import './titles.css';

const root = document.getElementById('titles')!;
let layers: Layer[] = [];

window.titles = {
  async mount(given) {
    const sheet = given as TitleSheet;
    const faces = await document.fonts.load('600 100px "Stellwerk Sans"');
    if (!faces.length) throw new Error('the app’s font did not load');
    const stage = stageOf(sheet.width, sheet.height, readMotion());
    // Later ones lie above: the pointer over everything.
    layers = [
      ...(sheet.end ? [endCardLayer(sheet.end, stage)] : []),
      ...(sheet.logo ? [logoLayer(sheet.frames, stage)] : []),
      ...(sheet.cursor ? [cursorLayer(sheet.cursor, stage)] : []),
    ];
    root.replaceChildren(...layers.map(layer => layer.element));
  },
  draw(frame) {
    for (const layer of layers) layer.draw(frame);
    return root.innerHTML;
  },
};
