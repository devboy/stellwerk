import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { standingHeight, type WorkspaceLayout } from '../workspaceLayout.ts';
import { baked, disposeMeshes, mesh, type SceneryPiece } from './sceneryParts.ts';
import { standard } from '../surfaceMaterial.ts';

export const SPEAKER = { width: 220, height: 350, depth: 280 };
const { width: WIDTH, height: HEIGHT, depth: DEPTH } = SPEAKER;
const BAFFLE = 34;
export const TWEETER_Y = 262;
const TWEETER = { y: TWEETER_Y, radius: 63 };
const WOOFER = { y: 122, radius: 80 };
const PORT = { y: 24, width: 120, height: 17 };

type Finishes = ReturnType<typeof createFinishes>;

function createFinishes() {
  return {
    cabinet: standard({ color: 0x232527, roughness: 0.55, metalness: 0.05 }),
    waveguide: standard({ color: 0x191b1c, roughness: 0.42, metalness: 0.1, side: THREE.DoubleSide }),
    dome: standard({ color: 0x9a9da0, roughness: 0.24, metalness: 1 }),
    rubber: standard({ color: 0x0e0f10, roughness: 0.58 }),
    cone: standard({ color: 0x2c2f31, roughness: 0.66, metalness: 0.15, side: THREE.DoubleSide }),
    trim: standard({ color: 0x55595c, roughness: 0.34, metalness: 0.9 }),
    dark: standard({ color: 0x050505, roughness: 0.9 }),
    steel: standard({ color: 0x141617, roughness: 0.5, metalness: 0.5 }),
    led: new THREE.MeshBasicMaterial({ color: new THREE.Color(1.6, 2.6, 3) }),
  };
}

function roundedRect(
  shape: THREE.Shape | THREE.Path,
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number,
) {
  shape.moveTo(x + radius, y);
  shape.lineTo(x + width - radius, y);
  shape.absarc(x + width - radius, y + radius, radius, -Math.PI / 2, 0, false);
  shape.lineTo(x + width, y + height - radius);
  shape.absarc(x + width - radius, y + height - radius, radius, 0, Math.PI / 2, false);
  shape.lineTo(x + radius, y + height);
  shape.absarc(x + radius, y + height - radius, radius, Math.PI / 2, Math.PI, false);
  shape.lineTo(x, y + radius);
  shape.absarc(x + radius, y + radius, radius, Math.PI, Math.PI * 1.5, false);
}

function baffleGeometry() {
  const bevel = 5;
  const outline = new THREE.Shape();
  roundedRect(outline, -WIDTH / 2 + bevel, bevel, WIDTH - bevel * 2, HEIGHT - bevel * 2, 12);
  for (const driver of [TWEETER, WOOFER]) {
    const hole = new THREE.Path();
    hole.absarc(0, driver.y, driver.radius + bevel * 0.4, 0, Math.PI * 2, true);
    outline.holes.push(hole);
  }
  const port = new THREE.Path();
  roundedRect(port, -PORT.width / 2, PORT.y - PORT.height / 2, PORT.width, PORT.height, PORT.height / 2 - 0.5);
  outline.holes.push(port);
  return new THREE.ExtrudeGeometry(outline, {
    depth: BAFFLE - bevel * 2,
    bevelEnabled: true,
    bevelSize: bevel,
    bevelThickness: bevel,
    bevelSegments: 4,
    curveSegments: 40,
  }).translate(0, 0, bevel);
}

/** Profile in radius/depth, turned around the driver axis with +Z toward the listener. */
function dish(profile: readonly (readonly [number, number])[], segments = 56) {
  const curve = new THREE.SplineCurve(profile.map(([radius, depth]) => new THREE.Vector2(radius, depth)));
  return new THREE.LatheGeometry(curve.getPoints(profile.length * 5), segments).rotateX(Math.PI / 2);
}

