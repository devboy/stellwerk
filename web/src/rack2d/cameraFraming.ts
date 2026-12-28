import type { RefObject } from 'react';
import { CLOSEST, frame, keepInView, zoomAt, type Bounds, type Camera, type Insets, type Stage } from './camera';
import type { CameraStore } from './cameraStore';
import { ROW_GUTTER_PX, RULER_PX } from './annotations';
import { scaled } from '../design/scale';
import { coveredEdges } from '../views/covered';
import { PLUS_ROOM_PX } from './plusBeside';
import { union, type RackLayout } from './rackLayout';

const MARGIN_PX = 20;
/** The hint line lies over the canvas, though it only says so while it is there. */
export const HINTS_PX = 52;
/** Between the bars at the top and the ruler. */
const UNDER_BARS_PX = 6;
/** Around a single module: enough to show what stands next to it. */
const MODULE_MARGIN_PX = 48;

/** The line below which the rack is in the open: under the ruler, which stands under whatever lies over the top. */
export const openBelow = ({ covered }: Stage) => covered?.top ?? scaled(RULER_PX);

/** What a view of the whole keeps free: the row names, the ruler, the + and a margin, inside what lies over the canvas. */
function wholeRoom(canvas: Element, covered: Insets): Insets {
  // What is only looked at has no +.
  const right = canvas.closest('[data-look-only]') ? MARGIN_PX : PLUS_ROOM_PX;
  return {
    left: scaled(ROW_GUTTER_PX) + covered.left,
    right: scaled(right) + covered.right,
    top: Math.max(scaled(RULER_PX + MARGIN_PX), covered.top),
    bottom: scaled(MARGIN_PX) + covered.bottom,
  };
}

/** What the camera is held to on this canvas, as it is right now. */
export function measureStage(canvas: Element) {
  const covered = coveredStage(canvas);
  return { covered, room: wholeRoom(canvas, covered) };
}

/** What lies over the canvas, with room for the ruler below what is at the top. */
export function coveredStage(canvas: Element): Insets {
  // The flat view keeps clear of the bars as the view at home does: nothing of the desk belongs under them.
  const covered = coveredEdges(canvas, true);
  return {
    ...covered,
    top: scaled(RULER_PX) + (covered.top && covered.top + scaled(UNDER_BARS_PX)),
    bottom: Math.max(scaled(HINTS_PX), covered.bottom),
  };
}

/** A camera that was put around something: these modules, or with none the whole rack. */
export type Framed = { instanceIds: readonly string[]; camera: Camera };

/** The ways the camera is put somewhere: over the whole rack, around a part of it, or closer and further. */
export function cameraFraming(
  store: CameraStore,
  canvas: RefObject<HTMLElement | null>,
  layout: RefObject<RackLayout>,
  animated: boolean,
) {
  /** Jumps to a place, as far as the rack stays in the picture there. */
  const fly = (camera: Camera) => store.flyTo(keepInView(camera, store.limits), animated);
  const framing = {
    fly,
    /** The camera that shows these modules, or with none of them there the whole rack. */
    shot(instanceIds: readonly string[]): Framed {
      const found = instanceIds.flatMap(id => layout.current.modules.get(id) ?? []);
      return found.length
        ? { instanceIds, camera: keepInView(framing.around(found.reduce(union)), store.limits) }
        : { instanceIds: [], camera: framing.whole() };
    },
    /** The camera that shows the rack at hand, which without a desk is all there is. */
    home: () => framing.over(layout.current.home),
    /** The camera that shows the whole rack. */
    whole: (): Camera => framing.over(layout.current.content),
    over: (bounds: Bounds): Camera =>
      frame(bounds, store.stage.view, wholeRoom(canvas.current!, coveredStage(canvas.current!))),
    around(bounds: Bounds): Camera {
      const covered = coveredStage(canvas.current!),
        margin = scaled(MODULE_MARGIN_PX);
      return frame(
        bounds,
        store.stage.view,
        {
          left: margin + covered.left,
          right: margin + covered.right,
          top: margin + covered.top,
          bottom: margin + covered.bottom,
        },
        CLOSEST,
      );
    },
    /** About the middle of the view. */
    zoomBy(factor: number) {
      const at = { x: store.stage.view.width / 2, y: store.stage.view.height / 2 };
      store.flyTo(zoomAt(store.destination, at, factor, store.limits), animated);
    },
  };
  return framing;
}
export type CameraFraming = ReturnType<typeof cameraFraming>;
