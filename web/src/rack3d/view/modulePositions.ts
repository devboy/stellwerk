import type * as THREE from 'three';
import type { SceneProps } from '../../views/scene.ts';
import type { CarriedModules } from '../carriedModules.ts';
import type { HandShadow } from '../hand/shadow.ts';
import type { Picker } from '../picker.ts';
import type { Patching } from './patching.ts';
import type { RackModel } from './rackModel.ts';
import type { SpecialViews } from './specialViews.ts';

export type PositionParts = {
  instruments: THREE.Object3D;
  carried: CarriedModules;
  handShadow: HandShadow;
  model: RackModel;
  patching: Patching;
  picker: Picker;
  views: SpecialViews;
  props(): SceneProps;
  /** What the pointer is over may be something else now. */
  refreshPointer(): void;
  /** Modules or cables are drawn elsewhere now. */
  changed(): void;
  /** Modules were put where they belong. */
  placed(): void;
};

/** Follows modules to where they are shown now: hardware, pointer targets, cable ends and shadows. */
export function createModulePositions({
  instruments,
  carried,
  handShadow,
  model,
  patching,
  picker,
  views,
  props,
  refreshPointer,
  changed,
  placed,
}: PositionParts) {
  const { modules, external, batches } = model;
  const update = () => {
    instruments.updateMatrixWorld(true);
    batches.sync();
    picker.refreshTransforms();
  };
  const show = (atHome = !views.away()) => {
    if (atHome) external.arrange(carried.show());
    // Without movement a module is there at once, and so are its cables, which would otherwise sink into place.
    if (atHome && !props().animations) carried.finish();
    modules.hold(carried.held());
    update();
    handShadow.hold(carried.shadowOutline());
    // Beside a module in focus the rack is only scenery.
    const closeUp = views.closeUp();
    picker.setPanels(
      [...model.panels.values()].filter(({ instanceId }) => !closeUp || closeUp.modules.has(instanceId)),
    );
    patching.hang(atHome);
    const { modulesInHand, drop } = props();
    // Modules in hand stay where they are offered until the pointer really moves.
    if (!modulesInHand || drop?.aim.on === 'nowhere') refreshPointer();
    changed();
    if (atHome) placed();
  };
  return {
    update,
    show,
    /** Puts modules that are still on their way where they are going, for someone else who takes them from there. */
    arrive() {
      if (carried.finish()) show();
      else update();
    },
  };
}
