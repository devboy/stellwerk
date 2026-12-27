import * as THREE from 'three';
import type { WorkspaceLayout } from '../workspaceLayout.ts';
import { KEEP_SEPARATE } from '../staticMerge.ts';
import { pierWashPoints, roomAnchor, roomForm } from './room.ts';
import { baked, disposeMeshes, mesh, shapedPiece, type SceneryPiece } from './sceneryParts.ts';
import { standard } from '../surfaceMaterial.ts';
import { studioShape } from '../view/deskStudio.ts';
import { lampHalo } from './halo.ts';
import { fading } from './roomFade.ts';

const STRIP = { width: 26 };
const STRIP_RADIANCE = 26;
/** Reflections are captured too coarsely for a 26 mm line, so they see its glow as a broad, dimmer band instead. */
const CAPTURE = { widening: 4, radiance: 20 };
const WARM = 0xffc58a;
export const DESK_LAMP = { base: 56, globe: 46, height: 203 };

export type StripLine = { x: number; y: number; minZ: number; maxZ: number };

/** The two ceiling LED lines; both the visible fixtures and the shadow-casting light sampling follow them. */
export function stripLines(layout: WorkspaceLayout): StripLine[] {
  const { room } = layout;
  return [-1, 1].map(side => ({
    x: (room.minX + room.maxX) / 2 + side * 880,
    y: room.ceilingY - 330,
    minZ: room.minZ + 260,
    maxZ: room.maxZ - 300,
  }));
}

export type Fixtures = SceneryPiece & { prepareCapture(active: boolean): void };

/** Everything in the room that glows: LED lines, pier washers and two warm lamps, with the light they give off. */
export function buildFixtures(layout: WorkspaceLayout): Fixtures {
  const object = new THREE.Group();
  object.name = 'studio-fixtures';
  const housing = standard({ color: 0x0b0b0c, roughness: 0.6 });
  const brass = standard({ color: 0xb08a4c, metalness: 1, roughness: 0.32 });
  const steel = standard({ color: 0x141516, metalness: 0.6, roughness: 0.45 });
  const led = new THREE.MeshBasicMaterial({ color: new THREE.Color(0xfffaf0).multiplyScalar(STRIP_RADIANCE) });
  const can = new THREE.MeshBasicMaterial({ color: new THREE.Color(0xffd6a0).multiplyScalar(18) });

  // The two lamps for everything in the room come first, as wallLamps.ts expects.
  const pool = new THREE.SpotLight(0xffffff, 2.1e7, 0, 0.78, 1, 2);
  // A narrow accent keeps the tall plant from sinking into the dark corner behind it.
  const accent = new THREE.SpotLight(0xffeedd, 5.2e6, 0, 0.42, 1, 2);
  object.add(pool, pool.target, accent, accent.target);

  const fixed = shapedPiece('room-lights', layout, {
    form: roomForm,
    anchor: roomAnchor,
    build: next => roomLights(next, { housing, led, can }),
  });
  object.add(fixed.object);

  const globe = new THREE.Group();
  const opal = standard(
    { color: 0x8a7d6c, roughness: 0.3, emissive: 0xffd3a0, emissiveIntensity: 1.35, side: THREE.DoubleSide },
    { glow: 'glass' },
  );
  globe.add(
    mesh(new THREE.CylinderGeometry(52, 56, 16, 40), brass, { position: [0, 8, 0] }),
    mesh(new THREE.CylinderGeometry(5, 5, 90, 16), brass, { position: [0, 60, 0] }),
    mesh(new THREE.CylinderGeometry(24, 18, 16, 28), brass, { position: [0, 110, 0] }),
    mesh(new THREE.SphereGeometry(DESK_LAMP.globe, 40, 28), opal, {
      name: 'desk-lamp-globe',
      position: [0, 157, 0],
      castShadow: false,
      receiveShadow: false,
    }),
  );
  const globeLight = new THREE.PointLight(WARM, 5e4, 0, 2);
  globeLight.position.set(0, 157, 0);
  globe.add(globeLight);

  const floorLampBody = new THREE.Group();
  floorLampBody.name = 'floor-lamp';
  const linen = standard(
    { color: 0x9a8b76, roughness: 0.95, emissive: 0xffcf9a, side: THREE.DoubleSide },
    { glow: 'fabric' },
  );
  floorLampBody.add(
    mesh(new THREE.CylinderGeometry(140, 145, 18, 48), steel, { position: [0, 9, 0] }),
    mesh(new THREE.CylinderGeometry(8, 8, 1240, 16), steel, { position: [0, 630, 0] }),
    mesh(new THREE.CylinderGeometry(110, 150, 210, 48, 1, true), linen, {
      name: 'lamp-shade',
      position: [0, 1310, 0],
      castShadow: false,
      receiveShadow: false,
    }),
    mesh(new THREE.TorusGeometry(150, 2, 6, 48).rotateX(Math.PI / 2), steel, { position: [0, 1205, 0] }),
    mesh(new THREE.TorusGeometry(110, 2, 6, 48).rotateX(Math.PI / 2), steel, { position: [0, 1415, 0] }),
  );
  const lampLight = new THREE.PointLight(WARM, 4.2e5, 0, 2);
  lampLight.position.set(0, 1310, 0);
  floorLampBody.add(lampLight);
  const halo = lampHalo(DESK_LAMP.globe);
  halo.position.y = 157;
  const deskLampBody = new THREE.Group();
  deskLampBody.add(baked(globe), halo);
  // The halo around it is light, which nothing is done with.
  globe.name = studioShape('lamp');
  object.add(deskLampBody, fading(floorLampBody, { sight: true }));

  const arrange = (next: WorkspaceLayout) => {
    const { room, floorY, rug, deskLamp, floorLamp, floorPlant } = next;
    pool.position.set((rug.minX + rug.maxX) / 2, room.ceilingY - 120, rug.maxZ + 500);
    pool.target.position.set((rug.minX + rug.maxX) / 2, floorY, rug.maxZ);
    accent.position.set(floorPlant.x + 420, room.ceilingY - 40, floorPlant.z + 1150);
    accent.target.position.set(floorPlant.x, floorY + 1000, floorPlant.z);
    fixed.arrange(next);
    deskLampBody.visible = !!deskLamp;
    if (deskLamp) deskLampBody.position.set(deskLamp.x, deskLamp.y, deskLamp.z);
    floorLampBody.position.set(floorLamp.x, floorY, floorLamp.z);
  };
  arrange(layout);

  return {
    object,
    arrange,
    dispose: () => disposeMeshes(object),
    prepareCapture(active) {
      object.traverse(child => {
        if (child.name === 'led-line' || child.name === 'led-drop') child.scale.x = active ? CAPTURE.widening : 1;
      });
      led.color.set(0xfffaf0).multiplyScalar(active ? CAPTURE.radiance : STRIP_RADIANCE);
    },
  };
}

