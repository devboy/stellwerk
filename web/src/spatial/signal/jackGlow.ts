import * as THREE from 'three';

/** Light that a stream throws onto the panel around the jacks it runs between. */
export type JackGlow = {
  object: THREE.Object3D;
  /** How many jacks there are to light. */
  resize(count: number): void;
  place(index: number, position: THREE.Vector3, turn: THREE.Quaternion): void;
  light(index: number, color: THREE.Color, strength: number): void;
  /** How far the panel reaches around a jack: to the left, right, bottom and top. No light falls beyond it. */
  within(index: number, left: number, right: number, bottom: number, top: number): void;
  /** Shows what was set since the last time. */
  commit(): void;
  /** The same kind of mesh, for shaders to be built ahead of time. */
  sample(): THREE.Mesh;
  dispose(): void;
};

const RADIUS_MM = 21,
  ABOVE_PANEL_MM = 0.5,
  STRENGTH = 0.15;

export function createJackGlow(): JackGlow {
  const geometry = new THREE.PlaneGeometry(RADIUS_MM * 2, RADIUS_MM * 2);
  let panels = new THREE.InstancedBufferAttribute(new Float32Array(0), 4);
  const material = new THREE.ShaderMaterial({
    vertexShader: `attribute vec4 panel; varying vec2 vPlace; varying vec3 vLight; varying vec4 vPanel;
      void main() { vPlace = uv * 2.0 - 1.0; vPanel = panel / ${RADIUS_MM}.0; vLight = instanceColor; gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4( position, 1.0 ); }`,
    fragmentShader: `varying vec2 vPlace; varying vec3 vLight; varying vec4 vPanel;
      void main() {
        if ( vPlace.x < - vPanel.x || vPlace.x > vPanel.y || vPlace.y < - vPanel.z || vPlace.y > vPanel.w ) discard;
        float away = min( 1.0, length( vPlace ) ); gl_FragColor = vec4( vLight * pow( 1.0 - away, 2.4 ), 1.0 ); }`,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
  });
  const object = new THREE.Group();
  object.name = 'jack-glow';
  let mesh: THREE.InstancedMesh | null = null;
  const matrix = new THREE.Matrix4(),
    out = new THREE.Vector3(),
    at = new THREE.Vector3(),
    whole = new THREE.Vector3(1, 1, 1),
    shade = new THREE.Color();
  const glowing = (count: number) => {
    const made = new THREE.InstancedMesh(geometry, material, count);
    made.setColorAt(0, shade);
    return made;
  };
  const clear = () => {
    mesh?.removeFromParent();
    mesh?.dispose();
    mesh = null;
  };
  return {
    object,
    resize(count) {
      if (mesh?.count === count) return;
      clear();
      if (!count) return;
      geometry.setAttribute('panel', (panels = new THREE.InstancedBufferAttribute(new Float32Array(count * 4), 4)));
      mesh = glowing(count);
      mesh.frustumCulled = false;
      mesh.renderOrder = 60;
      object.add(mesh);
    },
    within(index, left, right, bottom, top) {
      panels.setXYZW(index, left, right, bottom, top);
      panels.needsUpdate = true;
    },
    place(index, position, turn) {
      at.copy(position).addScaledVector(out.set(0, 0, 1).applyQuaternion(turn), ABOVE_PANEL_MM - SEAT_ABOVE_PANEL_MM);
      mesh?.setMatrixAt(index, matrix.compose(at, turn, whole));
      if (mesh) mesh.instanceMatrix.needsUpdate = true;
    },
    light(index, color, strength) {
      mesh?.setColorAt(index, shade.copy(color).multiplyScalar(strength * STRENGTH));
    },
    commit() {
      if (mesh) mesh.instanceColor!.needsUpdate = true;
    },
    sample: () => glowing(1),
    dispose() {
      clear();
      geometry.dispose();
      material.dispose();
    },
  };
}

/** Plugs sit on the nut of a jack, not on the panel. */
const SEAT_ABOVE_PANEL_MM = 1.9;
