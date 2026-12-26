import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import type { Gear } from '../generated/contracts.ts';
import { createHardwareBatches } from '../rack3d/hardwareBatches.ts';
import { buildGearObject, type GearValues } from '../rack3d/gear/object.ts';
import { createHandShadow } from '../rack3d/hand/shadow.ts';
import '../rack3d/normalDetail.ts';
import { createPictureRenderer } from '../rack3d/pictureRenderer.ts';
import { areaLight } from '../rack3d/areaLighting.ts';
import { createDetailMeter } from '../rack3d/panelDetail.ts';
import { createRoom } from '../rack3d/room.ts';
import { createScreen } from '../rack3d/screen.ts';
import { createHardwareLibraries } from '../rack3d/view/hardware.ts';
import { createPipeline } from '../rack3d/view/pipeline.ts';
import { planWorkspace } from '../rack3d/workspaceLayout.ts';

type Spot = readonly [x: number, y: number, z: number];
/** Where the camera stands and what it looks at, in millimetres about the middle of the device, and a place for the key light where its own leaves that in the dark. */
export type View = { from: Spot; at: Spot; light?: Spot };

/** Pictures that follow the last change before the stage is at rest: the shadows are redrawn over several. */
const SETTLES_IN = 30;

/** One device on the desk of the studio, in the light and the materials of the app. */
export function openStage(host: HTMLElement, gear: Gear, values: GearValues, onRest: (rests: boolean) => void) {
  const screen = createScreen(),
    { renderer } = screen;
  host.appendChild(renderer.domElement);
  const picture = createPictureRenderer(screen, 1),
    scene = new THREE.Scene(),
    camera = new THREE.PerspectiveCamera(32, 1, 5, 20_000),
    orbit = new OrbitControls(camera, renderer.domElement);
  let shadowsDue = true,
    left = SETTLES_IN;
  const changed = () => {
    shadowsDue = true;
    left = SETTLES_IN;
  };
  orbit.addEventListener('change', () => (left = SETTLES_IN));
  const pipeline = createPipeline(renderer, {
    onOutdated() {},
    onPrints: changed,
    onSharpened: changed,
    wake() {},
  });
  const libraries = createHardwareLibraries(pipeline.faceplates),
    batches = createHardwareBatches(libraries.shapes, libraries.surfaces),
    device = buildGearObject(libraries.kit, gear, values),
    thing = new THREE.Group();
  thing.add(device.object, batches.object);
  scene.add(thing);
  for (const { side, group, parts } of device.sides) batches.set(side, group, parts);
  const room = createRoom(scene, renderer, pipeline, changed),
    // Nothing is ever in the hand here, but every material asks for its shadow.
    handShadow = createHandShadow(renderer);
  const { widthMm, heightMm, depthMm } = gear.size,
    bounds = new THREE.Box3(
      new THREE.Vector3(-widthMm / 2, 0, -depthMm / 2),
      new THREE.Vector3(widthMm / 2, heightMm, depthMm / 2),
    );
  for (const _ of room.arrange(planWorkspace(bounds), bounds.getCenter(new THREE.Vector3()), true));
  room.follow();

  const sharpen = () => {
    const measure = createDetailMeter(camera, screen.size.y);
    pipeline.faceplates.sharpen(
      device.sides.map(({ definition, group }) => ({
        definition,
        pixelsPerMm: measure({
          object: group,
          width: widthMm,
          height: definition.panelHeightMm,
        }),
      })),
    );
  };
  const waiting = () => {
    const { unread, undrawn, closeUps } = pipeline.faceplates.pending();
    return unread + undrawn + closeUps + room.pending() + room.following();
  };
  let drawnAt = 0,
    frame = 0;
  const draw = () => {
    frame = requestAnimationFrame(draw);
    const now = performance.now();
    pipeline.pump(now, drawnAt, false);
    if (waiting()) left = SETTLES_IN;
    if (!left) return;
    left -= 1;
    onRest(!left);
    drawnAt = now;
    scene.updateMatrixWorld();
    batches.sync();
    sharpen();
    room.updateReflections(thing);
    if (shadowsDue && room.collectShadowCasters()) room.lighting().markStale();
    shadowsDue = false;
    if (room.lighting().update()) left = Math.max(left, 1);
    handShadow.draw(scene, areaLight.key[0]!);
    room.showRoom(true);
    picture.draw(scene, camera);
    pipeline.drew();
  };
  const fit = new ResizeObserver(() => {
    picture.setSize(host.clientWidth, host.clientHeight, window.devicePixelRatio);
    camera.aspect = host.clientWidth / host.clientHeight;
    camera.updateProjectionMatrix();
    left = SETTLES_IN;
  });
  fit.observe(host);
  frame = requestAnimationFrame(draw);
  return {
    look({ from, at, light }: View) {
      camera.position.set(...from);
      orbit.target.set(...at);
      orbit.update();
      room
        .lighting()
        .lead(light ? { from: new THREE.Vector3(...light), onto: new THREE.Vector3(...at), part: 1 } : null);
      left = SETTLES_IN;
      onRest(false);
    },
    close() {
      cancelAnimationFrame(frame);
      fit.disconnect();
      orbit.dispose();
      device.dispose();
      batches.dispose();
      libraries.dispose();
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
