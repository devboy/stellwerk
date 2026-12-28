import { useImperativeHandle, useRef, type Ref, useState } from 'react';
import { deskUnder } from '../model/desk/deskSize.ts';
import { middleOf, outlinesAt, rectAround, sizeOf, type Outline } from '../model/desk/outline.ts';
import { studioOnDesk, studioSet } from '../model/desk/decor.ts';
import { studioId } from '../model/desk/decor.ts';
import { type DeskScene } from '../views/desk';

const LINE_MM = 50;
/** The size of a name, and how wide a letter of it is for that size. */
const NAME_MM = 22,
  GLYPH = 0.62;
/** Room around the desk itself. */
const EDGE_MM = 40;

const corners = (outline: Outline) => outline.map(({ x, z }) => `${x},${z}`).join(' ');

/** A small box gets a small name, so that it stays inside. */
const smallName = (outline: Outline, name: string) =>
  Math.min(NAME_MM, sizeOf(rectAround(outline)).width / (name.length * GLYPH));

/** Where the thing in hand is wanted, told by where the pointer is over the window. */
export type Above = { aim(at: { clientX: number; clientY: number }): void };

type Props = { ref: Ref<Above>; desk: DeskScene; inHand: NonNullable<DeskScene['inHand']> };

/**
 * While a thing is in the hand the desk is seen from above: its grid, what stands where, and whether this place will do.
 * It takes no pointer: presses and moves are those of the view below, which carries a thing as it carries modules.
 */
export function DeskFromAbove({ ref, desk, inHand }: Props) {
  const shapes = desk.things.map(thing => ({ thing, outlines: outlinesAt(thing.footprint, thing.place) }));
  // The desk as it was when the thing was taken up: it fits itself anew once that is put down.
  const [surface] = useState(() => deskUnder(shapes.flatMap(({ outlines }) => outlines)));
  const studio = studioOnDesk(
    surface,
    shapes.flatMap(({ outlines }) => outlines.map(rectAround)),
    studioSet(desk.studio),
  );
  const view = {
    x: surface.minX - EDGE_MM,
    y: surface.minZ - EDGE_MM,
    width: surface.maxX - surface.minX + 2 * EDGE_MM,
    height: surface.maxZ - surface.minZ + 2 * EDGE_MM,
  };
  const lines = (from: number, to: number) =>
    Array.from(
      { length: Math.floor(to / LINE_MM) - Math.ceil(from / LINE_MM) + 1 },
      (_, i) => (Math.ceil(from / LINE_MM) + i) * LINE_MM,
    );
  const picture = useRef<SVGSVGElement>(null);
  useImperativeHandle(ref, () => ({
    aim({ clientX, clientY }) {
      const to = picture.current!.getScreenCTM()!.inverse(),
        at = new DOMPoint(clientX, clientY).matrixTransform(to);
      desk.onAimThing({ x: at.x, z: at.y });
    },
  }));
  return (
    <svg
      ref={picture}
      className="rack2d-above"
      viewBox={`${view.x} ${view.y} ${view.width} ${view.height}`}
      data-testid="desk-from-above"
      role="group"
      aria-label="The desk from above"
    >
      <rect
        className="rack2d-above-desk"
        x={surface.minX}
        y={surface.minZ}
        width={surface.maxX - surface.minX}
        height={surface.maxZ - surface.minZ}
        rx="8"
      />
      <path
        className="rack2d-above-grid"
        d={[
          ...lines(surface.minX, surface.maxX).map(x => `M${x} ${surface.minZ}V${surface.maxZ}`),
          ...lines(surface.minZ, surface.maxZ).map(z => `M${surface.minX} ${z}H${surface.maxX}`),
        ].join('')}
      />
      {studio.map(({ kind, name, outline }) => {
        const held = studioId(kind) === inHand.thing,
          middle = middleOf(rectAround(outline));
        return (
          <g
            key={kind}
            className="rack2d-above-thing rack2d-above-studio"
            data-held={held || undefined}
            data-fits={held ? inHand.fits : undefined}
            data-testid={`desk-above-${studioId(kind)}`}
          >
            <polygon points={corners(outline)} />
            <text x={middle.x} y={middle.z} fontSize={smallName(outline, name)}>
              {name}
            </text>
          </g>
        );
      })}
      {/* The thing in hand lies over the others, with what is said about it. */}
      {[...shapes]
        .sort((a, b) => Number(a.thing.id === inHand.thing) - Number(b.thing.id === inHand.thing))
        .map(({ thing, outlines }) => {
          const [outline] = outlines as [Outline],
            held = thing.id === inHand.thing,
            middle = middleOf(rectAround(outline));
          return (
            <g
              key={thing.id}
              className="rack2d-above-thing"
              data-held={held || undefined}
              data-fits={held ? inHand.fits : undefined}
              data-testid={`desk-above-${thing.id}`}
            >
              {outlines.map((taken, part) => (
                <polygon key={part} points={corners(taken)} />
              ))}
              <text x={middle.x} y={middle.z} fontSize={smallName(outline, thing.name)}>
                {thing.name}
              </text>
              {held && (
                <text
                  className="rack2d-above-why"
                  x={middle.x}
                  y={rectAround(outline).minZ - 12}
                  fontSize={NAME_MM}
                  role="status"
                >
                  {inHand.fits ? 'Fits here' : inHand.why}
                </text>
              )}
            </g>
          );
        })}
    </svg>
  );
}
