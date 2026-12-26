import * as THREE from 'three';
import { litAsOne } from './attention.ts';
import type { Definition, PictureAddress } from '../generated/contracts.ts';
import { isPanelDrawing, panelPicture } from '../client/assets.ts';
import { panelFinish } from './panelFinish.ts';
import { versioned } from '../backend/versioned.ts';
import { HP_MM } from '../generated/contracts.ts';
import { CLOSE_LIMITS, DISPLAY_LIMITS, type TextureLimits } from './panelTexture.ts';
import type { StreamedTexture } from './streamedTexture.ts';
import type { TexelLoader } from './texelLoader.ts';
import type { Texels } from './texelWorker.ts';
import type { UploadQueue } from './uploadQueue.ts';
import { coated } from './surfaceMaterial.ts';

/** The larger texture of a panel seen from close by. It only exists while it is needed. */
type CloseUp = { state: 'loading' | 'ready' | 'failed'; print: StreamedTexture | null };
type Artwork = {
  url: string;
  print: StreamedTexture | null;
  /** It could not be loaded, so nothing is on the way. */
  failed: boolean;
  closeUp: CloseUp | null;
  /** Its picture is decoded and on the way to being drawn. */
  read: boolean;
  materials: Map<string, THREE.MeshStandardMaterial>;
};

export type FaceplateLibrary = {
  /** The lit print for a module, or null while it is missing, loading or fully transparent. */
  material(definition: Definition, opacity: number): THREE.MeshStandardMaterial | null;
  /** Whether a module that shows its print at this opacity still waits for it. Asking starts loading it. */
  awaits(definition: Definition, opacity: number): boolean;
  /** Whether the print has arrived, if not yet drawable; asking for a visible print starts loading it. */
  isReadable(definition: Definition, opacity: number): boolean;
  /** How many prints have not arrived yet, how many cannot be drawn yet, and how many are getting sharper. */
  pending(): { unread: number; undrawn: number; closeUps: number };
  /**
   * Tells how large each visible panel is drawn, in screen pixels per millimetre, so close ones get their full original,
   * and which will probably be looked at closely next: those get theirs first.
   */
  sharpen(panels: Iterable<{ definition: Definition; pixelsPerMm: number; next?: boolean }>): void;
  dispose(): void;
};

/**
 * Reduced prints have 8 pixels per millimetre, so up to there an original looks no sharper. It is fetched somewhat earlier,
 * to be there in time, but not when the whole rack is in view: turning around it would load and drop prints all the time.
 */
const CLOSE_UP_FROM = 5.5;
const CLOSE_UP_UNTIL = 4;
const MOST_CLOSE_UPS = 16;
/** Larger than any panel gets, so that what comes next goes ahead of what is close already. */
const NEXT = 1000;

export function panelSize(definition: Definition) {
  return { width: Math.max(1, definition.hp) * HP_MM, height: definition.panelHeightMm };
}

/** What goes on the 3D plate: the picture, and of a drawn face the one without hardware, which stands there as bodies. */
function printOf(definition: Definition): PictureAddress | undefined {
  const picture = panelPicture(definition);
  return picture?.bare ?? picture;
}

function artworkKey(definition: Definition) {
  const { width, height } = panelSize(definition);
  return `${printOf(definition)?.full}|${width}:${height}`;
}

/** Fine powder grain so large flat panels break up reflections instead of acting like plastic sheets. */
function createGrain() {
  const size = 128;
  const data = new Uint8Array(size * size * 4);
  let seed = 7;
  for (let index = 0; index < size * size; index += 1) {
    seed = (seed * 16807) % 2147483647;
    const value = 196 + (seed % 60);
    data.set([value, value, value, 255], index * 4);
  }
  const texture = new THREE.DataTexture(data, size, size);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;
  return texture;
}

export type FaceplateOptions = {
  images: TexelLoader;
  createTexture(): StreamedTexture;
  uploads: UploadQueue;
  /** A print arrived or failed. */
  onChange: () => void;
  /** Only the sharpness of a print changed. */
  onSharpened: () => void;
};

