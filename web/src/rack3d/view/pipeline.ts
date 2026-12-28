import type * as THREE from 'three';
import type { Definition } from '../../generated/contracts.ts';
import type { PickPanel } from '../picker.ts';
import type { PointedAt } from '../../views/cableEmphasis.ts';
import { patchOf, type SceneProps } from '../../views/scene.ts';
import type { Patched } from '../../model/patched.ts';
import { createFaceplateLibrary } from '../faceplates.ts';
import { createGpuBacklog } from '../gpuFence.ts';
import type { ModuleLayer } from '../moduleLayer.ts';
import { createDetailMeter } from '../panelDetail.ts';
import { createStreamedTexture } from '../streamedTexture.ts';
import { createTexelLoader } from '../texelLoader.ts';
import { createUploadQueue } from '../uploadQueue.ts';

/** Frames that also draw a moving picture have little to spare; a resting one leaves most of the frame. */
const MOVING_UPLOAD_MS = 2;
const RESTING_UPLOAD_MS = 9;
/** How long uploads wait for a graphics card that is behind. */
const PATIENCE_MS = { urgent: 120, other: 1000 };
const REST_AFTER_MS = 120;

export type PipelineEvents = {
  /** Part of the app could not be loaded because the server has moved on to another build. */
  onOutdated(): void;
  /** A print arrived that modules are built from. */
  onPrints(): void;
  /** A print is on the graphics card and can be seen. */
  onSharpened(): void;
  /** Asks for a frame in which to send what waits. */
  wake(): void;
};

/** How pictures of panels and other textures get to the graphics card without holding up a movement. */
export function createPipeline(
  renderer: THREE.WebGLRenderer,
  { onOutdated, onPrints, onSharpened, wake }: PipelineEvents,
) {
  let waiting = false;
  const uploads = createUploadQueue({
      wake: () => {
        waiting = true;
        wake();
      },
    }),
    backlog = createGpuBacklog(renderer.getContext() as WebGL2RenderingContext);
  const images = createTexelLoader({ onUnavailable: onOutdated });
  const faceplates = createFaceplateLibrary({
    images,
    uploads,
    createTexture: () =>
      createStreamedTexture(renderer, {
        color: true,
        repeat: false,
        anisotropy: renderer.capabilities.getMaxAnisotropy(),
      }),
    onChange: onPrints,
    onRepainted: onSharpened,
  });
  return {
    uploads,
    images,
    faceplates,
    /** A picture was drawn. */
    drew: () => backlog.drew(),
    /** Sends what waits, if the frame that was last drawn at `drawnAt` can spare the time. */
    pump(now: number, drawnAt: number, travelling: boolean) {
      if (!waiting) return;
      // While the card is behind, the page would have to wait for it. Many small portions would do that many times, so there is a larger one after a while.
      const behind = backlog.behindFor();
      if (behind < 0 || behind >= (uploads.urgent() ? PATIENCE_MS.urgent : PATIENCE_MS.other)) {
        // On the way from one view to another only what will be seen closely at its end gets sharper; the rest follows right after.
        waiting = uploads.flush(
          behind >= 0 || now - drawnAt > REST_AFTER_MS ? RESTING_UPLOAD_MS : MOVING_UPLOAD_MS,
          travelling,
        );
        backlog.tookTurn();
      }
      if (waiting) wake();
    },
    dispose() {
      images.dispose();
      faceplates.dispose();
    },
  };
}
export type Pipeline = ReturnType<typeof createPipeline>;

export type DetailSources = {
  renderer: THREE.WebGLRenderer;
  host: HTMLElement;
  camera: THREE.PerspectiveCamera;
  modules: ModuleLayer;
  /** The sides of the devices on the desk. */
  devices(): readonly { definition: Definition; panel: PickPanel }[];
  faceplates: Pipeline['faceplates'];
  props(): SceneProps;
  pointed(): PointedAt;
  /** While someone else has the scene, nothing is seen next. */
  lent(): boolean;
};

const NOTHING: ReadonlySet<string> = new Set();

/** Close panels are drawn from their originals, all others from smaller copies. */
export function createDetail(sources: DetailSources) {
  const { renderer, host, camera, modules, devices, faceplates, props, pointed, lent } = sources;
  let likely: { id: string; project: Patched; ids: ReadonlySet<string> } | null = null;
  /** The module that will come close if the user goes on, with those it is patched to: they stand beside it then. */
  const seenNext = (): ReadonlySet<string> => {
    const { focusedId, selectedInstanceId } = props().rack ?? {},
      project = patchOf(props()),
      at = pointed(),
      pointedId = at && ('jack' in at ? at.jack.instanceId : 'instanceId' in at ? at.instanceId : null);
    const id = focusedId ?? pointedId ?? selectedInstanceId;
    if (!id || lent()) return NOTHING;
    if (likely?.id !== id || likely.project !== project) {
      likely = {
        id,
        project,
        ids: new Set([
          id,
          ...project.patch.connections.flatMap(({ from, to }) =>
            from.instanceId === id ? [to.instanceId] : to.instanceId === id ? [from.instanceId] : [],
          ),
        ]),
      };
    }
    return likely.ids;
  };
  return (
    cameras: readonly THREE.PerspectiveCamera[] = [camera],
    heightPx = host.clientHeight * renderer.getPixelRatio(),
  ) => {
    const meters = cameras.map(seen => createDetailMeter(seen, heightPx)),
      next = seenNext();
    // A search's row stands no closer than its smaller prints are sharp, so it asks for no others.
    const sharpness = (panel: PickPanel) => Math.max(...meters.map(measure => measure(panel)));
    faceplates.sharpen([
      ...modules.panels().map(panel => ({
        definition: modules.get(panel.instanceId)!.definition,
        pixelsPerMm: sharpness(panel),
        next: next.has(panel.instanceId),
      })),
      ...devices().map(({ definition, panel }) => ({ definition, pixelsPerMm: sharpness(panel), next: false })),
    ]);
  };
}
