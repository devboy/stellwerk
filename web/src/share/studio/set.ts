import * as THREE from 'three';
import type { Project } from '../../generated/contracts.ts';
import type { LentScene, LentSignals } from '../../rack3d/lentScene.ts';
import { withoutAddedPictures } from '../../model/moduleLook.ts';
import { createLamps, type Mood } from './moods.ts';
import { OWN_PICTURES } from '../../rack3d/scenery/wallPictures.ts';

/** How the rack is shown to the camera. */
export type Arrangement = {
  mood: Mood;
  /** Whether modules wear the pictures their user added, or all show their drawn faces. */
  addedPictures: boolean;
  /** The cables that stand out while the others step back; null for all alike. */
  highlighted: ReadonlySet<string> | null;
  /** Leaves the user's own pictures off the walls, for what they publish. */
  bareWalls?: boolean;
};

/**
 * One film or picture on the stage. It may move and hide whatever the scene lends, and adds its own things to `props`.
 * All of that is gone once it leaves, however it ends.
 */
export type Visit = {
  scene: LentScene;
  /** The rack's; null on a desk without one. */
  project: Project | null;
  props: THREE.Group;
  readonly over: boolean;
  leave(): void;
};

/** The place pictures are taken at: the borrowed rack, its light, and which cables matter. */
export type PhotoSet = {
  scene: LentScene;
  project: Project | null;
  arrange(arrangement: Arrangement): Promise<void>;
  /** Clears the stage for someone new; whoever was on it has to leave. */
  enter(): Visit;
  giveBack(): void;
};

/** Belongs to the interface, not to the rack: nobody photographs their cable holder. */
const BEHIND_THE_SCENES = ['cable-stand', 'jack-lights', 'desk-overlay'];

export function createPhotoSet(scene: LentScene, project: Project | null): PhotoSet {
  const lamps = createLamps(scene),
    hidden = BEHIND_THE_SCENES.flatMap(name => scene.scene.getObjectByName(name) ?? []),
    wereVisible = hidden.map(({ visible }) => visible);
  const drawnOnly = project && { ...project, definitions: project.definitions.map(withoutAddedPictures) };
  let current: Arrangement | undefined,
    visit: Visit | null = null;
  const styleCables = ({ mood, highlighted }: Arrangement) => {
    for (const [id, cable] of scene.cables()) {
      const matters = !highlighted || highlighted.has(id);
      cable.emphasis(matters ? 1 : 0);
      cable.glow(matters ? mood.cables : 0);
    }
  };
  const showOwnPictures = (shown: boolean) => {
    const own = scene.scene.getObjectByName(OWN_PICTURES);
    if (own) own.visible = shown;
  };
  const dress = () => {
    if (!current) return;
    lamps.set(current.mood);
    styleCables(current);
    for (const object of hidden) object.visible = false;
    showOwnPictures(!current.bareWalls);
    scene.castShadows();
  };
  const enter = (): Visit => {
    visit?.leave();
    const props = new THREE.Group();
    props.name = 'props';
    scene.scene.add(props);
    let signals: LentSignals | null = null,
      over = false;
    const own: Visit = (visit = {
      scene: { ...scene, signals: () => (signals = scene.signals()) },
      project,
      props,
      get over() {
        return over;
      },
      leave() {
        if (over) return;
        over = true;
        if (visit === own) visit = null;
        signals?.end();
        scene.scene.remove(props);
        dispose(props);
        for (const cable of scene.cables().values()) cable.rest();
        dress();
      },
    });
    return own;
  };
  return {
    scene,
    project,
    enter,
    async arrange(next) {
      const before = current;
      current = next;
      if (before?.addedPictures !== next.addedPictures || before.mood.room !== next.mood.room) {
        lamps.restore();
        await scene.dress({
          presentation: { faceplateOpacity: 1, cables: 'all' },
          ...(project && { project: next.addedPictures ? project : drawnOnly! }),
          studioEnvironment: next.mood.room,
        });
        // Another arrangement may have been asked for meanwhile, and it does the rest.
        if (current !== next) return;
      }
      dress();
    },
    giveBack() {
      visit?.leave();
      current = undefined;
      lamps.restore();
      hidden.forEach((object, index) => {
        object.visible = wereVisible[index]!;
      });
      showOwnPictures(true);
      scene.giveBack();
    },
  };
}

/** Frees what a visit has brought along. */
function dispose(props: THREE.Object3D): void {
  props.traverse(object => {
    if (!(object instanceof THREE.Mesh)) return;
    object.geometry.dispose();
    for (const material of [object.material].flat() as (THREE.Material & { map?: THREE.Texture | null })[]) {
      material.map?.dispose();
      material.dispose();
    }
  });
}
