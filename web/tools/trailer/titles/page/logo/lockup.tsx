import { renderToStaticMarkup } from 'react-dom/server';
import { Mark, Wordmark } from '../../../../../src/design/logo.tsx';
import { el, type Stage } from '../stage.ts';
import { clamp } from '../tokens.ts';

/** The app's mark with its name beside it. */
export function brand() {
  const both = el('span', 'end__lockup');
  both.innerHTML = renderToStaticMarkup(
    <>
      <Mark />
      <Wordmark />
    </>,
  );
  return both;
}

/** The mark and name on their dark ground, laid out as the opening has it, and its parts. */
export function lockup() {
  const both = brand(),
    element = el('div', 'layer end intro', both),
    mark = both.querySelector<SVGSVGElement>('.k-mark')!;
  return {
    element,
    mark,
    name: both.querySelector<SVGElement>('.k-wordmark')!,
    // The mark is one cable, then the two parts of its plug, then the lamp.
    cable: mark.querySelector('path')!,
    plug: [...mark.querySelectorAll<SVGElement>('rect, path:not(:first-of-type)')],
    lamp: mark.querySelector<SVGCircleElement>('circle')!,
  };
}

/** On or off, with no way in between. */
export const light = (lamp: SVGElement, lit: boolean) => {
  lamp.style.fill = lit ? 'var(--lamp)' : 'var(--dusk-3)';
};

/** The name comes out of a mask from its first letter, `since` frames after it starts to. */
export const setName = (name: SVGElement, since: number, { motion }: Stage) => {
  const shown = motion.ease(clamp(since / motion.move));
  name.style.clipPath = `inset(0 ${(1 - shown) * 100}% 0 0)`;
};
