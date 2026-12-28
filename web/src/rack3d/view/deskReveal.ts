import * as THREE from 'three';
import { HP_MM } from '../../generated/contracts.ts';
import type { SceneProps } from '../../views/scene.ts';
import type { ModuleLayer } from '../moduleLayer.ts';
import type { CameraDirector } from './cameraDirector.ts';
import type { RackModel } from './rackModel.ts';

type Watched = { modules: ModuleLayer; rack(): RackModel | null; director: CameraDirector; props(): SceneProps };

/**
 * Lets the camera look after what is put on the desk, which may lie out of the picture, and come back if that is taken
 * back. To be told whenever modules are put anywhere.
 */
export function createDeskReveal({ modules, rack, director, props }: Watched): () => void {
  let known: ReadonlySet<string> | null = null,
    lying = new Set<string>(),
    shown: string[] = [];
  return () => {
    const inHand = new Set(props().rack?.modulesInHand?.ids),
      all = [...modules.all()];
    const now = new Set(
      all.flatMap(({ instance, place }) => (place.kind === 'desk' && !inHand.has(instance.id) ? [instance.id] : [])),
    );
    // Another rack or version brings other modules, which is no one putting something down.
    const came = [...now].filter(id => known?.has(id) && !lying.has(id));
    const hand = rack();
    if (came.length && hand) {
      const { topY } = hand.layout;
      director.reveal(
        came.flatMap(id => {
          const { place, definition } = modules.get(id)!;
          if (place.kind !== 'desk') return [];
          return [0, definition.hp * HP_MM].flatMap(x =>
            [0, definition.panelHeightMm].map(z =>
              new THREE.Vector3(place.x + x, topY, place.z + z).applyMatrix4(hand.object.matrixWorld),
            ),
          );
        }),
      );
      shown = came;
    } else if (shown.length && shown.every(id => !now.has(id) && !inHand.has(id))) {
      director.unreveal();
      shown = [];
    }
    known = new Set([...all.map(({ instance }) => instance.id), ...inHand]);
    lying = new Set([...now, ...[...inHand].filter(id => lying.has(id))]);
  };
}