function buildSpeaker(finishes: Finishes) {
  const speaker = new THREE.Group();
  speaker.name = 'studio-speaker';
  const front = DEPTH / 2;
  const body = mesh(new RoundedBoxGeometry(WIDTH, HEIGHT, DEPTH - BAFFLE, 4, 11), finishes.cabinet, {
    name: 'speaker-cabinet',
    position: [0, HEIGHT / 2, -BAFFLE / 2],
  });
  const baffle = mesh(baffleGeometry(), finishes.cabinet, { name: 'speaker-baffle', position: [0, 0, front - BAFFLE] });
  speaker.add(body, baffle);

  const tweeter = new THREE.Group();
  tweeter.position.set(0, TWEETER.y, front);
  tweeter.add(
    mesh(
      dish([
        [TWEETER.radius + 1, -2],
        [54, -5],
        [38, -12],
        [24, -20],
        [15, -25],
      ]),
      finishes.waveguide,
      { name: 'speaker-waveguide' },
    ),
    mesh(
      new THREE.SphereGeometry(15, 28, 10, 0, Math.PI * 2, 0, Math.PI * 0.42).rotateX(Math.PI / 2).translate(0, 0, -30),
      finishes.dome,
      { name: 'speaker-tweeter' },
    ),
    mesh(new THREE.TorusGeometry(14.5, 1.6, 10, 40).translate(0, 0, -25), finishes.rubber),
  );
  const woofer = new THREE.Group();
  woofer.position.set(0, WOOFER.y, front);
  woofer.add(
    mesh(new THREE.TorusGeometry(WOOFER.radius - 3, 3.4, 12, 72).scale(1, 1, 0.7).translate(0, 0, -2), finishes.trim, {
      name: 'speaker-frame',
    }),
    mesh(new THREE.TorusGeometry(WOOFER.radius - 13, 7.2, 14, 72).translate(0, 0, -6), finishes.rubber, {
      name: 'speaker-surround',
    }),
    mesh(
      dish([
        [WOOFER.radius - 18, -6],
        [50, -13],
        [36, -22],
        [22, -30],
      ]),
      finishes.cone,
      { name: 'speaker-cone' },
    ),
    mesh(
      new THREE.SphereGeometry(30, 32, 10, 0, Math.PI * 2, 0, Math.PI * 0.27).rotateX(Math.PI / 2).translate(0, 0, -48),
      finishes.cone,
      { name: 'speaker-dust-cap' },
    ),
  );
  speaker.add(
    tweeter,
    woofer,
    mesh(new THREE.PlaneGeometry(PORT.width + 8, PORT.height + 8), finishes.dark, {
      position: [0, PORT.y, front - BAFFLE + 1.5],
      castShadow: false,
    }),
    mesh(new THREE.CircleGeometry(1.7, 16), finishes.led, {
      name: 'speaker-led',
      position: [84, 24, front + 0.2],
      castShadow: false,
    }),
  );
  return speaker;
}

function buildStand(finishes: Finishes, height: number) {
  const stand = new THREE.Group();
  stand.name = 'speaker-stand';
  stand.add(
    mesh(new RoundedBoxGeometry(250, 12, 300, 3, 4), finishes.steel, { position: [0, 6, 0] }),
    mesh(new RoundedBoxGeometry(70, height - 20, 90, 3, 8), finishes.steel, { position: [0, height / 2, -20] }),
    mesh(new RoundedBoxGeometry(200, 8, 240, 3, 3), finishes.steel, { position: [0, height - 7, 0] }),
    mesh(new RoundedBoxGeometry(190, 3, 230, 1, 1), finishes.rubber, { position: [0, height - 1.5, 0] }),
  );
  return stand;
}

/** A pair of two-way nearfields on pedestals, tweeters at ear height, toed in to the listener. */
export function buildSpeakers(layout: WorkspaceLayout): SceneryPiece {
  const object = new THREE.Group();
  object.name = 'studio-speakers';
  const finishes = createFinishes();
  const assemblies = layout.speakers.map(({ x, z, tweeterY }) => {
    const foot = standingHeight(layout, x, z);
    const base = tweeterY - TWEETER.y;
    const assembly = new THREE.Group();
    const speaker = buildSpeaker(finishes);
    speaker.position.y = base - foot;
    assembly.add(buildStand(finishes, base - foot), speaker);
    object.add(baked(assembly));
    return assembly;
  });
  // Wherever they go they stand behind the rug, so their pedestals keep their height.
  const arrange = (next: WorkspaceLayout) =>
    next.speakers.forEach(({ x, z, yaw }, index) => {
      assemblies[index]!.position.set(x, standingHeight(next, x, z), z);
      assemblies[index]!.rotation.y = yaw;
    });
  arrange(layout);
  return { object, arrange, dispose: () => disposeMeshes(object) };
}

/** How small the pair is that stands for the speakers where signals end, and how far apart its two are. */
const PAIR = { scale: 0.5, apart: 30 };

/** The two speakers once more, small and close together, each with its jack where `jack` says on a speaker's own front. */
export function buildSpeakerPair(jack: { x: number; y: number }) {
  const object = new THREE.Group();
  object.name = 'speaker-pair';
  const finishes = createFinishes();
  const offset = ((WIDTH + PAIR.apart / PAIR.scale) / 2) * PAIR.scale;
  const front = (DEPTH / 2) * PAIR.scale;
  const jacks = [-1, 1].map(side => {
    const speaker = buildSpeaker(finishes);
    speaker.scale.setScalar(PAIR.scale);
    speaker.position.x = side * offset;
    const at = new THREE.Vector3(side * offset + jack.x * PAIR.scale, jack.y * PAIR.scale, front + 2);
    const socket = mesh(new THREE.TorusGeometry(4, 1.6, 10, 24), finishes.trim, { position: at.toArray() });
    object.add(speaker, socket);
    return at;
  });
  return {
    object,
    width: offset * 2 + WIDTH * PAIR.scale,
    height: HEIGHT * PAIR.scale,
    front,
    /** Where the jacks are, left first, in the space of the object. */
    jacks,
    dispose: () => disposeMeshes(object),
  };
}
