import * as THREE from 'three';
import { HP_MM, type Case } from '../../generated/contracts.ts';
import { BOX, DECK_BANK } from '../../model/skiffCase.ts';
import type { BankMount, CabinetOutline, CaseBody } from '../cabinet.ts';
import type { ProfilePoint } from '../cabinetProfile.ts';
import { millimetreUVs } from '../scenery/sceneryParts.ts';
import { standard } from '../surfaceMaterial.ts';
import { board, type Build } from './boards.ts';
import { createFittings, type Fittings } from './fittings.ts';
import { foot, type FlightFinishes } from './flightParts.ts';
import { CAVITY_CLEAR_MM, type CaseKit } from './kit.ts';
import { cheekGeometry } from './lakeCheek.ts';
import { screw } from './lakeParts.ts';
import { laminateGrain } from './laminate.ts';

/**
 * The skiff: a low tray of black sheet metal between two wooden end cheeks, on rubber feet, with a small power inlet
 * and switch at the back. A raised one rests its back on two wedges.
 */

/** The floor of the tray. */
const SHEET_MM = 3;
/** How far the corners of a cheek are cut back. */
const CHAMFER_MM = 9;
const WEDGE = { width: 26, fromEnd: 34 };
const INLET = { radius: 7.5, proud: 3 };
const FOOT_FROM = { end: 9, edge: 18 };

type Finishes = FlightFinishes & {
  laminate: THREE.Material;
  brass: THREE.Material;
  black: THREE.Material;
  wood: THREE.Material[];
};

function finishesOf(kit: CaseKit): Finishes {
  const finish = (name: string, parameters: THREE.MeshStandardMaterialParameters) =>
    kit.material(`skiff-${name}`, () => standard(parameters));
  /** Oiled wood; the glow stands for the light the walls throw back at the ends of the case, which face no lamp. */
  const wood = (name: string, color: number) =>
    kit.material(`skiff-${name}`, () =>
      standard({
        color,
        emissive: color,
        emissiveIntensity: 0.12,
        metalness: 0,
        roughness: 0.56,
        normalMap: laminateGrain(),
        normalScale: new THREE.Vector2(0.3, 0.3),
      }),
    );
  const sheet = finish('sheet', {
    color: 0x1d2022,
    emissive: 0x1d2022,
    emissiveIntensity: 0.25,
    metalness: 0.55,
    roughness: 0.46,
  });
  const black = finish('black', { color: 0x111213, metalness: 0.25, roughness: 0.42 });
  return {
    laminate: sheet,
    black,
    aluminium: sheet,
    chrome: black,
    well: black,
    rubber: finish('rubber', { color: 0x0e0f10, metalness: 0, roughness: 0.78 }),
    grip: black,
    brass: finish('screw', { color: 0x9a9da0, metalness: 1, roughness: 0.32 }),
    wood: [wood('wood', 0x7d5232), wood('wood-edge', 0xa9794c)],
  };
}

const point = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

/** The measures of the box in the coordinates of its bank: x across, y up the rows, z out of the panels. */
function boxOf({ width, height, depth }: Pick<BankMount, 'width' | 'height' | 'depth'>) {
  const inside = width / 2 + CAVITY_CLEAR_MM;
  return {
    inside,
    halfWidth: inside + BOX.cheek,
    top: BOX.rim,
    bottom: -height - BOX.rim,
    front: BOX.front,
    back: BOX.front - (depth + BOX.floor),
  };
}
type Box = ReturnType<typeof boxOf>;

/** The side of a cheek, a little larger than the tray at both ends, with its upper corners cut. */
function profile({ top, bottom, front, back }: Box): ProfilePoint[] {
  const [high, low] = [top + BOX.proud, bottom - BOX.proud];
  return [
    { y: low, z: back },
    { y: low, z: front - CHAMFER_MM },
    { y: low + CHAMFER_MM, z: front },
    { y: high - CHAMFER_MM, z: front },
    { y: high, z: front - CHAMFER_MM },
    { y: high, z: back },
  ];
}

function tray(build: Build, box: Box, mount: BankMount) {
  const { inside, top, bottom, front, back } = box;
  board(build, [-inside, inside], [0, top], [back, front], 'skiff-wall');
  board(build, [-inside, inside], [bottom, -mount.height], [back, front], 'skiff-wall');
  board(build, [-inside, inside], [-mount.height, 0], [back, back + SHEET_MM], 'skiff-floor');
}

function cheeks(group: THREE.Group, fittings: Fittings, finishes: Finishes, box: Box) {
  const middle = (box.front + box.back) / 2;
  for (const side of [-1, 1] as const) {
    const cheek = new THREE.Mesh(
      cheekGeometry(profile(box), side * (box.inside + BOX.cheek / 2), BOX.cheek),
      finishes.wood,
    );
    cheek.name = 'skiff-cheek';
    cheek.userData = { kind: 'cabinet-structure' };
    group.add(cheek);
    for (const y of [box.top - 6, box.bottom + 6])
      screw(fittings, finishes, point(side * (box.halfWidth + 0.2), y, middle), point(side, 0, 0));
  }
}

