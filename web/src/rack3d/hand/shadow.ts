import { programsReady } from '../programsReady.ts';
import * as THREE from 'three';
import { shaderBuilt } from '../gpuFence.ts';
import { createShadowCasters } from '../shadowCasters.ts';
import { shareWithMaterials } from '../sharedValues.ts';

/** What is cast by here into the hand's own shadow map. */
export const HAND_LAYER = 2;
const MAP = 512;
/** From the panel to the back of its board, and to the top of its knobs. */
const BEHIND_MM = 26,
  BEFORE_MM = 34;

const shared = shareWithMaterials({
  /** The outline of what is in the hand: its middle and half its width, none when the hand is empty; the way across and half its height; the way up. */
  handMiddle: [new THREE.Vector4()],
  handAcross: [new THREE.Vector4()],
  handUp: [new THREE.Vector4()],
  handMatrix: [new THREE.Matrix4()],
});

const shadowMap: THREE.Texture[] = [];

/**
 * What hangs in the hand is left out of the room's shadow maps, which are only drawn anew now and then. Its own knobs
 * shade it through a small map drawn in every frame; what it casts on everything behind it is worked out from its
 * outline, the softer the further it falls.
 */
export const HAND_SHADOW_GLSL = /* glsl */ `
  uniform highp sampler2DShadow handShadowMap[ 1 ];

  float ownShade( const in vec3 position ) {
    vec4 projected = handMatrix[ 0 ] * vec4( position, 1.0 );
    vec3 at = vec3( projected.xy, projected.z - 0.002 );
    const float texel = 0.5 / ${MAP}.0;
    return 1.0 - 0.25 * ( texture( handShadowMap[ 0 ], at + vec3( - texel, - texel, 0.0 ) ) + texture( handShadowMap[ 0 ], at + vec3( texel, - texel, 0.0 ) )
      + texture( handShadowMap[ 0 ], at + vec3( - texel, texel, 0.0 ) ) + texture( handShadowMap[ 0 ], at + vec3( texel, texel, 0.0 ) ) );
  }

  /* How much of the outline is met on the way from here, softer the longer the way. */
  float metOnWay( const in vec3 from, const in vec3 way, const in vec3 across, const in vec3 up, const in vec2 half_, const in float spread, const in float reach ) {
    float far = - dot( from, cross( across, up ) ) / dot( way, cross( across, up ) );
    if ( ! ( far > 0.0 ) ) return 0.0;
    vec3 met = from + way * far;
    vec2 past = abs( vec2( dot( met, across ), dot( met, up ) ) ) - half_ + 4.0;
    float outside = length( max( past, 0.0 ) ) + min( max( past.x, past.y ), 0.0 ) - 4.0, soft = 1.5 + spread * far;
    return ( 1.0 - smoothstep( - soft, soft, outside ) ) * ( 1.0 - smoothstep( reach * 0.2, reach, far ) );
  }

  /* What a surface loses, from 0 to 1: of the light that comes one way, and of what comes from all around it. */
  vec2 heldShadow( const in vec3 position, const in vec3 normal, const in vec3 toLight ) {
    vec3 across = handAcross[ 0 ].xyz, up = handUp[ 0 ].xyz, front = cross( across, up ), from = position - handMiddle[ 0 ].xyz;
    vec2 half_ = vec2( handMiddle[ 0 ].w, handAcross[ 0 ].w );
    float height = dot( from, front );
    if ( all( lessThan( abs( vec2( dot( from, across ), dot( from, up ) ) ), half_ + 1.0 ) ) && height > - ${BEHIND_MM}.0 && height < ${BEFORE_MM}.0 ) return vec2( ownShade( position + front * 0.6 ), 0.0 );
    // Around a surface the light comes mostly from the front and above it.
    vec3 around = normalize( normal + vec3( -0.12, 0.3, 0.0 ) );
    return vec2( metOnWay( from, toLight, across, up, half_, 0.07, 900.0 ), metOnWay( from, around, across, up, half_, 0.3, 420.0 ) );
  }
`;

/** What is in the hand: where its top left corner is seen, and its size. */
export type HeldOutline = { frame: THREE.Matrix4; width: number; height: number };

export type HandShadow = {
  /** What hangs in the hand now; nothing when the hand is empty. */
  hold(outline: HeldOutline | null): void;
  /** Draws what shades the blocks themselves, towards the light at `from`. World matrices must be current. */
  draw(scene: THREE.Scene, from: THREE.Vector4): void;
  /** Builds its shaders, so that the first thing picked up doesn't wait for them. */
  warmUp(): Promise<void>;
  dispose(): void;
};

