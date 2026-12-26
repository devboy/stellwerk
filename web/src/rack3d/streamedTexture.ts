import * as THREE from 'three';
import type { Texels } from './texelWorker.ts';
import type { UploadSteps } from './uploadQueue.ts';

/** A texture that is handed to the GPU strip by strip, which three.js cannot do for a new one itself. */
export type StreamedTexture = {
  texture: THREE.Texture;
  /** Another placement of the same pixels. */
  view(): THREE.Texture;
  /** Uploads the pixels; the texture is ready to draw with after the last step. */
  fill(texels: Texels): UploadSteps;
  dispose(): void;
};

export type StreamedTextureOptions = {
  color: boolean;
  repeat: boolean;
  anisotropy: number;
  /** What it looks like all over until it is filled; without it, black. */
  placeholder?: readonly [number, number, number];
};

const STRIP_BYTES = 512 * 1024;

export function createStreamedTexture(
  renderer: THREE.WebGLRenderer,
  { color, repeat, anisotropy, placeholder }: StreamedTextureOptions,
): StreamedTexture {
  const gl = renderer.getContext() as WebGL2RenderingContext,
    { state } = renderer;
  const handle = gl.createTexture();
  const views: THREE.Texture[] = [];
  let disposed = false;
  const bind = () => state.bindTexture(gl.TEXTURE_2D, handle);
  const format = color ? gl.SRGB8_ALPHA8 : gl.RGBA8;
  if (placeholder) {
    bind();
    // A single point of mutable storage, which the storage of the picture takes the place of.
    gl.texImage2D(gl.TEXTURE_2D, 0, format, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([...placeholder, 255]));
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  }
  const view = () => {
    const texture = new THREE.ExternalTexture(handle);
    if (color) texture.colorSpace = THREE.SRGBColorSpace;
    views.push(texture);
    return texture;
  };
  return {
    texture: view(),
    view,
    *fill({ width, height, data }) {
      if (disposed) return;
      bind();
      gl.texStorage2D(gl.TEXTURE_2D, Math.floor(Math.log2(Math.max(width, height))) + 1, format, width, height);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      for (const axis of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T])
        gl.texParameteri(gl.TEXTURE_2D, axis, repeat ? gl.REPEAT : gl.CLAMP_TO_EDGE);
      const filtering = gl.getExtension('EXT_texture_filter_anisotropic');
      if (filtering) gl.texParameterf(gl.TEXTURE_2D, filtering.TEXTURE_MAX_ANISOTROPY_EXT, anisotropy);
      const rows = Math.max(1, Math.floor(STRIP_BYTES / (width * 4)));
      for (let row = 0; row < height; row += rows) {
        if (row) yield;
        if (disposed) return;
        bind();
        gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
        gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
        gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
        gl.texSubImage2D(
          gl.TEXTURE_2D,
          0,
          0,
          row,
          width,
          Math.min(rows, height - row),
          gl.RGBA,
          gl.UNSIGNED_BYTE,
          data,
          row * width * 4,
        );
      }
      gl.generateMipmap(gl.TEXTURE_2D);
    },
    dispose() {
      disposed = true;
      views.forEach(texture => texture.dispose());
      gl.deleteTexture(handle);
    },
  };
}