/** The power inlet and its switch, on the wall that looks away from the listener. */
function inlet(fittings: Fittings, finishes: Finishes, box: Box) {
  const z = (box.front + box.back) / 2,
    x = box.inside * 0.55;
  fittings.put(
    'inlet-collar',
    () => new THREE.CylinderGeometry(INLET.radius, INLET.radius, INLET.proud, 28),
    finishes.brass,
    point(x, box.top + INLET.proud / 2, z),
  );
  fittings.put(
    'inlet-hole',
    () => new THREE.CylinderGeometry(3.4, 3.4, INLET.proud + 0.6, 20),
    finishes.black,
    point(x, box.top + INLET.proud / 2 + 0.3, z),
  );
  fittings.put('inlet-switch', () => new THREE.BoxGeometry(17, 4.5, 10), finishes.black, point(x - 30, box.top + 2, z));
}

/** The measures of the case in the world, as they follow from its bank and rows. */
function shapeOf({ banks, rows }: Case) {
  const deck = banks.find(bank => bank.id === DECK_BANK)!,
    width = Math.max(...rows.map(row => row.capacityHp)) * HP_MM,
    height = Math.max(...rows.map(row => row.offsetMm + row.pitchMm));
  const box = boxOf({ width, height, depth: deck.wallDepthMm });
  const turned = new THREE.Matrix4()
    .makeRotationX((-deck.tiltDeg * Math.PI) / 180)
    .setPosition(deck.xMm, deck.yMm, deck.zMm);
  const world = ({ y, z }: ProfilePoint) => {
    const at = point(0, y, z).applyMatrix4(turned);
    return { y: at.y, z: at.z };
  };
  const side = profile(box).map(world),
    under = {
      front: world({ y: box.bottom - BOX.proud, z: box.back }),
      back: world({ y: box.top + BOX.proud, z: box.back }),
    };
  // From the desk up: under its front, round the box, and down again behind it.
  const solid = [{ y: 0, z: under.front.z }, ...side, { y: 0, z: under.back.z }];
  const reach = box.halfWidth + 0.2;
  const outline: CabinetOutline = { points: solid, minX: deck.xMm - reach, maxX: deck.xMm + reach };
  return { box, under, outline, raised: deck.tiltDeg < 90 };
}

/** The wedge under each end of a raised skiff, from its front edge to under its back. */
function wedges(object: THREE.Group, finishes: Finishes, { box, under }: ReturnType<typeof shapeOf>) {
  const side = [under.front, under.back, { y: BOX.foot, z: under.back.z }];
  for (const at of [-1, 1] as const) {
    const geometry = new THREE.ExtrudeGeometry(new THREE.Shape(side.map(({ y, z }) => new THREE.Vector2(-z, y))), {
      depth: WEDGE.width,
      bevelEnabled: false,
    })
      .rotateY(Math.PI / 2)
      .translate(at * (box.halfWidth - WEDGE.fromEnd) - WEDGE.width / 2, 0, 0);
    const wedge = new THREE.Mesh(millimetreUVs(geometry), finishes.black);
    wedge.name = 'skiff-wedge';
    wedge.userData = { kind: 'cabinet-structure' };
    object.add(wedge);
  }
}

export const skiffBody: CaseBody = {
  depth: bank => bank.wallDepthMm,
  lookDown: 0.72,
  build({ case: of, mounts, object, kit }) {
    const finishes = finishesOf(kit),
      mount = mounts[0]!,
      shape = shapeOf(of),
      { box, under } = shape;
    const local = createFittings(kit);
    tray({ object: mount.group, fittings: local, finishes }, box, mount);
    cheeks(mount.group, local, finishes, box);
    inlet(local, finishes, box);
    mount.group.add(...local.meshes());

    const fittings = createFittings(kit);
    if (shape.raised) wedges(object, finishes, shape);
    for (const side of [-1, 1] as const)
      for (const z of [under.front.z - FOOT_FROM.edge, under.back.z + FOOT_FROM.edge])
        foot(fittings, finishes, point(side * (box.halfWidth - FOOT_FROM.end - 18), BOX.foot, z), BOX.foot);
    object.add(...fittings.meshes());
    return [shape.outline];
  },
  bounds(of) {
    const { outline } = shapeOf(of),
      bounds = new THREE.Box3();
    for (const { y, z } of outline.points)
      bounds.expandByPoint(point(outline.minX, y, z)).expandByPoint(point(outline.maxX, y, z));
    return bounds;
  },
};
