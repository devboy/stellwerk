import * as THREE from 'three';
import { LAYER_COUNT, setAreaShadowMap, withoutAreaLight } from './areaLighting.ts';
import { createCaptureSchedule } from './captureSchedule.ts';
import { withRawLight } from './displayRange.ts';
import { createEnvironmentMaps } from './environment.ts';
import { createGlide } from './glide.ts';
import { createRackLighting, type Lit, type RackLighting } from './lighting.ts';
import { BACKDROP_COLOR, buildBackdrop } from './scenery/backdrop.ts';
import type { SceneryPiece } from './scenery/sceneryParts.ts';
import { buildStudio, type Studio } from './scenery/studio.ts';
import { createStudioAssets } from './scenery/studioAssets.ts';
import { createShadowLayers } from './shadowLayers.ts';
import { createStreamedTexture } from './streamedTexture.ts';
import type { TexelLoader } from './texelLoader.ts';
import type { UploadQueue } from './uploadQueue.ts';
import type { WorkspaceLayout } from './workspaceLayout.ts';

/** What surrounds and lights the rack: the studio, or a neutral sweep. It owns every resource either one uses. */
export type Room = {
  /** Fits the surroundings to the desk, yielding between pieces. Builds only what is not there yet. */
  /** The layout glides to a new one of the desk it shows; that of another desk, named by `opened`, is simply there. */
  arrange(layout: WorkspaceLayout, lit: Lit, studioVisible: boolean, opened: string): Generator<void, void>;
  /** The layout as far as the surroundings have got. */
  shown(): WorkspaceLayout;
  /** Lets the room glide to where a case of another size wants it. Returns whether anything moved. */
  step(seconds: number, animated: boolean): boolean;
  /** Fits the surroundings to the shape of the picture. Returns whether anything moved. */
  shape(aspect: number): boolean;
  /** How many studio textures the first picture still waits for. */
  pending(): number;
  /** How many textures and models that come after it are still on their way. */
  following(): number;
  /** Asks for them. */
  follow(): void;
  /** Captures the reflections if the surroundings changed. The rack is hidden from its own reflections. */
  updateReflections(rack: THREE.Object3D): void;
  /** Whether there is enough light in the room to see it. Belongs before every picture. */
  showRoom(seen: boolean): void;
  /** Fades what of the room stands between the camera and the desk. Belongs before every picture. */
  look(camera: THREE.Camera, target: THREE.Vector3): boolean[];
  /** Until the next look, everything that can fade is see-through, for a picture that is to meet all of it. */
  fadeAll(): void;
  lighting(): RackLighting;
  /** Takes stock of what casts shadows after objects may have come, gone or changed shape. Returns whether any did. */
  collectShadowCasters(): boolean;
  /** Prepares the shadow shaders without holding up the main thread. */
  compileShadows(): Promise<unknown>;
  dispose(): void;
};

export type RoomLoading = { uploads: UploadQueue; images: TexelLoader };

const SHADOW_MAP = 2048;

/** What the surroundings and their light are laid out by. */
type Setting = { layout: WorkspaceLayout; lit: Lit };

