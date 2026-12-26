import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { standingHeight, type WorkspaceLayout } from '../workspaceLayout.ts';
import { disposeMeshes, mesh, type SceneryPiece } from './sceneryParts.ts';
import { createMonitorFinishes, powerLight, slot, tweeter, woofer, type MonitorFinishes } from './monitorParts.ts';
import { buildSubwoofer } from './subwoofer.ts';
import { SUBWOOFER } from '../../model/desk/decor.ts';
import { fading } from './roomFade.ts';

/** The cabinet of a six-inch nearfield, by its maker's data sheet. */
export const SPEAKER = { width: 263, height: 368, depth: 246 };
const { width: WIDTH, height: HEIGHT, depth: DEPTH } = SPEAKER;
export const TWEETER_Y = 298;
const WOOFER = { y: 160, radius: 82 };
const PORT = { y: 40, width: 140, height: 20 };
/** How far the front falls back at its sides, and how round the edges are. */
const CURVE = 26,
  CORNER = 30,
  EDGE = 14;

/** Where the curved front of a speaker is, this far from its middle: depth from its centre, and how it is turned there. */
export function speakerFront(x: number): { z: number; turn: number } {
  const half = WIDTH / 2;
  return { z: DEPTH / 2 - CURVE * (x / half) ** 2, turn: Math.atan((2 * CURVE * x) / half ** 2) };
}
const curve = (x: number) => DEPTH / 2 - speakerFront(x).z;

/** The height of the middle of a speaker whose tweeter is at this one. */
export const speakerMiddle = (tweeterY: number) => tweeterY - TWEETER_Y + HEIGHT / 2;

/** The cabinet seen from above is flat behind and bulges in front; drawn out to its height with rounded edges. */
function cabinet(): THREE.BufferGeometry {
  const half = WIDTH / 2 - EDGE,
    back = -DEPTH / 2 + EDGE,
    front = (x: number) => speakerFront(x).z - EDGE;
  const outline = new THREE.Shape();
  // The shape's y runs toward the back, as turning it upright undoes.
  outline.moveTo(-half + CORNER, -back);
  outline.lineTo(half - CORNER, -back);
  outline.quadraticCurveTo(half, -back, half, -back - CORNER);
  outline.lineTo(half, -front(half) + CORNER);
  outline.quadraticCurveTo(half, -front(half), half - CORNER, -front(half - CORNER));
  for (let step = 1; step <= 16; step += 1) {
    const x = (half - CORNER) * (1 - step / 8);
    outline.lineTo(x, -front(x));
  }
  outline.quadraticCurveTo(-half, -front(half), -half, -front(half) + CORNER);
  outline.lineTo(-half, -back - CORNER);
  outline.quadraticCurveTo(-half, -back, -half + CORNER, -back);
  return new THREE.ExtrudeGeometry(outline, {
    depth: HEIGHT - EDGE * 2,
    bevelEnabled: true,
    bevelSize: EDGE,
    bevelThickness: EDGE,
    bevelSegments: 4,
    curveSegments: 6,
  })
    .rotateX(-Math.PI / 2)
    .translate(0, EDGE, 0);
}

function buildSpeaker(finishes: MonitorFinishes) {
  const speaker = new THREE.Group();
  speaker.name = 'studio-speaker';
  const low = woofer(finishes, WOOFER.radius, curve),
    high = tweeter(finishes, 40, curve),
    port = slot(finishes, PORT.width, PORT.height, curve);
  low.position.set(0, WOOFER.y, DEPTH / 2);
  high.position.set(0, TWEETER_Y, DEPTH / 2);
  port.position.set(0, PORT.y, DEPTH / 2);
  speaker.add(
    mesh(cabinet(), finishes.shell, { name: 'speaker-cabinet' }),
    low,
    high,
    port,
    powerLight(finishes, curve, 62, TWEETER_Y, DEPTH / 2),
  );
  return speaker;
}

function buildStand(finishes: MonitorFinishes, height: number) {
  const stand = new THREE.Group();
  stand.name = 'speaker-stand';
  stand.add(
    mesh(new RoundedBoxGeometry(280, 12, 300, 3, 4), finishes.shell, { position: [0, 6, 0] }),
    mesh(new RoundedBoxGeometry(70, height - 20, 90, 3, 8), finishes.shell, { position: [0, height / 2, -20] }),
    mesh(new RoundedBoxGeometry(220, 8, 210, 3, 3), finishes.shell, { position: [0, height - 7, 0] }),
    mesh(new RoundedBoxGeometry(210, 3, 200, 1, 1), finishes.rubber, { position: [0, height - 1.5, 0] }),
  );
  return stand;
}

/** The monitors on pedestals, tweeters at ear height and toed in to the listener, and their subwoofer. */
export type Speakers = SceneryPiece & {
  /** Which of the two are faded out of the picture, left first. */
  gone(): boolean[];
};

export function buildSpeakers(layout: WorkspaceLayout): Speakers {
  const object = new THREE.Group();
  object.name = 'studio-speakers';
  const finishes = createMonitorFinishes();
  const assemblies = layout.speakers.map(({ x, z, tweeterY }) => {
    const foot = standingHeight(layout, x, z);
    const base = tweeterY - TWEETER_Y;
    const assembly = new THREE.Group();
    const speaker = buildSpeaker(finishes);
    speaker.position.y = base - foot;
    assembly.add(buildStand(finishes, base - foot), speaker);
    object.add(fading(assembly, { sight: true }));
    return assembly;
  });
  const sub = fading(buildSubwoofer(finishes), { sight: true });
  object.add(sub);
  // Wherever they go they stand behind the rug, so their pedestals keep their height.
  const arrange = (next: WorkspaceLayout) => {
    next.speakers.forEach(({ x, z, yaw }, index) => {
      assemblies[index]!.position.set(x, standingHeight(next, x, z), z);
      assemblies[index]!.rotation.y = yaw;
    });
    const { x, z } = next.subwoofer;
    // Its front may reach onto the rug, which it then stands on.
    sub.position.set(x, standingHeight(next, x, z + SUBWOOFER.depth / 2), z);
  };
  arrange(layout);
  return {
    object,
    arrange,
    dispose: () => disposeMeshes(object),
    gone: () => assemblies.map(({ userData }) => userData.opacity < 0.5),
  };
}

/** How small the pair is that stands for the speakers where signals end, and how far apart its two are. */
const PAIR = { scale: 0.5, apart: 30 };

/** The two speakers once more, small and close together, each with its jack where `jack` says on a speaker's own front. */
export function buildSpeakerPair(jack: { x: number; y: number }) {
  const object = new THREE.Group();
  object.name = 'speaker-pair';
  const finishes = createMonitorFinishes();
  const offset = ((WIDTH + PAIR.apart / PAIR.scale) / 2) * PAIR.scale;
  const front = speakerFront(jack.x).z * PAIR.scale;
  const jacks = [-1, 1].map(side => {
    const speaker = buildSpeaker(finishes);
    speaker.scale.setScalar(PAIR.scale);
    speaker.position.x = side * offset;
    const at = new THREE.Vector3(side * offset + jack.x * PAIR.scale, jack.y * PAIR.scale, front + 2);
    const socket = mesh(new THREE.TorusGeometry(4, 1.6, 10, 24), finishes.rubber, { position: at.toArray() });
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
