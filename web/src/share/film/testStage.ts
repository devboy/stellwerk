import * as THREE from 'three';
import type { LentScene, LentSignals } from '../../rack3d/lentScene.ts';
import { createCableLayer } from '../../rack3d/cableLayer.ts';
import { endpointKey, seatCables } from '../../rack3d/cableSeats.ts';
import { rackBounds } from '../../rack3d/views.ts';
import type { PickPanel } from '../../rack3d/picker.ts';
import { cable, patched } from '../../model/testProject.ts';
import { moodOf } from '../studio/moods.ts';
import { createPhotoSet } from '../studio/set.ts';

/** A set for tests: real cables and a real stage on stand-in modules, without anything that needs a screen. */

const WIDTH = 40.64,
  HEIGHT = 128.5;

/** Names are drawn on a canvas, of which a test needs the size only. */
function standInCanvas(): void {
  const context = { measureText: (text: string) => ({ width: text.length * 60 }), fillText() {} };
  (globalThis as { document?: unknown }).document ??= {
    createElement: () => ({ width: 0, height: 0, getContext: () => context }),
  };
}

export async function testSet() {
  standInCanvas();
  const project = patched(
    cable('k1', 'a.out1', 'b.in1'),
    cable('k2', 'b.out1', 'c.in1'),
    cable('k3', 'c.out1', 'd.in1'),
    cable('k4', 'a.out2', 'd.in2'),
  );
  project.case.banks = [{ id: 'k', label: 'Upright', tiltDeg: 0, xMm: 0, yMm: 200, zMm: 0, wallDepthMm: 60 }];
  const bounds = rackBounds(project);
  const scene = new THREE.Scene(),
    layer = createCableLayer();
  scene.add(layer.object);
  const panels = new Map<string, PickPanel>(
    project.case.placements.map(({ instanceId, xHp }) => {
      const object = new THREE.Group();
      object.name = instanceId;
      object.position.set(bounds.min.x + 20 + xHp * 5.08, bounds.max.y - 10, bounds.max.z);
      scene.add(object);
      return [
        instanceId,
        {
          instanceId,
          object,
          width: WIDTH,
          height: HEIGHT,
          sites: [],
          outlines: { ports: new Map(), controls: new Map() },
          movable: false,
        },
      ];
    }),
  );
  scene.updateMatrixWorld();
  const jacks = new Map(
    project.patch.connections
      .flatMap(({ from, to }) => [from, to])
      .map(end => {
        const local = new THREE.Vector3(
          end.portId.endsWith('1') ? 12 : 28,
          end.portId.startsWith('out') ? -105 : -80,
          4,
        );
        return [
          endpointKey(end),
          { position: panels.get(end.instanceId)!.object.localToWorld(local), normal: new THREE.Vector3(0, 0, 1) },
        ];
      }),
  );
  layer.sync({
    connections: project.patch.connections,
    seats: seatCables(project.patch.connections, jacks),
    obstacles: [],
    floors: [],
    inHand: null,
    frame: () => null,
    stretched: new Set(),
    desk: 'desk',
    identity: id => id,
    handed: null,
    loose: { ids: new Set(), obstacles: [], swings: false },
  });
  layer.hang(Infinity);
  layer.animate(0, { sways: false, arrives: false });

  const home = new Map([...panels].map(([id, { object }]) => [id, object.position.clone()]));
  const away = new Map(
    [...panels.keys()].map((id, index) => [
      id,
      new THREE.Vector3((index - 2) * 190, 560 + (index % 2) * 60, 560 + index * 40),
    ]),
  );
  const corners = (id: string) =>
    [-0.5, 0.5].flatMap(x =>
      [-0.5, 0.5].map(y =>
        away
          .get(id)!
          .clone()
          .add(new THREE.Vector3((x + 0.5) * WIDTH, (y - 0.5) * HEIGHT, 0)),
      ),
    );
  const signals: LentSignals = {
    show(progress, seconds) {
      for (const [id, { object }] of panels) object.position.copy(home.get(id)!).lerp(away.get(id)!, progress);
      scene.updateMatrixWorld();
      for (const puppet of layer.puppets().values()) {
        if (progress <= 0) puppet.rest();
        else
          puppet.pose(
            puppet.line.map(point => point.clone().addScaledVector(puppet.plugs.from.normal, 300 * progress + seconds)),
            [puppet.plugs.from, puppet.plugs.to],
          );
      }
    },
    corners: ids => (ids ?? [...panels.keys()]).flatMap(corners),
    path: () => [...away.values()],
    moduleIds: () => [...panels.keys()],
    nameplate: (id, into) => panels.get(id)!.object.localToWorld(into.set(WIDTH / 2, -HEIGHT - 9, 0)),
    end() {
      signals.show(0, 0);
    },
  };
  const lent: LentScene = {
    renderer: null as unknown as THREE.WebGLRenderer,
    scene,
    pose: {
      position: new THREE.Vector3(0, 300, 900),
      target: new THREE.Vector3(0, 200, 0),
    } as unknown as LentScene['pose'],
    layout: {} as LentScene['layout'],
    table: () => null,
    panels: () => panels,
    cables: layer.puppets,
    signals: () => signals,
    dress: async () => {},
    sharpen: async () => {},
    follow() {},
    castShadows() {},
    castShadowsBit: () => false,
    giveBack() {},
  };
  const set = createPhotoSet(lent, project);
  await set.arrange({ mood: moodOf('studio'), addedPictures: false, highlighted: null });
  return { set, scene, panels };
}

const round = (value: number) => Math.round(value * 1e4) / 1e4;

/** Everything a picture of the scene depends on. */
export function looks(scene: THREE.Scene): string {
  const found: unknown[] = [];
  const visit = (object: THREE.Object3D, depth: number) => {
    // A copy of the cables listed here, which keeps whatever it last drew.
    if (object.name === 'cable-batch') return;
    const entry: unknown[] = [
      depth,
      object.type,
      object.name,
      object.visible,
      ...object.position.toArray().map(round),
      ...object.quaternion.toArray().map(round),
    ];
    if (object instanceof THREE.Mesh && (object.geometry as THREE.BufferGeometry).getAttribute('position')) {
      const positions = (object.geometry as THREE.BufferGeometry).getAttribute('position');
      let sum = 0;
      for (let index = 0; index < positions.array.length; index += 1)
        sum += positions.array[index]! * ((index % 97) + 1);
      entry.push(round(sum), object.castShadow);
      for (const material of [object.material].flat() as (THREE.Material & {
        color?: THREE.Color;
        emissive?: THREE.Color;
      })[])
        entry.push(material.color?.getHexString(), material.emissive?.getHexString(), round(material.opacity));
    }
    found.push(entry);
    for (const child of object.children) visit(child, depth + 1);
  };
  visit(scene, 0);
  return found.map(entry => JSON.stringify(entry)).join('\n');
}
