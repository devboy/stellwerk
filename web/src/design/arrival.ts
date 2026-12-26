import * as THREE from 'three';
import type { Shot } from './layouts/stage.ts';
import { glide } from './motion.ts';
import { LIGHT, type Dusk } from './scene.ts';

/**
 * How the app opens: close above the front rows, in the dark. Light falls on the rack, the camera draws back, and the
 * room comes up around it. It ends exactly in the view it leads to, so it can be left at any moment.
 */
export const ARRIVAL_SECONDS = 2.4;

const CLOSE = { distance: 0.44, yaw: 0.34, pitch: 0.2, right: -90, down: 70 };
const DARK: Dusk = { room: 0.02, rack: 0.04 };
/** When the rack and the room come into the light, as parts of the whole. */
const RACK_LIGHT = { from: 0.02, to: 0.5 },
  ROOM_LIGHT = { from: 0.34, to: 1 };
/** What is left of the light in a room that isn't ready, and how long the room stays like that at least. */
export const UNREADY_ROOM = DARK.room,
  ROOM_DARK_SECONDS = ROOM_LIGHT.from * ARRIVAL_SECONDS;

const during = (part: number, { from, to }: { from: number; to: number }) => glide((part - from) / (to - from));
const mix = (a: number, b: number, part: number) => a + (b - a) * part;

/** `room` is how far the room has come into the light, in the same seconds; it may lag behind. */
export function arrivalAt(seconds: number, to: Shot, room = seconds): { shot: Shot; dusk: Dusk } {
  const part = Math.min(1, seconds / ARRIVAL_SECONDS),
    away = 1 - glide(part);
  return {
    shot: {
      target: new THREE.Vector3(to.target.x + CLOSE.right * away, to.target.y - CLOSE.down * away, to.target.z),
      yaw: to.yaw + CLOSE.yaw * away,
      pitch: to.pitch + CLOSE.pitch * away,
      fov: to.fov,
      distance: Math.exp(mix(Math.log(to.distance), Math.log(to.distance * CLOSE.distance), away)),
    },
    dusk: {
      rack: mix(DARK.rack, LIGHT.rest.rack, during(part, RACK_LIGHT)),
      room: mix(DARK.room, LIGHT.rest.room, during(Math.min(1, room / ARRIVAL_SECONDS), ROOM_LIGHT)),
    },
  };
}
