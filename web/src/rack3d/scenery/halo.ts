import * as THREE from 'three';
import { ADDS_LIGHT } from '../displayRange.ts';

/** How far the light in the air reaches around a lamp of radius 1, and how strong it is right at the glass. */
const REACH = 3.1,
  STRENGTH = 0.11;

/** The faint warm light in the air around a glowing sphere, on a disc that always faces whoever looks. */
export function lampHalo(radius: number): THREE.Mesh {
  const geometry = new THREE.RingGeometry(radius * 0.9, radius * REACH, 64, 20);
  const position = geometry.getAttribute('position'),
    color = new Float32Array(position.count * 3),
    warm = new THREE.Color(0xffc58a);
  for (let index = 0; index < position.count; index += 1) {
    const out = THREE.MathUtils.clamp(
      (Math.hypot(position.getX(index), position.getY(index)) / radius - 1) / (REACH - 1),
      0,
      1,
    );
    warm
      .clone()
      .multiplyScalar(STRENGTH * (1 - out) ** 2.4)
      .toArray(color, index * 3);
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(color, 3));
  const material = new THREE.MeshBasicMaterial({
    vertexColors: true,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  material.onBeforeCompile = shader => {
    shader.fragmentShader = ADDS_LIGHT + shader.fragmentShader;
  };
  const halo = new THREE.Mesh(geometry, material);
  halo.name = 'lamp-halo';
  halo.onBeforeRender = (_renderer, _scene, camera) => {
    halo.quaternion.copy(camera.quaternion);
    halo.updateMatrixWorld();
  };
  return halo;
}
