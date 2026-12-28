import type { EndCard } from '../sheet.ts';
import { brand } from './logo/lockup.tsx';
import { el, type Layer, type Stage } from './stage.ts';
import { clamp } from './tokens.ts';

/** How far a thing comes up as it arrives. */
const SINKS = 14;

/** A line that rises out of its mask, set smaller if it would be wider than `widest`. */
function risingLine(className: string, text: string, widest: number) {
  const inner = el('span', 'rise__inner', text),
    element = el('span', `rise ${className}`, inner);
  let measured = false;
  return {
    element,
    draw(arrived: number) {
      // Measured with the first frame, when it is on the stage.
      if (!measured) {
        const range = document.createRange();
        range.selectNodeContents(inner);
        const room = range.getBoundingClientRect().width;
        if (room > widest)
          element.style.fontSize = `${(parseFloat(getComputedStyle(element).fontSize) * widest) / room}px`;
        measured = true;
      }
      inner.style.transform = `translateY(${(1 - arrived) * 110}%)`;
    },
  };
}

/** The last picture: mark and name whole from its first frame, so that it lands with the cut, and the address after. */
export function endCardLayer({ address, line }: EndCard, stage: Stage): Layer {
  const lockup = brand(),
    widest = stage.width - 2 * stage.side,
    lines = [...(line ? [risingLine('end__line', line, widest)] : []), risingLine('end__address', address, widest)],
    element = el('div', 'layer end', lockup, ...lines.map(({ element }) => element));
  const { atOnce, move, ease } = stage.motion;
  return {
    element,
    draw(frame) {
      lockup.style.transform = `translateY(${(1 - ease(clamp(frame / atOnce))) * SINKS}px)`;
      // One moment after the mark.
      const arrived = ease(clamp((frame - atOnce) / move));
      for (const line of lines) line.draw(arrived);
    },
  };
}
