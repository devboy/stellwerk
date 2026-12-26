import * as THREE from 'three';

/** A picture on the graphics card. It starts tiny and is sized where it is used. */
export const color = (type: THREE.TextureDataType, more: THREE.RenderTargetOptions = {}) =>
  new THREE.WebGLRenderTarget(1, 1, { type, depthBuffer: false, generateMipmaps: false, ...more });

/** The same with a depth picture beside it, for the blur of the lens. */
export const colorWithDepth = (type: THREE.TextureDataType, more: THREE.RenderTargetOptions = {}) =>
  color(type, { ...more, depthBuffer: true, depthTexture: new THREE.DepthTexture(1, 1, THREE.UnsignedIntType) });

export function disposeTargets(targets: readonly THREE.WebGLRenderTarget[]): void {
  for (const target of targets) {
    target.depthTexture?.dispose();
    target.dispose();
  }
}
