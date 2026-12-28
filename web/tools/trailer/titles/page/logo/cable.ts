// The mark's own cable comes in from the edge of the frame, plug first, runs its route and is pushed into the place
// that waits for the plug.
import { framesOf } from '../../../beats.ts';
import { svg, type Layer, type Stage } from '../stage.ts';
import { clamp } from '../tokens.ts';
import { cornersOf, type Corner } from './geometry.ts';
import { light, lockup, setName } from './lockup.tsx';
import './logo.css';

/** How long before it is home the plug has run to the mouth of its place, and begins to be pushed. */
const AT_MOUTH = 13,
  PUSH = 7;
/** How far before its seat it stops at the mouth, and how long it is from the cable to its tip, in the mark's units. */
const MOUTH = 6,
  PLUG = 12;
/** How much of the plug is in the picture on the first frame. */
const SHOWING = 7;
/** The stretch of cable whose direction the plug takes. */
const HELD = 4;

/**
 * The opening's picture is timed as for four beats, whatever the sheet is long: on these frames of it the plug is home,
 * before the lamp so that the name has longer to stand, and the lamp lights and the name sets.
 */
const WRITTEN = framesOf(4),
  HOME = framesOf(2) - 8,
  LIT = framesOf(2);

export function logoLayer(sheet: number, stage: Stage): Layer {
  const { element, mark, name, cable, plug, lamp } = lockup(),
    corners = cornersOf(cable.getAttribute('d')!),
    lampAt = corners[0]!,
    seat = corners.at(-1)!,
    socket = svg('g', { class: 'logo-socket' }, ...plug.map(part => part.cloneNode() as Element)),
    moving = svg('g', {}, ...plug),
    unlit = lamp.cloneNode() as SVGCircleElement;
  mark.insertBefore(unlit, cable);
  mark.insertBefore(socket, cable);
  mark.insertBefore(moving, lamp);
  light(unlit, false);

  let run: { route: number; end: number } | undefined;
  /** The way the plug takes: in from beyond the frame's right edge, along the route, and on past its seat. */
  const lay = () => {
    const { left, width } = mark.getBoundingClientRect(),
      lead = ((stage.width - left) * mark.viewBox.baseVal.width) / width - lampAt[0] + PLUG - SHOWING,
      way: Corner[] = [[lampAt[0] + lead, lampAt[1]], ...corners, [seat[0] - PLUG, seat[1]]];
    cable.setAttribute('d', way.map(([x, y], index) => `${index ? 'L' : 'M'}${x} ${y}`).join(''));
    const end = cable.getTotalLength() - PLUG;
    return { route: end - lead, end };
  };
  const travelled = (frame: number, end: number) => {
    const atMouth = HOME - AT_MOUTH;
    if (frame < atMouth) return (end - MOUTH) * (1 - (1 - frame / atMouth) ** 2);
    return end - MOUTH * (1 - clamp((frame - HOME + PUSH) / PUSH) ** 2);
  };

  return {
    element,
    draw(shown) {
      const frame = (shown * WRITTEN) / sheet;
      run ??= lay();
      const at = travelled(frame, run.end),
        rear = cable.getPointAtLength(at),
        ahead = cable.getPointAtLength(at + HELD),
        // The plug is drawn pointing left.
        turn = (Math.atan2(ahead.y - rear.y, ahead.x - rear.x) * 180) / Math.PI - 180;
      cable.style.strokeDasharray = `${run.route} ${2 * (run.route + run.end)}`;
      cable.style.strokeDashoffset = String(run.route - at);
      moving.setAttribute(
        'transform',
        `translate(${rear.x} ${rear.y}) rotate(${turn}) translate(${-seat[0]} ${-seat[1]})`,
      );
      light(lamp, true);
      lamp.style.display = frame < LIT ? 'none' : '';
      setName(name, frame - HOME, stage);
    },
  };
}