export function createFaceplateLibrary(options: FaceplateOptions): FaceplateLibrary {
  const artworks = new Map<string, Artwork>();
  const grain = createGrain();
  let disposed = false,
    unread = 0,
    undrawn = 0;
  /** What will probably be looked at closely next. */
  const comesNext = new Set<Artwork>();

  const load = (definition: Definition, url: string, limits: TextureLimits) =>
    // Photographs show the hardware and its shade themselves; drawings of the bare panel do neither.
    options.images.load({
      image: url,
      panel: {
        envelope: panelSize(definition),
        limits,
        finish: panelFinish(definition, !!panelPicture(definition)?.bare || isPanelDrawing(definition)),
      },
    });
  /** Hands over a print once it can be drawn without a hitch. */
  const upload = (texels: Texels, use: (print: StreamedTexture) => void, urgent?: () => boolean) => {
    const print = options.createTexture();
    options.uploads.add(
      print.fill(texels),
      () => {
        if (disposed) print.dispose();
        else use(print);
      },
      urgent,
    );
  };
  const show = (artwork: Artwork, { texture }: StreamedTexture) =>
    artwork.materials.forEach(material => {
      material.map = texture;
    });

  const artworkOf = (definition: Definition): Artwork | null => {
    const picture = printOf(definition);
    if (!picture) return null;
    const key = artworkKey(definition);
    const known = artworks.get(key);
    if (known) return known;
    const artwork: Artwork = {
      url: picture.full,
      print: null,
      failed: false,
      closeUp: null,
      read: false,
      materials: new Map(),
    };
    artworks.set(key, artwork);
    unread += 1;
    undrawn += 1;
    load(definition, picture.display, DISPLAY_LIMITS)
      .then(texels => {
        if (disposed) return;
        artwork.read = true;
        unread -= 1;
        upload(texels, print => {
          artwork.print = print;
          undrawn -= 1;
          options.onChange();
        });
        options.onChange();
      })
      .catch(error => {
        if (disposed) return;
        console.warn(error);
        artwork.failed = true;
        unread -= 1;
        undrawn -= 1;
        options.onChange();
      });
    return artwork;
  };

  const openCloseUp = (artwork: Artwork, definition: Definition) => {
    const closeUp: CloseUp = { state: 'loading', print: null };
    artwork.closeUp = closeUp;
    load(definition, versioned(artwork.url), CLOSE_LIMITS)
      .then(texels => {
        if (disposed || artwork.closeUp !== closeUp) return;
        upload(
          texels,
          print => {
            if (artwork.closeUp !== closeUp) {
              print.dispose();
              return;
            }
            Object.assign(closeUp, { state: 'ready', print } satisfies CloseUp);
            show(artwork, print);
            options.onSharpened();
          },
          () => comesNext.has(artwork),
        );
      })
      .catch(error => {
        closeUp.state = 'failed';
        if (!disposed) console.warn(error);
      });
  };
  const closeCloseUp = (artwork: Artwork) => {
    if (artwork.print) show(artwork, artwork.print);
    artwork.closeUp?.print?.dispose();
    artwork.closeUp = null;
  };

  return {
    material(definition, opacity) {
      if (opacity <= 0) return null;
      const artwork = artworkOf(definition);
      if (!artwork?.print) return null;
      // At full opacity the print is a solid surface with holes; only a partly faded one needs blending.
      const solid = opacity >= 1,
        variant = solid ? 'solid' : 'blended';
      let material = artwork.materials.get(variant);
      if (!material) {
        const { width, height } = panelSize(definition);
        const roughnessMap = grain.clone();
        roughnessMap.repeat.set(width / 14, height / 14);
        material = litAsOne(
          coated({
            map: (artwork.closeUp?.print ?? artwork.print).texture,
            color: 0xf6f6f2,
            roughness: 0.5,
            roughnessMap,
            metalness: 0,
            // A satin lacquer over the print: matte face-on, mirror-like toward grazing angles.
            clearcoat: 0.36,
            clearcoatRoughness: 0.17,
            transparent: !solid,
            depthWrite: solid,
            alphaTest: solid ? 0.5 : 0,
          }),
        );
        artwork.materials.set(variant, material);
      }
      material.opacity = opacity;
      return material;
    },
    awaits(definition, opacity) {
      const artwork = opacity > 0 ? artworkOf(definition) : null;
      return !!artwork && !artwork.print && !artwork.failed;
    },
    isReadable(definition, opacity) {
      return !!(opacity > 0 ? artworkOf(definition) : artworks.get(artworkKey(definition)))?.read;
    },
    pending: () => ({
      unread,
      undrawn,
      closeUps: [...artworks.values()].filter(({ closeUp }) => closeUp?.state === 'loading').length,
    }),
    sharpen(panels) {
      const needed = new Map<Artwork, { definition: Definition; pixelsPerMm: number }>();
      comesNext.clear();
      for (const { definition, pixelsPerMm: seen, next } of panels) {
        const artwork = artworks.get(artworkKey(definition)),
          pixelsPerMm = next ? NEXT + seen : seen;
        if (artwork && next) comesNext.add(artwork);
        if (artwork?.print && pixelsPerMm > (needed.get(artwork)?.pixelsPerMm ?? 0))
          needed.set(artwork, { definition, pixelsPerMm });
      }
      const closest = new Map(
        [...needed].sort(([, a], [, b]) => b.pixelsPerMm - a.pixelsPerMm).slice(0, MOST_CLOSE_UPS),
      );
      for (const artwork of artworks.values()) {
        if (artwork.closeUp && (closest.get(artwork)?.pixelsPerMm ?? 0) < CLOSE_UP_UNTIL) closeCloseUp(artwork);
      }
      for (const [artwork, { definition, pixelsPerMm }] of closest)
        if (!artwork.closeUp && pixelsPerMm > CLOSE_UP_FROM) openCloseUp(artwork, definition);
    },
    dispose() {
      disposed = true;
      for (const artwork of artworks.values()) {
        artwork.print?.dispose();
        artwork.closeUp?.print?.dispose();
        artwork.materials.forEach(material => {
          material.roughnessMap?.dispose();
          material.dispose();
        });
      }
      artworks.clear();
      grain.dispose();
    },
  };
}
