import * as THREE from 'three';

/**
 * Soft darkening right where something rests on or stands in a surface, which the shadow maps are too coarse to show.
 * Its geometry says per vertex how dark it gets, in `shade` from 0 to 1.
 */
export type ContactShadows = {
  /** A round patch under a plug, in the XZ plane around its axis. `setStrength` fades it. */
  plug(): THREE.Mesh;
  setStrength(patch: THREE.Mesh, strength: number): void;
  /** Draws geometry of any shape in the same way. */
  patch(geometry: THREE.BufferGeometry): THREE.Mesh;
  /** So many patches under plugs with one call: each placed by its instance matrix, as dark as `strength` says. */
  plugs(count: number): { mesh: THREE.InstancedMesh; strength: THREE.InstancedBufferAttribute };
  dispose(): void;
};

/** Over everything solid, under the lines and lights of the interface. */
const ORDER = 40;
/** From the axis of a plug outward, how dark the panel around it is. */
const PLUG: readonly (readonly [radius: number, shade: number])[] = [
  [0.1, 0.6],
  [3.6, 0.6],
  [5.6, 0.26],
  [8.5, 0],
];

function plugPatch(): THREE.BufferGeometry {
  const geometry = new THREE.LatheGeometry(
    PLUG.map(([radius]) => new THREE.Vector2(radius, 0)),
    24,
  );
  const points = geometry.getAttribute('position');
  geometry.setAttribute(
    'shade',
    new THREE.BufferAttribute(
      Float32Array.from({ length: points.count }, (_, index) => PLUG[index % PLUG.length]![1]),
      1,
    ),
  );
  return geometry;
}

const VERTEX = /* glsl */ `
attribute float shade;
#ifdef USE_INSTANCING
  attribute float strength;
#else
  uniform float strength;
#endif
varying float vShade;
void main() {
  vShade = shade * strength;
  vec4 at = vec4( position, 1.0 );
  #ifdef USE_INSTANCING
    at = instanceMatrix * at;
  #endif
  gl_Position = projectionMatrix * modelViewMatrix * at;
}`;

export function createContactShadows(): ContactShadows {
  const strength = { value: 1 };
  const parameters: THREE.ShaderMaterialParameters = {
    vertexShader: VERTEX,
    fragmentShader: 'varying float vShade; void main() { gl_FragColor = vec4( 0.0, 0.0, 0.0, vShade ); }',
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    toneMapped: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -2,
  };
  const material = new THREE.ShaderMaterial({ ...parameters, uniforms: { strength } });
  // three.js works out the shader again whenever one material goes from single meshes to instances.
  const instanced = new THREE.ShaderMaterial(parameters);
  const disc = plugPatch();
  const named = <Mesh extends THREE.Mesh>(mesh: Mesh) => {
    mesh.name = 'contact-shadow';
    mesh.renderOrder = ORDER;
    return mesh;
  };
  const patch = (geometry: THREE.BufferGeometry) => {
    const mesh = named(new THREE.Mesh(geometry, material));
    mesh.userData.strength = 1;
    // One material draws them all, each at its own strength.
    mesh.onBeforeRender = () => {
      strength.value = mesh.userData.strength as number;
      material.uniformsNeedUpdate = true;
    };
    return mesh;
  };
  return {
    patch,
    plug: () => patch(disc),
    plugs(count) {
      const geometry = disc.clone(),
        own = new THREE.InstancedBufferAttribute(new Float32Array(count), 1).setUsage(THREE.DynamicDrawUsage);
      geometry.setAttribute('strength', own);
      return { mesh: named(new THREE.InstancedMesh(geometry, instanced, count)), strength: own };
    },
    setStrength(mesh, value) {
      mesh.userData.strength = value;
      mesh.visible = value > 0.01;
    },
    dispose() {
      disc.dispose();
      material.dispose();
      instanced.dispose();
    },
  };
}
