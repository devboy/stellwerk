import * as THREE from 'three';
import { indexProject } from '../../model/projectIndex.ts';
import { patchOf, type SceneProps } from '../../views/scene.ts';
import { runInPieces, type Breather, type Pieces } from '../backgroundWork.ts';
import type { CableLayer } from '../cableLayer.ts';
import { buildsOneByOne } from '../gpuFence.ts';
import type { PictureRenderer } from '../pictureRenderer.ts';
import { shadersFinished } from '../shaderMemory.ts';
import type { Room } from '../room.ts';
import type { Pipeline } from './pipeline.ts';
import type { RackModel } from './rackModel.ts';
import type { Surroundings } from './surroundings.ts';

const LOADING_UPLOAD_MS = 10,
  FOLLOWING_UPLOAD_MS = 2;
/** The line's share for the prints, up to the 0.9 that loading takes. Shaders take the rest where they take most of the time. */
const PRINTS_SHARE = { sideBySide: 0.9, oneByOne: 0.3 } as const;

export type Loading = {
  breather: Breather;
  stopped(): boolean;
  renderer: THREE.WebGLRenderer;
  picture: PictureRenderer;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  /** What is left out when the room captures its reflections. */
  instruments: THREE.Object3D;
  room: Room;
  /** Resolves once what stands on the desk can be built, or once it is not worth waiting for. */
  desk(): Promise<void>;
  /** Puts the prints that have arrived on all that stands. */
  print(): Generator<void, void>;
  /** The rack at hand, if there is one. */
  rack(): RackModel | null;
  surroundings: Surroundings;
  cables: CableLayer;
  pipeline: Pipeline;
  props(): SceneProps;
  /** Resolves once the opening flight is over, or at once if none runs: nothing heavy happens beside it. */
  landed(): Promise<void>;
  /** Brings the finished rack in line with the props. */
  applyRack(): Generator<void, void>;
  /** How far it is, up to 0.99; the rest is for the first picture. */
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
  instruments,
  room,
  desk,
  print,
  rack,
  surroundings,
  cables,
  pipeline,
  props,
  applyRack,
  progress,
}: Loading): Promise<void> {
  const { uploads, faceplates } = pipeline,
    run = <Result>(job: Pieces<Result>) => runInPieces(job, breather, stopped);
  const oneByOne = buildsOneByOne(renderer.getContext() as WebGL2RenderingContext),
    share = oneByOne ? PRINTS_SHARE.oneByOne : PRINTS_SHARE.sideBySide;
  let prints = 0,
    warmed = 0;
  // How many shaders there will be isn't known, so each one built or drawn with brings the line a little closer.
  const report = () => {
    const shaders = (renderer.info.programs?.length ?? 0) + warmed;
    progress(share * prints + (0.9 - share) * (1 - 0.97 ** shaders));
  };
  // Only what the first picture shows: everything else waits, see below.
  const compile = async () => {
    const { finished } =
      (await runInPieces(picture.compile(scene, camera, scene, false), breather, stopped, report)) ?? {};
    await finished;
    await room.compileShadows();
  };
  const { presentation } = props(),
    patched = patchOf(props());
  const { drawn } = indexProject(patched);
  for (const definition of new Set(patched.instances.map(drawn)))
    if (definition) faceplates.isReadable(definition, presentation?.faceplateOpacity ?? 1);
  const outstanding = () => faceplates.pending().unread + faceplates.pending().undrawn + room.pending();
  const catchUp = async () => {
    if (uploads.flush(LOADING_UPLOAD_MS)) await breather.pause();
    else await new Promise(resolve => setTimeout(resolve, 3));
  };

  await desk();
  await run(surroundings.arrange());
  const total = Math.max(1, outstanding()),
    reportPrints = () => {
      prints = 1 - outstanding() / total;
      report();
    };
  // Shaders take the longest on a first visit, so what is already there is compiled while the rest arrives.
  const compiling = compile();
  // Hardware takes its sizes and colours from the prints, so every module waits for its own.
  for (let unread = Infinity; unread > 0 && !stopped();) {
    reportPrints();
    const next = faceplates.pending().unread,
      hand = rack();
    if (next < unread && hand) await run(hand.sync(true));
    else await catchUp();
    unread = next;
  }
  await run(applyRack());
  while (!stopped() && cables.waiting()) {
    cables.hang(0, { unseen: true });
    await breather.pause();
  }
  // What draws the cables together is made once they hang, and has to be there to be compiled.
  scene.updateMatrixWorld();
  // The rack's shaders build while the pictures of its modules are still on their way. Where they are built one by one,
  // a second line of them would only stand behind the first.
  const compilingRack = oneByOne ? compiling.then(compile) : compile();
  while (!stopped() && outstanding()) {
    await catchUp();
    reportPrints();
  }
  await run(print());
  if (stopped()) return;
  scene.updateMatrixWorld();
  room.collectShadowCasters();
  await compiling;
  await compilingRack;
  await compile();
  if (stopped()) return;
  // The driver builds shaders in the background too; asking for more before it is done would stall the page.
  if (!shadersFinished())
    for (const finished of picture.warmUp(scene, camera, instruments)) {
      await finished;
      warmed += 1;
      report();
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
  landed,
  progress,
}: Loading): Promise<void> {
  room.follow();
  let total = 1;
  // Frames send it too, but none runs while another view is used.
  while (!stopped() && room.following()) {
    total = Math.max(total, room.following());
    progress(0.9 + 0.09 * (1 - room.following() / total));
    await landed();
    pipeline.uploads.flush(FOLLOWING_UPLOAD_MS);
    await new Promise(resolve => setTimeout(resolve, 16));
  }
  await landed();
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
  // Cables that stand apart, and the first one of an empty rack.
  samples.add(
    new THREE.Mesh(new THREE.PlaneGeometry(), cables.factory.rims.materials('held')[0]!),
    ...cables.factory.samples(),
  );
  await runInPieces(picture.compile(scene, camera, samples, true), breather, stopped);
}
