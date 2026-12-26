import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { untilAnswered } from '../../backend/retrying.ts';
import { versioned } from '../../backend/versioned.ts';
import { wallPictures, type WallPicture } from '../../backend/wallPictures.ts';
import type { StreamedTexture } from '../streamedTexture.ts';
import type { TexelLoader } from '../texelLoader.ts';
import type { Texels } from '../texelWorker.ts';
import type { UploadQueue } from '../uploadQueue.ts';
import { streamModelTextures } from './modelTextures.ts';

export type TextureSet = 'oak-desk' | 'wood-floor' | 'brick' | 'wall-plaster' | 'acoustic-fabric' | 'rug' | 'poster';
export type PlantModel = 'plant-floor' | 'plant-desk';
type Channel = 'color' | 'normal' | 'roughness';
export type TexturePlacement = {
  /** Real size in millimetres that one copy of the image covers. */
  width: number;
  height?: number;
  rotation?: number;
  offset?: readonly [number, number];
};

/**
 * Loads the local studio textures and models, and owns them until disposed. Late arrivals after that are dropped. What
 * the first picture can do without, the rug, the brick, the floor, the poster and the plants, is only asked for once it is there.
 */
export type StudioAssets = {
  texture(set: TextureSet, channel: Channel, placement: TexturePlacement): THREE.Texture;
  model(name: PlantModel, use: (scene: THREE.Group) => void): void;
  /** Hands over the pictures for the walls one by one as they arrive, with their pixel sizes and their place in order. */
  wallPictures(
    use: (texture: THREE.Texture, pixels: Texels, picture: WallPicture, index: number, count: number) => void,
  ): void;
  /** How much of what the first picture needs is still on its way. */
  pending(): number;
  /** How much of the rest is. */
  following(): number;
  /** Asks for the rest. */
  follow(): void;
  dispose(): void;
};

/** A picture on the wall needs no more than the printed posters have. */
const WALL_PICTURE_PIXELS = 1536;

type Flat = readonly [number, number, number];
const UNBUMPED: Flat = [128, 128, 255],
  grey = (value: number): Flat => [value, value, value];
/** The sets that follow, each with its average, so that reflections captured before they arrive already look right. */
const FOLLOWS: Partial<Record<TextureSet, Partial<Record<Channel, Flat>>>> = {
  rug: { color: [97, 68, 53], normal: UNBUMPED, roughness: grey(209) },
  brick: { color: [150, 125, 102], normal: UNBUMPED, roughness: grey(178) },
  'wood-floor': { color: [156, 129, 99], normal: UNBUMPED, roughness: grey(96) },
  poster: { color: grey(187) },
};

export type StudioAssetOptions = {
  uploads: UploadQueue;
  images: TexelLoader;
  createTexture(color: boolean, placeholder?: Flat): StreamedTexture;
  /** Something arrived; `following` if the first picture went without it. */
  onChange(following: boolean): void;
};

export function createStudioAssets(options: StudioAssetOptions): StudioAssets {
  /** One image per file: every placement of it is a view of the same upload. */
  const images = new Map<string, StreamedTexture>();
  const models: THREE.Group[] = [],
    modelTextures: StreamedTexture[] = [];
  const disposal = new AbortController();
  let disposed = false,
    held: (() => void)[] | null = [];
  const counts = { first: 0, following: 0 };
  /** Counts what is asked for until it has arrived or failed. */
  const awaited = (following: boolean) => {
    const group = following ? 'following' : 'first';
    counts[group] += 1;
    const settle = () => {
      counts[group] -= 1;
      if (!disposed) options.onChange(following);
    };
    return {
      settle,
      failed: (error: unknown) => {
        console.warn(error);
        settle();
      },
    };
  };
  const ask = (following: boolean, request: () => void) => {
    if (following && held) held.push(request);
    else request();
  };
  const disposeModel = (model: THREE.Group) => {
    model.traverse(child => {
      if (!(child instanceof THREE.Mesh)) return;
      child.geometry.dispose();
      for (const material of [child.material].flat() as THREE.Material[]) material.dispose();
    });
  };
  const imageOf = (set: TextureSet, channel: Channel) => {
    const url = versioned(`${import.meta.env.BASE_URL}studio/${set}/${channel}.webp`);
    const known = images.get(url);
    if (known) return known;
    const following = FOLLOWS[set],
      image = options.createTexture(channel === 'color', following?.[channel]);
    images.set(url, image);
    const { settle, failed } = awaited(!!following);
    let missing = false;
    ask(!!following, () =>
      untilAnswered(() => options.images.load({ image: url }), {
        signal: disposal.signal,
        // The first picture does not wait for one that has to be asked for again.
        onTrouble(error) {
          missing = true;
          failed(error);
        },
      }).then(texels => {
        options.uploads.add(image.fill(texels), missing ? () => options.onChange(!!following) : settle);
      }),
    );
    return image;
  };

  return {
    texture(set, channel, placement) {
      const texture = imageOf(set, channel).view();
      texture.repeat.set(1 / placement.width, 1 / (placement.height ?? placement.width));
      texture.rotation = placement.rotation ?? 0;
      if (placement.offset) texture.offset.set(...placement.offset);
      return texture;
    },
    model(name, use) {
      const { settle, failed } = awaited(true);
      const deliver = (texture: StreamedTexture, texels: Texels) => {
        if (disposed) {
          texture.dispose();
          return;
        }
        modelTextures.push(texture);
        options.uploads.add(texture.fill(texels), awaited(true).settle);
      };
      ask(true, () =>
        new GLTFLoader().register(streamModelTextures({ ...options, deliver })).load(
          versioned(`${import.meta.env.BASE_URL}studio/${name}/model.glb`),
          ({ scene }) => {
            if (disposed) {
              disposeModel(scene);
              return;
            }
            models.push(scene);
            use(scene);
            settle();
          },
          undefined,
          failed,
        ),
      );
    },
    wallPictures(use) {
      const { settle, failed } = awaited(true);
      ask(true, () =>
        wallPictures().then(pictures => {
          pictures.forEach((picture, index) => {
            const loading = awaited(true);
            options.images.load({ image: picture.url, longest: WALL_PICTURE_PIXELS }).then(texels => {
              if (disposed) return;
              const image = options.createTexture(true);
              modelTextures.push(image);
              options.uploads.add(image.fill(texels), loading.settle);
              use(image.texture, texels, picture, index, pictures.length);
            }, loading.failed);
          });
          settle();
        }, failed),
      );
    },
    pending: () => counts.first,
    following: () => counts.following,
    follow() {
      const requests = held;
      held = null;
      requests?.forEach(request => request());
    },
    dispose() {
      disposed = true;
      disposal.abort();
      images.forEach(image => image.dispose());
      modelTextures.splice(0).forEach(texture => texture.dispose());
      images.clear();
      models.splice(0).forEach(disposeModel);
    },
  };
}
