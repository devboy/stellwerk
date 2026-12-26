import type { PointerEvent } from 'react';
import { deskUnder } from '../model/desk/deskSize.ts';
import { middleOf, outlinesAt, rectAround, sizeOf, type Outline } from '../model/desk/outline.ts';
import type { DeskScene } from '../views/desk';

const LINE_MM = 50;
/** The size of a name, and how wide a letter of it is for that size. */
const NAME_MM = 22,
  GLYPH = 0.62;
/** Room around the desk itself. */
const EDGE_MM = 40;

const corners = (outline: Outline) => outline.map(({ x, z }) => `${x},${z}`).join(' ');

/** While a thing is in the hand the desk is seen from above: its grid, what stands where, and whether this place will do. */
export function DeskFromAbove({ desk, inHand }: { desk: DeskScene; inHand: NonNullable<DeskScene['inHand']> }) {
  const shapes = desk.things.map(thing => ({ thing, outlines: outlinesAt(thing.footprint, thing.place) }));
  const surface = deskUnder(
    shapes.filter(({ thing }) => thing.id !== inHand.thing).flatMap(({ outlines }) => outlines),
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
  const aim = (event: PointerEvent<SVGSVGElement>) => {
    const to = event.currentTarget.getScreenCTM()!.inverse(),
      at = new DOMPoint(event.clientX, event.clientY).matrixTransform(to);
    desk.onAimThing({ x: at.x, z: at.y });
  };
  return (
    <svg
      className="rack2d-above"
      viewBox={`${view.x} ${view.y} ${view.width} ${view.height}`}
      data-testid="desk-from-above"
      role="group"
      aria-label="The desk from above"
      onPointerMove={aim}
      onPointerDown={event => {
        if (event.button !== 0) return;
        aim(event);
        desk.onPutThing();
      }}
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
              {/* A small box gets a small name, so that it stays inside. */}
              <text
                x={middle.x}
                y={middle.z}
                fontSize={Math.min(NAME_MM, sizeOf(rectAround(outline)).width / (thing.name.length * GLYPH))}
              >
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
