import * as THREE from 'three';
import { areaLight, FIRST_LAYER, LAYER_COUNT, LAYERS, type AreaSource } from './areaLighting.ts';
import { stripLines, type StripLine } from './scenery/fixtures.ts';
import type { ShadowLayers } from './shadowLayers.ts';
import type { Bounds3, Point3, WorkspaceLayout } from './workspaceLayout.ts';

/** Somewhere else for the key light and what it is to light there; `part` is how far it has got, from 0 to 1. */
export type KeyPlace = {
  from: THREE.Vector3;
  onto: THREE.Vector3;
  part: number;
  /** How bright and how large it is there, compared with its own place. */ strength?: number;
  size?: number;
};

/**
 * What the sources are aimed at. The lamps are made for one thing, at `own`, and stay on it however much comes to stand
 * beside it; `added` is what else takes part of the desk, and `middle` the middle of all of it, which shadows cover.
 */
export type Lit = { own: Bounds3; added: Bounds3 | null; middle: Point3 };

/**
 * The three broad sources that light the rack, and the shadows they cast. Nothing here knows the camera: shadows are
 * drawn when something in the room moves, and stay as they are otherwise.
 */
export type RackLighting = {
  /** Moves the sources to suit this room and what stands in it. Every shadow is out of date then. */
  arrange(layout: WorkspaceLayout, lit: Lit): void;
  setNeutral(neutral: boolean): void;
  /** Takes the key light part of the way from the rack to something else it should light. Null for its own place. A light that moves puts every shadow out of date. */
  lead(key: KeyPlace | null): void;
  /** Every shadow is out of date. `update` redraws them within a few frames. */
  markStale(): void;
  /** Redraws some of the shadows that are out of date. Returns whether others still are. */
  update(): boolean;
};

const KEY = { irradiance: 3.7, angle: 0.56, penumbra: 0.4, spread: 85, bias: -0.00004 };
/** Within this half angle of where it points, the key light falls in full or nearly. */
export const KEY_WHOLE_RAD = KEY.angle * (1 - KEY.penumbra / 4);
const OVERHEAD = { irradiance: 0.4, color: 0xfffaf4, angle: 1, bias: -0.0001 };
const AMBIENT = {
  irradiance: 0.7,
  neutralIrradiance: 1.5,
  color: 0xf2f5fa,
  reach: 1750,
  distance: 3200,
  bias: -0.0002,
};
const LAYERS_PER_FRAME = 4;
/** How far beside and behind what was added the key light still lights alike. */
const AROUND_ADDED = 250;
/** One full rack casts fewer shadows than this. With more, half as many layers a frame keep movements smooth, and shadows trail a little longer. */
const MORE_THAN_A_RACK = 900;

/** Low-discrepancy pair in [0, 1). Any run of consecutive ones covers the square evenly. */
function sequence(index: number): [number, number] {
  return [(0.5 + index * 0.7548776662466927) % 1, (0.5 + index * 0.5698402909980532) % 1];
}

const setColor = (target: THREE.Vector4, { r, g, b }: THREE.Color) => target.set(r, g, b, 1);

/** Layers in the order they are redrawn, with every source spread evenly over it. */
const ORDER = (Object.keys(LAYERS) as AreaSource[])
  .flatMap(source =>
    Array.from({ length: LAYERS[source] }, (_, index) => ({
      source,
      layer: FIRST_LAYER[source] + index,
      at: (index + 0.5) / LAYERS[source],
    })),
  )
  .sort((a, b) => a.at - b.at);

