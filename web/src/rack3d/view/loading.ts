import * as THREE from 'three';
import { indexProject } from '../../model/projectIndex.ts';
import { type SceneProps } from '../../views/scene.ts';
import { runInPieces, type Breather } from '../backgroundWork.ts';
import type { CableLayer } from '../cableLayer.ts';
import { gpuCaughtUp } from '../gpuFence.ts';
import type { PictureRenderer } from '../pictureRenderer.ts';
import { shadersFinished } from '../shaderMemory.ts';
import type { Room } from '../room.ts';
import type { Pipeline } from './pipeline.ts';
import type { RackModel } from './rackModel.ts';

const LOADING_UPLOAD_MS = 10,
  FOLLOWING_UPLOAD_MS = 2;

export type Loading = {
  breather: Breather;
  stopped(): boolean;
  renderer: THREE.WebGLRenderer;
  picture: PictureRenderer;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  /** What is left out when the room captures its reflections. */
  rack: THREE.Object3D;
  room: Room;
  model: RackModel;
  cables: CableLayer;
  pipeline: Pipeline;
  props(): SceneProps;
  /** Brings the finished rack in line with the props. */
  applyRack(): Generator<void, void>;
  /** How far it is, from 0 to 0.9; the rest is for the first picture. */
  progress(fraction: number): void;
};

/** Prepares everything for the first picture in small pieces. Returns once it can be drawn. */
export async function loadRack({
  breather,
  stopped,
  renderer,
  picture,
  scene,
  camera,
  rack,
  room,
  model,
  cables,
  pipeline,
  props,
  applyRack,
  progress,
}: Loading): Promise<void> {
  const { uploads, faceplates } = pipeline,
    run = <Result>(job: Generator<void, Result>) => runInPieces(job, breather, stopped);
  // Only what the first picture shows: everything else waits, see below.
  const compile = async () => {
    const { finished } = (await run(picture.compile(scene, camera, scene, false))) ?? {};
    await finished;
    await room.compileShadows();
  };
  const { project, presentation } = props();
  const { drawn } = indexProject(project);
  for (const definition of new Set(project.instances.map(drawn)))
    if (definition) faceplates.isReadable(definition, presentation?.faceplateOpacity ?? 1);
  const outstanding = () => faceplates.pending().unread + faceplates.pending().undrawn + room.pending();
  const catchUp = async () => {
    if (uploads.flush(LOADING_UPLOAD_MS)) await breather.pause();
    else await new Promise(resolve => setTimeout(resolve, 3));
  };

  await run(model.arrangeSurroundings());
  const total = Math.max(1, outstanding()),
    report = () => progress(0.9 * (1 - outstanding() / total));
  // Shaders take the longest on a first visit, so what is already there is compiled while the rest arrives.
  const compiling = compile();
  // Hardware takes its sizes and colours from the prints, so every module waits for its own.
  for (let unread = Infinity; unread > 0 && !stopped();) {
    report();
    const next = faceplates.pending().unread;
    if (next < unread) await run(model.syncModules(true));
    else await catchUp();
    unread = next;
  }
  await run(applyRack());
  while (!stopped() && cables.waiting()) {
    cables.hang(0);
    await breather.pause();
  }
  // The rack's shaders build while the pictures of its modules are still on their way.
  const compilingRack = compile();
  while (!stopped() && outstanding()) {
    await catchUp();
    report();
  }
  await run(model.syncModules(false));
  if (stopped()) return;
  scene.updateMatrixWorld();
  room.collectShadowCasters();
  await compiling;
  await compilingRack;
  await compile();
  if (stopped()) return;
  // The driver builds shaders in the background too; asking for more before it is done would stall the page.
  const gl = renderer.getContext() as WebGL2RenderingContext;
  if (!shadersFinished())
    for (const _ of picture.warmUp(scene, camera, rack)) {
      await gpuCaughtUp(gl);
      if (stopped()) return;
    }
}

/** Brings in what the first picture went without: the rug, the brick, the floor and the plants. Resolves once they can be seen. */
export async function followRoom({
  breather,
  stopped,
  room,
  picture,
  scene,
  camera,
  pipeline,
}: Loading): Promise<void> {
  room.follow();
  // Frames send it too, but none runs while another view is used.
  while (!stopped() && room.following()) {
    pipeline.uploads.flush(FOLLOWING_UPLOAD_MS);
    await new Promise(resolve => setTimeout(resolve, 16));
  }
  if (stopped()) return;
  const { finished } = (await runInPieces(picture.compile(scene, camera, scene, true), breather, stopped)) ?? {};
  await finished;
  await room.compileShadows();
  scene.traverse(child => {
    if (child.userData.awaitsShaders) child.visible = true;
  });
}

/** What isn't in the scene yet would otherwise get its shaders in the first frame that needs them. */
export async function compileLater(
  { breather, stopped, picture, scene, camera, cables }: Loading,
  samples: THREE.Object3D,
) {
  samples.add(new THREE.Mesh(new THREE.PlaneGeometry(), cables.factory.rims.materials('held')[0]!));
  await runInPieces(picture.compile(scene, camera, samples, true), breather, stopped);
}
