import type * as THREE from 'three';
import type { CableLayer } from '../cableLayer.ts';
import type { CameraRig } from '../cameraRig.ts';
import type { CableStand } from '../cableStand.ts';
import { lendScene, type Costume, type LentScene, type LentSignals } from '../lentScene.ts';
import type { Room } from '../room.ts';
import type { Look } from './look.ts';
import { endpointOf } from '../../model/desk/wiring.ts';
import type { DeskThings } from './deskThings.ts';
import { lentTable } from './lentTable.ts';
import type { Pipeline } from './pipeline.ts';
import type { AtHand } from './rackAtHand.ts';
import type { SceneRack } from '../../views/scene.ts';
import type { SpecialViews } from './specialViews.ts';
import type { Surroundings } from './surroundings.ts';
import type { Scene3DProps } from './updates.ts';

const LOADING_UPLOAD_MS = 10;
const LOOK_AGAIN_MS = 50;

const NOTHING_IN_THE_RACK = {
  selectedInstanceId: null,
  selectedIds: new Set<string>(),
  part: null,
  modulesInHand: null,
  drop: null,
  fitting: [],
  focusedId: null,
} satisfies Partial<SceneRack>;
const NOTHING_GOING_ON = {
  selectedCableId: null,
  selectedCableIds: new Set<string>(),
  menuCableId: null,
  highlightedCables: null,
  cableInHand: null,
  lit: null,
} satisfies Partial<Scene3DProps>;

/**
 * A cable whose other end is on another thing of the desk comes to the scene as a loose one; it is drawn from there. The
 * same props give the same answer, as much that is worked out from them is kept until they are others.
 */
function deskCableDrawn<Props extends Scene3DProps>() {
  const known = new WeakMap<Props, Props>();
  return (props: Props): Props => {
    const { desk, cableInHand } = props,
      plugged = desk?.cableInHand?.plugged;
    if (!plugged || cableInHand?.kind !== 'loose') return props;
    let drawn = known.get(props);
    if (!drawn) {
      const from = endpointOf(plugged, desk.atHand);
      known.set(props, (drawn = { ...props, cableInHand: { ...cableInHand, kind: 'new', from } }));
    }
    return drawn;
  };
}

/** How the rack is shown: as the user has it, or as whoever borrowed it wants it, with nothing selected or in hand. */
export function createCostume<Props extends Scene3DProps>(own: () => Props) {
  let costume: Costume | null = null;
  const drawn = deskCableDrawn<Props>();
  const dressed = (props: Props, worn: Costume): Props => ({
    ...props,
    ...NOTHING_GOING_ON,
    ...worn,
    rack: props.rack && { ...props.rack, ...NOTHING_IN_THE_RACK },
  });
  return {
    props: (): Props => (costume ? dressed(own(), costume) : drawn(own())),
    worn: () => costume !== null,
    wear(next: Costume | null) {
      costume = next;
    },
  };
}

export type LendingParts = {
  costume: ReturnType<typeof createCostume>;
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  instruments: THREE.Object3D;
  rig: CameraRig;
  room: Room;
  cables: CableLayer;
  stand: CableStand;
  model: AtHand;
  things: DeskThings;
  surroundings: Surroundings;
  look: Look;
  views: SpecialViews;
  pipeline: Pipeline;
  sharpen(cameras: readonly THREE.PerspectiveCamera[], heightPx: number): void;
  /** Whether the first picture is there, and whether the rack is gone meanwhile. */
  complete(): boolean;
  disposed(): boolean;
  /** Whether the rack is what is looked at. Where it is not, no frame moves anything on. */
  inView(): boolean;
  /** Brings what a view has changed into the picture at once, as frames would. */
  settle(): void;
  /** Brings the rack in line with the props if it isn't. Returns whether it had to. */
  sync(): void;
  syncDue(): boolean;
  /** The rack is to be shown another way; `back` once it is the user's own again. */
  dressed(back: boolean): void;
};

/** Hands the scene to someone who takes pictures of it. */
export function createLending(parts: LendingParts) {
  const {
      costume,
      renderer,
      scene,
      instruments,
      rig,
      room,
      cables,
      stand,
      model,
      things,
      surroundings,
      look,
      views,
      pipeline,
    } = parts,
    { attention } = look;

  /** Goes on loading while the scene is lent, when no frame does. Returns whether there is more to come. */
  const loadMore = (): boolean => {
    const more = pipeline.uploads.flush(LOADING_UPLOAD_MS);
    parts.sync();
    // With no frame to glide in, whatever the case has sent to another place is there at once.
    stand.step(0, false);
    room.step(0, false);
    cables.hang(LOADING_UPLOAD_MS);
    const { unread, undrawn, closeUps } = pipeline.faceplates.pending();
    const waiting = more || parts.syncDue() || unread + undrawn + closeUps + room.pending() + cables.waiting() > 0;
    if (!waiting) {
      cables.animate(performance.now(), { sways: false, arrives: false });
      attention.step(0, false);
      room.updateReflections(instruments);
    }
    return waiting;
  };
  /** The way into the signal world for a film, which sets the pace itself. */
  const signals = (): LentSignals | null => {
    cables.emphasise({ lit: null, shown: null });
    const world = views.lendSignals();
    if (!world) return null;
    const show = (progress: number, seconds: number) => {
      const { light, key } = world.show(progress, seconds);
      attention.show(light);
      attention.step(0, false);
      room.lighting().lead(key);
    };
    return {
      ...world,
      show,
      end() {
        show(0, 0);
        look.show();
        attention.step(0, false);
      },
    };
  };
  return async function lend(own: () => Scene3DProps, until: AbortSignal): Promise<LentScene | null> {
    // Whatever is away from its place in the rack goes home first.
    // One that is not looked at is put up at once instead: folded out into the flat view it would wait there for ever.
    while ((!parts.complete() || (parts.inView() && views.takesOver())) && !parts.disposed() && !until.aborted)
      await new Promise(resolve => setTimeout(resolve, LOOK_AGAIN_MS));
    if (parts.disposed() || until.aborted || costume.worn()) return null;
    if (!parts.inView()) {
      views.stand();
      parts.settle();
    }
    const { presentation, studioEnvironment } = own();
    look.arrival.end();
    const wear = (next: Costume | null) => {
      costume.wear(next);
      look.forgetPointer();
      parts.dressed(!next);
    };
    wear({ presentation, studioEnvironment });
    return lendScene({
      renderer,
      scene,
      cables,
      wear,
      load: loadMore,
      sharpen: parts.sharpen,
      pose: rig.pose,
      layout: () => surroundings.layout,
      panels: () => model.panels,
      table: () => lentTable(own().desk, things.standing()),
      lighting: room.lighting,
      collectShadowCasters: room.collectShadowCasters,
      follow: attention.follow,
      signals,
    });
  };
}
