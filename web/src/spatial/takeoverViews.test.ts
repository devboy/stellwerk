import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import type { Definition, Project } from '../generated/contracts.ts';
import { createSignalDesk, type SignalDeskParts } from '../rack3d/view/signalDesk.ts';
import type { WorkspaceLayout } from '../rack3d/workspaceLayout.ts';
import { createTakeoverViews, type TakeoverHost } from './takeoverViews.ts';

const definition: Definition = {
  id: 'd',
  manufacturer: '',
  model: '',
  variant: '',
  hp: 10,
  panelHeightMm: 128,
  ports: [
    { id: 'out', label: 'out', xMm: 5, yMm: 5, direction: 'out' },
    { id: 'in', label: 'in', xMm: 5, yMm: 9, direction: 'in' },
  ],
  controls: [],
  sources: [],
};
/** Two modules with one cable between them. */
const project: Project = {
  version: 1,
  name: '',
  definitions: [definition],
  instances: ['a', 'b'].map(id => ({ id, definitionId: 'd', status: 'owned', values: {} })),
  case: { name: '', banks: [], rows: [], placements: [], sourceNotes: [], geometryConfidence: '' },
  patch: {
    connections: [{ id: 'c', from: { instanceId: 'a', portId: 'out' }, to: { instanceId: 'b', portId: 'in' } }],
    paths: [],
  },
};
const anchor = () => ({ position: new THREE.Vector3(), normal: new THREE.Vector3(0, 0, 1) });

/** The views of one rack on a desk, whose speakers have no place until the desk has been laid out. */
function onDesk() {
  let layout: WorkspaceLayout | undefined;
  const signalDesk = createSignalDesk({
    instruments: new THREE.Group(),
    things: { standing: () => [], hand: () => null } as unknown as SignalDeskParts['things'],
    libraries: {} as SignalDeskParts['libraries'],
    layout: () => layout!,
    stands: () => new THREE.Matrix4(),
    props: () => ({ rack: { project } as never, desk: { things: [], cables: [] } as never }),
  });
  let pose = { target: new THREE.Vector3(), yaw: 0, pitch: 0, distance: 1000, fov: 30 };
  const views = createTakeoverViews({
    modules: {
      all: () => project.instances.map(instance => ({ instance, definition, object: { group: new THREE.Group() } })),
    } as unknown as TakeoverHost['modules'],
    cables: {
      puppets: () =>
        new Map([
          [
            'c',
            {
              plugs: { from: anchor(), to: anchor() },
              line: [new THREE.Vector3(), new THREE.Vector3(50, 0, 0)],
              pose() {},
              rest() {},
            },
          ],
        ]),
      pass() {},
    } as unknown as TakeoverHost['cables'],
    stands: () => new THREE.Matrix4(),
    signalDesk,
    props: () => ({ desk: null }) as never,
    makeRoom() {},
    rig: {
      pose: () => pose,
      setPose: (next: typeof pose) => {
        pose = next;
      },
    } as unknown as TakeoverHost['rig'],
    updateMatrices() {},
    viewport: () => ({ width: 1600, height: 1000 }),
    wake() {},
    cameraIsAway: () => false,
    takeCamera: () => pose,
  });
  return {
    views,
    layOut() {
      layout = { speakers: [-200, 200].map(x => ({ x, z: 0, tweeterY: 300 })) } as unknown as WorkspaceLayout;
      views.refresh({ project: project as never, rack: project, caseBounds: new THREE.Box3() }, false);
    },
  };
}

test('the signal flow asked for before the desk is laid out opens once it is', () => {
  const { views, layOut } = onDesk();
  views.enterSignal(true, false);
  assert.equal(views.signalOpen(), false);
  layOut();
  assert.equal(views.signalOpen(), true);
});
