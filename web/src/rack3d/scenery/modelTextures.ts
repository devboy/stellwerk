import type * as THREE from 'three';
import type { GLTFLoaderPlugin, GLTFParser } from 'three/addons/loaders/GLTFLoader.js';
import type { StreamedTexture } from '../streamedTexture.ts';
import type { TexelLoader } from '../texelLoader.ts';
import type { Texels } from '../texelWorker.ts';

export type ModelTextureOptions = {
  images: TexelLoader;
  createTexture(color: boolean): StreamedTexture;
  /** Takes over a texture and the pixels it still has to be filled with. */
  deliver(texture: StreamedTexture, texels: Texels): void;
};

type Json = {
  textures: { source: number }[];
  images: { bufferView: number; mimeType: string }[];
  materials: { pbrMetallicRoughness?: { baseColorTexture?: { index: number } } }[];
};

/**
 * Decodes the images inside a model like all others, away from the main thread. The loader's own way goes through object
 * URLs, which can hold up the page for a tenth of a second.
 */
export function streamModelTextures({ images, createTexture, deliver }: ModelTextureOptions) {
  return (parser: GLTFParser): GLTFLoaderPlugin => ({
    name: 'streamed-textures',
    async loadTexture(index): Promise<THREE.Texture> {
      const { textures, images: sources, materials } = parser.json as Json;
      const { bufferView, mimeType } = sources[textures[index]!.source]!;
      const bytes = (await parser.getDependency('bufferView', bufferView)) as ArrayBuffer;
      const color = materials.some(material => material.pbrMetallicRoughness?.baseColorTexture?.index === index);
      const texture = createTexture(color);
      const texels = await images.load({ image: new Blob([bytes], { type: mimeType }), topRowFirst: true });
      deliver(texture, texels);
      return texture.texture;
    },
  });
}
