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

export function createContactShadows(): ContactShadows {
  const strength = { value: 1 };
  const material = new THREE.ShaderMaterial({
    uniforms: { strength },
    vertexShader:
      'attribute float shade; varying float vShade; void main() { vShade = shade; gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 ); }',
    fragmentShader:
      'uniform float strength; varying float vShade; void main() { gl_FragColor = vec4( 0.0, 0.0, 0.0, vShade * strength ); }',
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    toneMapped: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -2,
  });
  const disc = plugPatch();
  const patch = (geometry: THREE.BufferGeometry) => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = 'contact-shadow';
    mesh.renderOrder = ORDER;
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
    setStrength(mesh, value) {
      mesh.userData.strength = value;
      mesh.visible = value > 0.01;
    },
    dispose() {
      disc.dispose();
      material.dispose();
    },
  };
}
