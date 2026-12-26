import type { ScreenBox, ScreenPoint } from '../../overlays/placement.ts';

/** Where a module is in the picture: its four corners, clockwise from the top left, and its jacks and controls. */
export type ModuleInPicture = {
  corners: readonly ScreenPoint[];
  ports: ReadonlyMap<string, ScreenPoint>;
  controls: ReadonlyMap<string, ScreenPoint>;
  /** The corners of the modules its cables lead to, where these stand beside it. */
  neighbours?: ReadonlyMap<string, readonly ScreenPoint[]>;
};

/** Keeps what is written around a module in its place, frame by frame. */
export type FollowsModule = { follow(module: ModuleInPicture | null, view: ScreenBox): void };