export function createRackLighting(layout: WorkspaceLayout, lit: Lit, shadows: ShadowLayers): RackLighting {
  const focus = new THREE.Vector3(),
    middle = new THREE.Vector3(),
    keyHome = new THREE.Vector3(),
    overheadTarget = new THREE.Vector3();
  let lines: StripLine[] = [];
  const spot = (angle: number, near: number, far: number) =>
    new THREE.PerspectiveCamera(THREE.MathUtils.radToDeg(angle * 2), 1, near, far);
  const { reach } = AMBIENT;
  const cameras = {
    key: spot(KEY.angle, 500, 5200),
    overhead: spot(OVERHEAD.angle, 300, 4600),
    ambient: new THREE.OrthographicCamera(-reach, reach, reach, -reach, 100, 6500),
  };
  const biases: Record<AreaSource, number> = { key: KEY.bias, overhead: OVERHEAD.bias, ambient: AMBIENT.bias };

  const keyAt = new THREE.Vector3(),
    keyOnto = new THREE.Vector3(),
    toward = new THREE.Vector3();
  let even = 0,
    strength = 1,
    size = 1,
    led: KeyPlace | null = null;
  const lightKey = () => {
    const part = led?.part ?? 0;
    keyAt.lerpVectors(keyHome, led?.from ?? keyHome, part);
    keyOnto.lerpVectors(focus, led?.onto ?? focus, part);
    strength = THREE.MathUtils.lerp(1, led?.strength ?? 1, part);
    size = THREE.MathUtils.lerp(1, led?.size ?? 1, part);
    toward.subVectors(keyAt, keyOnto).normalize();
    areaLight.key[0]!.set(keyAt.x, keyAt.y, keyAt.z, KEY.irradiance * strength * keyAt.distanceToSquared(keyOnto));
    areaLight.keyCone[0]!.set(toward.x, toward.y, toward.z, Math.cos(KEY.angle));
    // Somewhere else it lights one thing, as a lamp does.
    areaLight.keyEven[0]!.set(keyAt.x - keyOnto.x, keyAt.y - keyOnto.y, keyAt.z - keyOnto.z, even * (1 - part));
  };
  let next = 0,
    stale = LAYER_COUNT,
    /** The key lamp has moved since its shadows were last drawn. */
    swung = false,
    nextOfKey = 0;
  const ofKey = ORDER.filter(({ source }) => source === 'key');
  const arrange = (layout: WorkspaceLayout, { own, added, middle: of }: Lit) => {
    const { floorY, room } = layout;
    stale = LAYER_COUNT;
    focus.set((own.min.x + own.max.x) / 2, (own.min.y + own.max.y) / 2, (own.min.z + own.max.z) / 2);
    middle.set(of.x, of.y, of.z);
    lines = stripLines(layout);
    even = added ? 1 : 0;
    areaLight.keyOwn[0]!.set(own.min.x, own.min.z, own.max.x, own.max.z);
    if (added)
      areaLight.keyAdded[0]!.set(
        added.min.x - AROUND_ADDED,
        added.min.z - AROUND_ADDED,
        added.max.x + AROUND_ADDED,
        added.max.z + AROUND_ADDED,
      );
    keyHome.set(focus.x - 1650, room.ceilingY - 200, focus.z + 1000);
    overheadTarget.set(focus.x, floorY, focus.z + 350);
    lightKey();
    areaLight.overheadTarget[0]!.set(...overheadTarget.toArray(), Math.cos(KEY.angle * (1 - KEY.penumbra)));
  };
  arrange(layout, lit);
  setColor(areaLight.overheadColor[0]!, new THREE.Color(OVERHEAD.color));

  const place: Record<AreaSource, (index: number, camera: THREE.Camera, sample: THREE.Vector4) => void> = {
    key(index, camera) {
      const [u, v] = sequence(index);
      camera.position
        .set((u - 0.5) * 2, v - 0.5, v - 0.5)
        .multiplyScalar(KEY.spread * size)
        .add(keyAt);
      camera.lookAt(led ? keyOnto : middle);
    },
    overhead(index, camera, sample) {
      const [u] = sequence(index),
        line = lines[index % lines.length]!;
      camera.position.set(line.x, line.y - 20, line.minZ + (line.maxZ - line.minZ) * (0.3 + 0.6 * u));
      camera.lookAt(overheadTarget);
      sample.set(...camera.position.toArray(), OVERHEAD.irradiance * camera.position.distanceToSquared(focus));
    },
    // Cosine-weighted directions over the upper hemisphere: averaged, they are ambient light with true occlusion.
    ambient(index, camera, sample) {
      const [u, v] = sequence(index),
        radius = Math.sqrt(u) * 0.97,
        angle = v * Math.PI * 2;
      const direction = new THREE.Vector3(
        Math.cos(angle) * radius,
        Math.sqrt(1 - radius * radius),
        Math.sin(angle) * radius,
      );
      camera.position.copy(direction).multiplyScalar(AMBIENT.distance).add(middle);
      camera.lookAt(middle);
      sample.set(...direction.toArray(), 0);
    },
  };

  const draw = ({ source, layer }: (typeof ORDER)[number]) => {
    place[source](layer - FIRST_LAYER[source], cameras[source], areaLight.samples[layer]!);
    shadows.render(layer, cameras[source], biases[source], areaLight.matrices[layer]!);
  };
  const drawNext = () => {
    draw(ORDER[next]!);
    next = (next + 1) % ORDER.length;
  };

  const setNeutral = (neutral: boolean) => {
    const color = new THREE.Color(AMBIENT.color).multiplyScalar(
      neutral ? AMBIENT.neutralIrradiance : AMBIENT.irradiance,
    );
    setColor(areaLight.ambientColor[0]!, color);
  };
  setNeutral(false);
  return {
    arrange,
    setNeutral,
    lead(key) {
      const fromBefore = keyAt.clone(),
        ontoBefore = keyOnto.clone(),
        sizeBefore = size;
      led = key;
      lightKey();
      if (size === sizeBefore && keyAt.equals(fromBefore) && keyOnto.equals(ontoBefore)) return;
      stale = LAYER_COUNT;
      swung = true;
    },
    markStale() {
      stale = LAYER_COUNT;
    },
    update() {
      const most = shadows.casting() > MORE_THAN_A_RACK ? LAYERS_PER_FRAME / 2 : LAYERS_PER_FRAME;
      // While the key lamp moves, all of a frame goes to its own shadows: left behind, they would be those of a lamp
      // somewhere else, and what turns away from it would darken and brighten by turns.
      if (swung) {
        // Half of its layers, also with many casters: with fewer the oldest are too far behind.
        for (let left = ofKey.length / 2; left > 0; left -= 1, nextOfKey = (nextOfKey + 1) % ofKey.length)
          draw(ofKey[nextOfKey]!);
        swung = false;
        return true;
      }
      for (let left = most; stale > 0 && left > 0; left -= 1, stale -= 1) drawNext();
      return stale > 0;
    },
  };
}
