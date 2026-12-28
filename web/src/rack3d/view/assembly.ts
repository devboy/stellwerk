import { pinsInView } from '../../model/desk/wiring.ts';
import { patchOf } from '../../views/scene.ts';
import * as THREE from 'three';
import { interfaceScale } from '../../design/scale.ts';
import { PALETTE } from '../../model/cableColor.ts';
import type { Scene3DProps } from './updates.ts';
import { createCaseKit } from '../body/kit.ts';
import { createCableLayer } from '../cableLayer.ts';
import { createCableStand } from '../cableStand.ts';
import { createCameraRig } from '../cameraRig.ts';
import { createHeldCable } from '../heldCable.ts';
import { createHighlightFrames } from '../highlightFrames.ts';
import { createJackLights } from '../jackLights.ts';
import '../normalDetail.ts';
import { createPicker } from '../picker.ts';
import { createPictureRenderer } from '../pictureRenderer.ts';
import { createRoom } from '../room.ts';
import { createScreen } from '../screen.ts';
import { pixelRatioFor, type Sharpness } from '../sharpness.ts';
import { createStackCounts } from '../stackCounts.ts';
import { createHandShadow } from '../hand/shadow.ts';
import { createDeskOverlay } from '../desk/overlay.ts';
import { createDeskThings } from './deskThings.ts';
import { createNoRack, type AtHand } from './rackAtHand.ts';
import { createHardwareLibraries } from './hardware.ts';
import { createPipeline, type PipelineEvents } from './pipeline.ts';
import { createSpeakerJacks } from './speakerJacks.ts';
import { createSurroundings } from './surroundings.ts';
import { following } from './unit.ts';

const EXPOSURE = 1;

export type Assembly = PipelineEvents & {
  props(): Scene3DProps;
  /** The picture and its shadows are out of date. */
  changed(): void;
  /** The camera moved. */
  moved(): void;
  /** Another rack of the desk is at hand. */
  onHand(): void;
};

/** The canvas and everything that is drawn on it, before anything connects them. Throws if WebGL is unavailable. */
export function assembleRack(host: HTMLElement, { props, changed, moved, onHand, ...pipelineEvents }: Assembly) {
  const screen = createScreen(),
    { renderer } = screen;
  // A frame is made of several renders; its draw calls are counted together.
  renderer.info.autoReset = false;
  renderer.debug.checkShaderErrors = import.meta.env.DEV;
  host.appendChild(renderer.domElement);
  const picture = createPictureRenderer(screen, EXPOSURE);
  // Everything that stands on the desk, apart from the desk and the room, which it must not reflect.
  const scene = new THREE.Scene(),
    instruments = new THREE.Group();
  instruments.name = 'rack';
  scene.add(instruments);
  const pipeline = createPipeline(renderer, pipelineEvents),
    libraries = createHardwareLibraries(pipeline.faceplates),
    caseKit = createCaseKit(),
    things = createDeskThings({
      instruments,
      libraries,
      caseKit,
      props: () => ({
        project: props().rack?.project ?? null,
        faceplateOpacity: props().presentation?.faceplateOpacity ?? 1,
        desk: props().desk ?? null,
      }),
      onHand,
    }),
    speakers = createSpeakerJacks(libraries),
    overlay = createDeskOverlay(libraries);
  // What works on one rack works on whichever is at hand.
  const none = createNoRack(libraries),
    atHand = (): AtHand => things.hand() ?? none,
    model = following(atHand),
    modules = following(() => atHand().modules),
    batches = following(() => atHand().batches);
  instruments.add(none.object);
  const cables = createCableLayer(),
    counts = createStackCounts(),
    held = createHeldCable(cables.factory.createBody),
    frames = createHighlightFrames();
  instruments.add(speakers.object, cables.object, held.object, counts.object, frames.object);
  scene.add(overlay.object);
  const stand = createCableStand(PALETTE),
    holder = new THREE.Group(),
    lights = createJackLights();
  holder.add(stand.object);
  scene.add(holder, lights.object);
  const room = createRoom(scene, renderer, pipeline, changed),
    handShadow = createHandShadow(renderer);
  const picker = createPicker(),
    rig = createCameraRig(moved);
  const surroundings = createSurroundings({
    things,
    stand,
    holder,
    speakers,
    overlay: overlay.object,
    room,
    picker,
    desk: () => props().desk ?? null,
    pins: () => pinsInView(patchOf(props()), props().desk),
    studioVisible: () => props().studioEnvironment,
    opened: () => `${props().opened}:${!!props().desk}`,
  });

  return {
    renderer,
    picture,
    scene,
    instruments,
    pipeline,
    libraries,
    cables,
    counts,
    held,
    frames,
    stand,
    lights,
    room,
    handShadow,
    picker,
    rig,
    model,
    modules,
    batches,
    things,
    speakers,
    overlay,
    surroundings,
    /** Fits the picture to the size of its place. */
    resize(width: number, height: number, sharpness: Sharpness) {
      picture.setSize(width, height, pixelRatioFor(sharpness, window.devicePixelRatio));
      // Lines and lights over the picture belong to the interface and are as large as it is.
      const scale = interfaceScale(),
        lines = [height / scale, picture.stats().pixelRatio * scale] as const;
      frames.setViewport(...lines);
      lights.setViewport(...lines);
      cables.factory.rims.setViewport(lines[0]);
      rig.setAspect(width / height);
    },
    dispose() {
      overlay.dispose();
      speakers.dispose();
      things.dispose();
      none.dispose();
      libraries.dispose();
      held.dispose();
      counts.dispose();
      cables.dispose();
      frames.dispose();
      lights.dispose();
      stand.dispose();
      caseKit.dispose();
      room.dispose();
      handShadow.dispose();
      pipeline.dispose();
      picture.dispose();
      screen.dispose();
      renderer.dispose();
      renderer.domElement.remove();
    },
  };
}