/** What is fixed to the ceiling and the walls. */
function roomLights(
  layout: WorkspaceLayout,
  { housing, led, can }: { housing: THREE.Material; led: THREE.Material; can: THREE.Material },
): THREE.Group {
  const object = new THREE.Group();
  const { room, floorY } = layout;
  const glowing = (
    geometry: THREE.BufferGeometry,
    name: string,
    position: readonly [number, number, number],
    into: THREE.Object3D = object,
  ) => {
    const emitter = mesh(geometry, led, { name, position, castShadow: false, receiveShadow: false });
    emitter.userData[KEEP_SEPARATE] = true;
    into.add(emitter);
  };
  for (const line of stripLines(layout)) {
    const strip = new THREE.Group();
    const length = line.maxZ - line.minZ,
      z = (line.minZ + line.maxZ) / 2;
    // One-sided like the ceiling it hangs from, so that it never lies across the rack seen from above.
    strip.add(
      mesh(new THREE.PlaneGeometry(STRIP.width + 8, length).rotateX(Math.PI / 2), housing, {
        name: 'led-housing',
        position: [line.x, line.y + 1, z],
        castShadow: false,
      }),
    );
    glowing(new THREE.PlaneGeometry(STRIP.width, length).rotateX(Math.PI / 2), 'led-line', [line.x, line.y, z], strip);
    for (const end of [line.minZ + 200, line.maxZ - 200]) {
      strip.add(
        mesh(new THREE.CylinderGeometry(1.2, 1.2, room.ceilingY - line.y, 6), housing, {
          position: [line.x, (room.ceilingY + line.y) / 2, end],
          castShadow: false,
        }),
      );
    }
    object.add(strip);
    fading(strip, { sight: true });
  }

  // Behind the listener the lines fold down the wall. Upright panels mirror that wall, not the ceiling.
  for (const line of stripLines(layout))
    glowing(new THREE.PlaneGeometry(STRIP.width, 1500).rotateY(Math.PI), 'led-drop', [
      line.x,
      line.y - 760,
      room.maxZ - 24,
    ]);

  for (const { base, inward } of pierWashPoints(layout)) {
    const lamp = new THREE.SpotLight(0xffddb8, 5.5e6, 0, 0.62, 0.9, 2);
    lamp.position
      .copy(base)
      .addScaledVector(inward, 190)
      .setY(room.ceilingY - 30);
    lamp.target.position
      .copy(base)
      .addScaledVector(inward, 20)
      .setY(floorY + 500);
    const disc = mesh(new THREE.CircleGeometry(38, 24).rotateX(Math.PI / 2), can, {
      name: 'downlight',
      position: [lamp.position.x, room.ceilingY - 2, lamp.position.z],
      castShadow: false,
      receiveShadow: false,
    });
    object.add(lamp, lamp.target, disc);
  }

  // The lines' own spill on the back wall; it is what separates charcoal from black.
  for (const line of stripLines(layout)) {
    const spill = new THREE.SpotLight(0xffffff, 3.8e6, 0, 0.95, 1, 2);
    spill.position.set(line.x, line.y - 10, room.minZ + 1150);
    spill.target.position.set(line.x, floorY + 1000, room.minZ);
    object.add(spill, spill.target);
  }
  return object;
}
