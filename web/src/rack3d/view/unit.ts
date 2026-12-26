import type * as THREE from 'three';
import type { Rect } from '../../model/desk/outline.ts';
import type { CableAnchor } from '../cableRoute.ts';
import type { HardwareBatches } from '../hardwareBatches.ts';
import type { Obstacle } from '../obstacles.ts';
import type { PickPanel } from '../picker.ts';
import type { RayBlocker } from '../rayBlockers.ts';
import type { RackLayout } from '../workspaceLayout.ts';

/**
 * Anything that stands on the desk, built: a rack or a device. All of it hangs under `object` and is placed in that
 * frame, so it can stand anywhere on the desk and face any way.
 */
export type Unit = {
  object: THREE.Group;
  /** The knobs, jacks and screws of all of it. */
  batches: HardwareBatches;
  /** Works out how large it is and what lies where, as the project has it now. Can pause wherever it yields. */
  arrange(): Generator<void, void>;
  /** Builds what is in it. With `readableOnly`, only what has its prints. Needs `arrange`, as all below does. */
  sync(readableOnly: boolean): Generator<void, void>;
  /** Takes over the panels, for pointing at them. */
  adoptPanels(): void;
  /** What can be pointed at, under its own ids. */
  readonly panels: ReadonlyMap<string, PickPanel>;
  /** Changes whenever what it takes of the desk does. */
  readonly key: string;
  /** What it takes of the desk, seen from above, in its own frame. */
  outline(): Rect;
  /** The height of its underside in its own frame, which comes to lie on the desk. */
  readonly floor: number;
  /** What it takes of the world, and where what lies beside it is, along the desk's edges. */
  footprint(): { case: THREE.Box3; beside: Pick<RackLayout, 'gear' | 'dropArea'> };
  /** Adds where its jacks are now. World matrices must be current. */
  collectAnchors(anchors: Map<string, CableAnchor>): void;
  /** What cables must not go through, in the world. */
  solids(): Obstacle[];
  /** What hides what lies behind it from a pointer, in the world. */
  blockers(): RayBlocker[];
  dispose(): void;
};

/**
 * Reads every member from whatever is current, so that those who hold it follow it: what works on the rack at hand
 * goes on working when another rack is.
 */
export const following = <Part extends object>(current: () => Part): Part =>
  new Proxy({} as Part, { get: (_, key) => Reflect.get(current(), key) });
