import type { Motion } from './tokens.ts';

/** The picture the titles are drawn on. */
export type Stage = {
  width: number;
  height: number;
  /** What stays free at either side. */
  side: number;
  motion: Motion;
};

/** Something on the stage that knows how it looks in every frame. */
export type Layer = { element: Element; draw(frame: number): void };

export const stageOf = (width: number, height: number, motion: Motion): Stage => ({ width, height, side: 96, motion });

export function el(tag: string, className: string, ...children: (Node | string)[]) {
  const element = document.createElement(tag);
  element.className = className;
  element.append(...children);
  return element;
}

export function svg(tag: string, attributes: Record<string, string | number>, ...children: Node[]) {
  const element = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [name, value] of Object.entries(attributes)) element.setAttribute(name, String(value));
  element.append(...children);
  return element;
}
