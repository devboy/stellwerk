import * as THREE from 'three';
import { interfaceScale } from '../../design/scale.ts';
import { PALETTE } from '../../model/commands.ts';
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
import { createHardware } from './hardware.ts';
import { createPipeline, type PipelineEvents } from './pipeline.ts';
import { createRackModel } from './rackModel.ts';

const EXPOSURE = 1;

export type Assembly = PipelineEvents & {
  props(): Scene3DProps;
  /** The picture and its shadows are out of date. */
  changed(): void;
  /** The camera moved. */
  moved(): void;
};

/** The canvas and everything that is drawn on it, before anything connects them. Throws if WebGL is unavailable. */
export function assembleRack(host: HTMLElement, { props, changed, moved, ...pipelineEvents }: Assembly) {
  const screen = createScreen(),
    { renderer } = screen;
  // A frame is made of several renders; its draw calls are counted together.
  renderer.info.autoReset = false;
  renderer.debug.checkShaderErrors = import.meta.env.DEV;
  host.appendChild(renderer.domElement);
  const picture = createPictureRenderer(screen, EXPOSURE);
  const scene = new THREE.Scene(),
    rack = new THREE.Group();
  rack.name = 'rack';
  scene.add(rack);
  const pipeline = createPipeline(renderer, pipelineEvents),
    hardware = createHardware(pipeline.faceplates);
  const cables = createCableLayer(),
    counts = createStackCounts(),
    held = createHeldCable(cables.factory.createBody),
    frames = createHighlightFrames();
  hardware.add(rack);
  rack.add(cables.object, held.object, counts.object, frames.object);
  const stand = createCableStand(PALETTE),
    lights = createJackLights();
  scene.add(stand.object, lights.object);
  const room = createRoom(scene, renderer, pipeline, changed),
    handShadow = createHandShadow(renderer);
  const picker = createPicker(),
    rig = createCameraRig(moved);
  const caseKit = createCaseKit(),
    model = createRackModel({
      rack,
      caseKit,
      modules: hardware.modules,
      external: hardware.external,
      stand,
      room,
      picker,
      props,
    });

  return {
    renderer,
    picture,
    scene,
    rack,
    pipeline,
    hardware,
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
      if (room.shape(width / height)) changed();
    },
    dispose() {
      hardware.dispose();
      held.dispose();
      counts.dispose();
      cables.dispose();
      frames.dispose();
      lights.dispose();
      stand.dispose();
      model.dispose();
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