export function createRoom(
  scene: THREE.Scene,
  renderer: THREE.WebGLRenderer,
  { uploads, images }: RoomLoading,
  onChange: () => void,
): Room {
  const maps = createEnvironmentMaps(renderer);
  const shadows = createShadowLayers(renderer, SHADOW_MAP, LAYER_COUNT);
  setAreaShadowMap(shadows.texture);
  const backdropColor = new THREE.Color(BACKDROP_COLOR),
    roomColor = new THREE.Color(0x060606),
    nothing = new THREE.Color(0x000000);
  let way = createGlide<Setting>(),
    of: string | undefined;
  /** The layout as far as the surroundings have got, as they read it. */
  const shown = () => way.shown().layout;
  let key = '';
  let lighting: RackLighting | undefined;
  let backdrop: SceneryPiece | undefined;
  let studio: Studio | undefined;
  let assets: ReturnType<typeof createStudioAssets> | undefined;
  let reflections: THREE.Texture | undefined;
  const capture = createCaptureSchedule(() => maps.compileStudio(scene), onChange);
  let showStudio = false,
    aspect = 1.6;

  return {
    shown: () => shown(),
    *arrange(layout, lit, studioVisible, opened) {
      if (opened !== of) {
        of = opened;
        way = createGlide<Setting>();
        key = '';
      }
      const setting: Setting = { layout, lit };
      const next = JSON.stringify(setting);
      if (next !== key) {
        key = next;
        way.to(setting);
      }
      if (!lighting) {
        lighting = createRackLighting(shown(), way.shown().lit, shadows);
        backdrop = buildBackdrop(shown());
        scene.add(backdrop.object);
      }
      showStudio = studioVisible;
      if (showStudio && !studio) {
        assets ??= createStudioAssets({
          uploads,
          images,
          createTexture: (color, placeholder) =>
            createStreamedTexture(renderer, {
              color,
              repeat: true,
              anisotropy: Math.min(8, renderer.capabilities.getMaxAnisotropy()),
              placeholder,
            }),
          // What follows the first picture is too little to capture the reflections anew for, which takes a while.
          // Its textures arrive in place, so what is cut out by them casts another shadow without anything having moved.
          onChange: following => {
            if (!following) capture.invalidate();
            lighting!.markStale();
            onChange();
          },
        });
        studio = yield* buildStudio(shown(), assets);
        studio.shape(aspect);
        scene.add(studio.object);
        capture.invalidate();
      }
      if (studio) studio.object.visible = showStudio;
      backdrop!.object.visible = !showStudio;
      lighting!.setNeutral(!showStudio);
      scene.background = showStudio ? roomColor : backdropColor;
      scene.environment = showStudio
        ? (reflections ?? maps.dark())
        : withRawLight(() => withoutAreaLight(maps.neutral));
    },
    step(seconds, animated) {
      if (!way.step(seconds, animated)) return false;
      studio?.arrange(shown());
      backdrop!.arrange(shown());
      lighting!.arrange(shown(), way.shown().lit);
      return true;
    },
    shape(next) {
      aspect = next;
      return studio?.shape(next) ?? false;
    },
    pending: () => assets?.pending() ?? 0,
    following: () => assets?.following() ?? 0,
    follow: () => assets?.follow(),
    updateReflections(rack) {
      if (!showStudio || !studio || way.moving() || assets?.pending()) return;
      const { desk, room, rug } = shown();
      // What stands on the desk changes without the room doing so; only a room of another size looks different.
      if (!capture.due(JSON.stringify([desk, room, rug]))) return;
      rack.visible = false;
      studio.prepareCapture(true);
      studio.look(null);
      const eye = new THREE.Vector3((desk.minX + desk.maxX) / 2, desk.topY + 380, desk.maxZ - 160);
      reflections = withRawLight(() => maps.captureStudio(scene, eye));
      studio.prepareCapture(false);
      rack.visible = true;
      scene.environment = reflections;
    },
    // Plants that arrive later have to be seen like everything else, so nothing is left out before all of it is there.
    look(camera, target) {
      return (showStudio && studio?.look({ eye: camera.position, target })) || [];
    },
    fadeAll() {
      if (showStudio) studio?.fadeAll();
    },
    showRoom(seen) {
      if (!showStudio || !studio) return;
      const shown = seen || !!assets?.pending() || !!assets?.following();
      studio.inPicture(shown);
      scene.background = shown ? roomColor : nothing;
    },
    lighting: () => lighting!,
    collectShadowCasters: () => shadows.collect(scene),
    compileShadows: () => shadows.compile(),
    dispose() {
      for (const item of [backdrop, studio])
        if (item) {
          scene.remove(item.object);
          item.dispose();
        }
      assets?.dispose();
      maps.dispose();
      shadows.dispose();
      scene.environment = null;
    },
  };
}
