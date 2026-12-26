import * as THREE from 'three';
import { LIT } from '../scene.ts';
import { REACH } from '../carousel.ts';
import { FOV, seenHeight, stand, type Shot, type Size, type Standing } from './stage.ts';

export type CarouselScene = {
  /** The desk in front of the case: its height, and where the case ends. */
  desk: { topY: number; caseFrontZ: number; centerX: number };
  aspect: number;
  /** The part of the picture at its left edge that the list takes. */
  words: number;
};

/** How a row of panels stands on the desk. Everything about one of them follows from where it is in the row. */
export type CarouselLayout = {
  shot: Shot;
  /** How much of the scene the picture shows from left to right, in millimetres. */
  seenWidth: number;
  /** A very wide panel stands a little smaller, so that the camera can stay where it is. */
  scaleOf(size: Size): number;
  /** `at` is the way from the middle of the row in millimetres, `slots` the same counted in panels. */
  standing(item: { at: number; slots: number; presence: number }, size: Size, scale: number): Standing;
  /** How much of a panel is shown, from 0 to 1: the row fades out before the list begins. */
  clear(at: number, width: number): number;
};

/** The row starts right beside the list and ends as far from the right edge as the list is from the left. */
const FREE = { list: 0.025, right: 0.06 };
/** Always the same distance, so that browsing never moves the picture. */
const VISIBLE_MM = 350,
  BASE_IN_VIEW = 0.24;
const AHEAD_MM = 95,
  LEAN = 0.1,
  PITCH = 0.16;
/** The middle one is picked up from the desk and held towards the user. */
const CHOSEN = { up: 20, ahead: 26 };
/** Each step from the middle stands a little further back and turns towards it. */
const STEP_BACK_MM = 14,
  TURN = 0.22;
/** How far back what is coming or going stands. */
const RECEDE_MM = 45;
/** Over this distance a panel fades out as it nears the list. */
const FADE_MM = 40;
/** The widest panel takes this much of the room beside the list. */
const WIDEST = 0.6;
/** The light on those beside the middle one, from which it goes out towards the ends. */
const BESIDE = 0.42;

const smooth = (part: number) => {
  const at = Math.max(0, Math.min(1, part));
  return at * at * (3 - 2 * at);
};

export function carouselLayout({ desk, aspect, words }: CarouselScene): CarouselLayout {
  const part = 1 - words - FREE.list - FREE.right,
    seenWidth = VISIBLE_MM * aspect,
    z = desk.caseFrontZ + AHEAD_MM;
  const distance = (100 * VISIBLE_MM) / seenHeight(100);
  const middle = desk.centerX + seenWidth * (words + FREE.list + part / 2 - 0.5);
  const listEdge = desk.centerX + seenWidth * (words - 0.5);
  return {
    clear: (at, width) => smooth((middle + at - width / 2 - listEdge) / FADE_MM),
    shot: {
      target: new THREE.Vector3(desk.centerX, desk.topY + VISIBLE_MM * (0.5 - BASE_IN_VIEW), z),
      yaw: 0,
      pitch: PITCH,
      distance,
      fov: FOV,
    },
    seenWidth,
    scaleOf: ({ width }) => Math.min(1, (WIDEST * part * seenWidth) / width),
    standing({ at, slots, presence }, { height }, scale) {
      const away = Math.min(REACH, Math.abs(slots)),
        near = smooth(1 - away);
      return stand(
        // What comes towards the camera would drift outwards; it stays over its place in the row.
        middle + at * (1 - (CHOSEN.ahead * near) / distance),
        desk.topY + (height * scale) / 2 + CHOSEN.up * near,
        z + CHOSEN.ahead * near - STEP_BACK_MM * away - RECEDE_MM * (1 - presence),
        -TURN * Math.max(-1, Math.min(1, slots)),
        LEAN,
        scale,
      );
    },
  };
}

/** The middle one stands in full light, its neighbours in less, and the outermost go into the dark. */
export function carouselLight(slots: number, presence: number): number {
  const away = Math.abs(slots);
  const light =
    away < 1 ? LIT.chosen + (BESIDE - LIT.chosen) * smooth(away) : BESIDE * (1 - smooth((away - 1) / (REACH - 1)));
  return light * presence;
}
