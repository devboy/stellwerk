import type { SceneProps } from '../../views/scene.ts';
import type { CableLayer } from '../cableLayer.ts';
import type { CameraRig } from '../cameraRig.ts';
import type { CableStand } from '../cableStand.ts';
import type { CarriedModules } from '../carriedModules.ts';
import type { Picker } from '../picker.ts';
import type { PointerWorld } from '../pointerInput.ts';
import type { CameraDirector } from './cameraDirector.ts';
import type { DeskPointer } from './deskPointer.ts';
import type { Look } from './look.ts';
import type { Patching } from './patching.ts';
import type { RackModel } from './rackModel.ts';
import { modulesIn, viewportOf } from './screenSpace.ts';
import type { SpecialViews } from './specialViews.ts';

export type PointerParts = {
  host: HTMLElement;
  canvas: HTMLCanvasElement;
  rig: CameraRig;
  picker: Picker;
  cables: CableLayer;
  stand: CableStand;
  carried: CarriedModules;
  model: RackModel;
  patching: Patching;
  look: Look;
  views: SpecialViews;
  director: CameraDirector;
  desk: DeskPointer;
  props(): SceneProps;
  /** Whether the pointer may act on the rack now. */
  active(): boolean;
  /** The hand holds something else or stands elsewhere now. */
  handChanged(): void;
  schedule(): void;
};

/** What the pointer works on: what it can meet, and what happens with what it does there. */
export function createPointerWorld({
  host,
  canvas,
  rig,
  picker,
  cables,
  stand,
  carried,
  model,
  patching,
  look,
  views,
  director,
  desk,
  props,
  active,
  handChanged,
  schedule,
}: PointerParts): PointerWorld {
  return {
    active,
    canvas,
    rig,
    picker,
    props,
    unseen: views.inDark,
    schedule,
    onCameraGesture: () => director.userTakes(),
    desk,
    onCarry(ray) {
      if (carried.aim(ray)) handChanged();
    },
    gripOn: (ray, instanceId) => carried.gripOn(ray, instanceId),
    // In focus it stands in the dark, where a click means stepping back.
    holder: (ray, limit) => (views.closeUp() ? null : stand.pick(ray, limit)),
    modulesIn: box => modulesIn(model.panels.values(), box, rig.camera, viewportOf(host)),
    onHover: look.point,
    *cables() {
      const own = views.closeUp()?.cables;
      for (const cable of cables.pickable()) if (!own || own.has(cable.id)) yield cable;
    },
    plugUnder: ray => cables.plugUnder(ray),
    topPlug: patching.plugOnTop,
    onHand: patching.aimHand,
    hitsCase: ray => model.hitsCase(ray),
    onDoubleClickBeside(ray) {
      if (model.hitsCase(ray)) props().onOpenCase();
    },
    onPlugIn(jack) {
      patching.plugIn(jack);
      schedule();
    },
  };
}
