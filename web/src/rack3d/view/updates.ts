import type { DeskScene } from '../../views/desk.ts';
import type { CameraRequest, SceneProps } from '../../views/scene.ts';
import type { RackScene } from '../rackScene.ts';
import type { Sharpness } from '../sharpness.ts';
import type { Framing } from '../views.ts';

/** What the views share, and what only the 3D view shows and tells. */
export type Scene3DProps = SceneProps & {
  /** The studio around the rack. */
  studioEnvironment: boolean;
  /** The side of the case is being dragged. */
  resizingCase: boolean;
  /** The 3D scene came or went. */
  onScene3D(scene: RackScene | null): void;
  /** Whether the cable holder can be reached in the picture itself. */
  onHolderSeen(seen: boolean): void;
  /** Whether enough of the rack is in the picture to find the way back to it. */
  onRackInView(inView: boolean): void;
};

export type RackSceneProps = Scene3DProps & { active: boolean; sharpness: Sharpness };

/**
 * What a change asks of the picture: the rack built anew from the project, the row of a search, modules and cables placed
 * anew because something is held or comes forward, or only other things highlighted and lit.
 */
type Ask = 'rack' | 'search' | 'hand' | 'look';

/** Every prop but the handlers, so that a new one can't be forgotten. Null where it has its own rule below or is only read when needed. */
const ASKS: Record<Exclude<keyof RackSceneProps, `on${string}`>, Ask | null> = {
  opened: 'rack',
  project: 'rack',
  presentation: 'rack',
  studioEnvironment: 'rack',
  resizingCase: 'rack',
  found: 'search',
  selectedInstanceId: 'hand',
  selectedIds: 'hand',
  focusedId: 'hand',
  cableInHand: 'hand',
  modulesInHand: 'hand',
  drop: 'hand',
  part: 'look',
  selectedCableId: 'look',
  selectedCableIds: 'look',
  menuCableId: 'look',
  highlightedCables: 'look',
  lit: 'look',
  marks: 'look',
  fitting: 'look',
  reportCase: 'look',
  desk: null,
  deskComing: null,
  plusAt: 'look',
  plusNear: 'look',
  active: null,
  sharpness: null,
  missedJack: null,
  cameraRequest: null,
  animations: null,
  pullsPlugs: null,
  cableFact: null,
  cableMenu: null,
  focusSheet: null,
  plus: null,
  deskMenu: null,
  turnOf: null,
};
const PROPS = Object.keys(ASKS) as (keyof typeof ASKS)[];

export type Updates = Record<Ask, () => void> & {
  setActive(active: boolean): void;
  /** Something on the desk changed that the camera may have to follow. */
  deskView(before: DeskScene | null | undefined, next: DeskScene | null | undefined): void;
  resize(): void;
  /** The cable in hand was clicked where there is no jack. */
  nudge(): void;
  visit(what: Extract<Framing, { kind: 'module' | 'found' | 'thing' }> | null): void;
  request(wanted: CameraRequest): void;
};

/** The desk is made anew with every render; what of it changed decides what is asked. */
function askedByDesk(before: DeskScene | null | undefined, next: DeskScene | null | undefined): Ask {
  if (!before || !next || before.things !== next.things || before.cables !== next.cables) return 'rack';
  if (before.atHand !== next.atHand || before.inHand?.thing !== next.inHand?.thing) return 'rack';
  const [was, is] = [before.cableInHand, next.cableInHand];
  return was?.cable !== is?.cable || was?.color !== is?.color || was?.plugged?.port !== is?.plugged?.port
    ? 'hand'
    : 'look';
}

/** Compares each new set of props with the one before and asks the picture for what that calls for. */
export function createUpdates(todo: Updates): (next: RackSceneProps) => void {
  let last: RackSceneProps | null = null;
  return next => {
    const before = last,
      asked = new Set<Ask>();
    last = next;
    const differs = (key: keyof RackSceneProps) => !before || before[key] !== next[key];
    for (const key of PROPS) if (ASKS[key] && differs(key)) asked.add(ASKS[key]);
    if (differs('desk') && (next.desk || before?.desk)) asked.add(askedByDesk(before?.desk, next.desk));
    for (const ask of ['rack', 'search', 'hand', 'look'] as const) if (asked.has(ask)) todo[ask]();
    if (differs('desk')) todo.deskView(before?.desk, next.desk);
    if (differs('active')) todo.setActive(next.active);
    if (differs('sharpness')) todo.resize();
    if (next.missedJack && differs('missedJack')) todo.nudge();
    // The camera stays with what a search found, with the module in focus, or with the device looked at.
    const device = next.desk?.closeUp ?? null,
      elsewhere = device !== (before?.desk?.closeUp ?? null);
    if (!before || (before.found === null) !== (next.found === null) || differs('focusedId') || elsewhere)
      todo.visit(
        next.found
          ? { kind: 'found' }
          : next.focusedId
            ? { kind: 'module', id: next.focusedId }
            : device
              ? { kind: 'thing', id: device }
              : null,
      );
    if (next.active && next.cameraRequest && before?.cameraRequest?.serial !== next.cameraRequest.serial) {
      todo.request(next.cameraRequest);
      // A back may have to stand up, or lie down, for where the camera goes.
      if (next.desk) todo.look();
    }
  };
}