const TO_MAP = new THREE.Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);

export function createHandShadow(renderer: THREE.WebGLRenderer): HandShadow {
  const depthTexture = new THREE.DepthTexture(MAP, MAP);
  Object.assign(depthTexture, {
    compareFunction: THREE.LessEqualCompare,
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
  });
  const target = new THREE.WebGLRenderTarget(MAP, MAP, { depthTexture });
  // Materials are compiled against it before anything is held, so it has to exist.
  renderer.setRenderTarget(target);
  renderer.clear();
  renderer.setRenderTarget(null);
  shadowMap[0] = depthTexture;

  const camera = new THREE.OrthographicCamera();
  const mask = new THREE.Layers();
  mask.set(HAND_LAYER);
  // Its own list of what is held: drawing the rack for it would make three.js work out every lit shader twice a frame.
  const casters = createShadowCasters({ casts: mesh => mesh.layers.test(mask), side: () => THREE.DoubleSide });
  const render = (root: THREE.Object3D) => {
    casters.collect(root);
    const previous = renderer.getRenderTarget();
    renderer.setRenderTarget(target);
    renderer.render(casters.scene, camera);
    renderer.setRenderTarget(previous);
  };
  const corners: THREE.Vector3[] = [],
    box = new THREE.Box3(),
    middle = new THREE.Vector3(),
    corner = new THREE.Vector3();
  let outline: HeldOutline | null = null;

  return {
    hold(next) {
      outline = next;
      shared.handMiddle[0]!.w = 0;
      if (!outline) return;
      const { frame, width, height } = outline;
      const centre = corner.set(width / 2, -height / 2, 0).applyMatrix4(frame);
      shared.handMiddle[0]!.set(centre.x, centre.y, centre.z, width / 2);
      const across = corner.set(1, 0, 0).transformDirection(frame);
      shared.handAcross[0]!.set(across.x, across.y, across.z, height / 2);
      const up = corner.set(0, 1, 0).transformDirection(frame);
      shared.handUp[0]!.set(up.x, up.y, up.z, 0);
    },
    draw(scene, from) {
      if (!outline) return;
      const { frame, width, height } = outline;
      corners.length = 0;
      for (const x of [0, width])
        for (const y of [0, -height])
          for (const z of [-BEHIND_MM, BEFORE_MM]) {
            corners.push(new THREE.Vector3(x, y, z).applyMatrix4(frame));
          }
      box.setFromPoints(corners).getCenter(middle);
      camera.position.set(from.x, from.y, from.z).sub(middle).normalize().multiplyScalar(1000).add(middle);
      camera.lookAt(middle);
      camera.updateMatrixWorld();
      box.makeEmpty();
      for (const point of corners) box.expandByPoint(point.applyMatrix4(camera.matrixWorldInverse));
      Object.assign(camera, {
        left: box.min.x,
        right: box.max.x,
        top: box.max.y,
        bottom: box.min.y,
        near: -box.max.z - 10,
        far: -box.min.z + 10,
      });
      camera.updateProjectionMatrix();
      shared.handMatrix[0]!.copy(TO_MAP).multiply(camera.projectionMatrix).multiply(camera.matrixWorldInverse);
      render(scene);
    },
    async warmUp() {
      // What is held is a module's blank, which is alone of its shape, and its hardware, which is instanced.
      const shape = new THREE.BoxGeometry(),
        material = new THREE.MeshBasicMaterial(),
        samples = new THREE.Group();
      samples.add(new THREE.Mesh(shape, material), new THREE.InstancedMesh(shape, material, 1));
      for (const sample of samples.children) sample.layers.enable(HAND_LAYER);
      casters.collect(samples);
      renderer.setRenderTarget(target);
      const compiled = programsReady(renderer, casters.scene, camera);
      renderer.setRenderTarget(null);
      await compiled;
      await shaderBuilt(renderer.getContext() as WebGL2RenderingContext);
      render(samples);
      casters.collect(new THREE.Group());
      shape.dispose();
      material.dispose();
    },
    dispose() {
      shared.handMiddle[0]!.w = 0;
      target.dispose();
      casters.dispose();
    },
  };
}

THREE.ShaderLib.physical!.uniforms.handShadowMap = { value: shadowMap };
