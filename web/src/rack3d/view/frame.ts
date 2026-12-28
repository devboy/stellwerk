import type * as THREE from 'three';
import { stageLight } from '../../views/stageLight.ts';
import type { CableLayer } from '../cableLayer.ts';
import type { CableStand } from '../cableStand.ts';
import { areaLight } from '../areaLighting.ts';
import type { CameraRig } from '../cameraRig.ts';
import type { CarriedModules } from '../carriedModules.ts';
import type { HandShadow } from '../hand/shadow.ts';
import type { HeldCable } from '../heldCable.ts';
import type { createHighlightFrames } from '../highlightFrames.ts';
import type { PictureRenderer } from '../pictureRenderer.ts';
import type { PointerInput } from '../pointerInput.ts';
import type { Room } from '../room.ts';
import type { CameraDirector } from './cameraDirector.ts';
import type { Look } from './look.ts';
import type { createModulePositions } from './modulePositions.ts';
import type { Pipeline } from './pipeline.ts';
import type { SpecialViews } from './specialViews.ts';
import type { DeskOverlay } from '../desk/overlay.ts';
import type { Surroundings } from './surroundings.ts';
import type { Scene3DProps } from './updates.ts';

/** What is out of date, for the next frame to make good. */
export type Due = {
  /** The rack is not what the project says. */
  rack: boolean;
  /** Something is in the hand or stands elsewhere now. */
  hand: boolean;
  /** Other things are highlighted or lit, and nothing moved. */
  look: boolean;
  shadows: boolean;
};

export type FrameParts = {
  renderer: THREE.WebGLRenderer;
  picture: PictureRenderer;
  scene: THREE.Scene;
  /** Everything on the desk, which is left out of the reflections of the room. */
  instruments: THREE.Object3D;
  rig: CameraRig;
  room: Room;
  host: HTMLElement;
  overlay: DeskOverlay;
  surroundings: Surroundings;
  cables: CableLayer;
  held: HeldCable;
  stand: CableStand;
  frames: ReturnType<typeof createHighlightFrames>;
  carried: CarriedModules;
  handShadow: HandShadow;
  positions: ReturnType<typeof createModulePositions>;
  look: Look;
  views: SpecialViews;
  director: CameraDirector;
  pointer: PointerInput;
  pipeline: Pipeline;
  reporting: { report(): void };
  sharpen(): void;
  props(): Scene3DProps;
  /** Brings the rack in line with the props if it isn't. */
  sync(): void;
  invalidate(): void;
};

const CABLE_MS_PER_FRAME = 1.5;

/** What happens in each frame: `prepare` moves everything on, `draw` follows if the picture is out of date. */
export function createFrame(parts: FrameParts, due: Due) {
  const {
    renderer,
    picture,
    scene,
    instruments,
    rig,
    room,
    host,
    overlay,
    surroundings,
    cables,
    held,
    stand,
    frames,
    carried,
    handShadow,
    positions,
    look,
    views,
    director,
    pointer,
    pipeline,
    reporting,
    sharpen,
    props,
    sync,
    invalidate,
  } = parts;
  let drawnAt = 0,
    steppedAt = 0;
  const changed = () => {
    due.shadows = true;
    invalidate();
  };

  const stepViews = (seconds: number, animated: boolean, hung: boolean) => {
    const step = views.step(seconds, animated, hung);
    if (step.searched) {
      positions.update();
      if (!look.arrival.running() && !views.ownLight()) look.light(stageLight(props(), null));
      changed();
    }
    if (step.keyLight !== undefined) room.lighting().lead(step.keyLight);
    if (step.redraw) invalidate();
    // On the way only the picture follows; jacks, plugs and frames do once everything has arrived, or something is in the hand.
    if (step.moved) {
      due.shadows = true;
      if (!views.travelling() || props().cableInHand) due.hand = true;
    }
  };
  const updateShadows = () => {
    // While the side is dragged the case changes with every step; its shadows follow once it is let go.
    if (due.shadows && !props().rack?.resizingCase) {
      if (room.collectShadowCasters()) room.lighting().markStale();
      due.shadows = false;
    }
    return room.lighting().update();
  };

  /** Draws also what the camera does not look at or through, so that nothing is left to be met for the first time. */
  const drawWhole = () => {
    room.fadeAll();
    const culled: THREE.Object3D[] = [];
    scene.traverse(object => {
      if (!object.frustumCulled) return;
      object.frustumCulled = false;
      culled.push(object);
    });
    picture.draw(scene, rig.camera);
    for (const object of culled) object.frustumCulled = true;
  };
  /** Shows the room as the camera sees it now, and fades what stands in the way; at once where `now` is null. */
  const showRoom = (now: number | null) => {
    room.showRoom(look.attention.roomSeen());
    const faded = room.look(rig.camera, now);
    surroundings.hideSpeakers(faded.gone);
    if (faded.moving) invalidate();
  };
  return {
    updateShadows,
    /**
     * Brings the rack, its light and the room to where the views are now, as frames would over time, without drawing: for
     * a picture that is taken while no frame runs.
     */
    settle() {
      stepViews(0, false, false);
      due.hand = false;
      positions.show();
      look.show();
      look.attention.step(0, false);
      showRoom(null);
      updateShadows();
    },
    prepare(now: number) {
      pipeline.pump(now, drawnAt, director.flying() || views.travelling() || look.arrival.running());
      const animated = props().animations;
      if (due.rack) {
        due.hand = false;
        sync();
      }
      if (director.step(now)) invalidate();
      pointer.flush();
      // After a rest, the time that passed is no part of any movement.
      const seconds = Math.min((now - steppedAt) / 1000, 0.05);
      steppedAt = now;
      if (!views.focusing() && carried.step(seconds, animated)) due.hand = true;
      const hung = cables.hang(animated ? CABLE_MS_PER_FRAME : Infinity);
      stepViews(seconds, animated, hung);
      if (due.hand) {
        due.hand = due.look = false;
        positions.show();
        look.show();
      }
      // What the page writes beside things follows the picture, so there is one even where the rack looks the same.
      if (due.look) {
        due.look = false;
        look.show();
        invalidate();
      }
      if (hung || cables.animate(now, { sways: animated, arrives: animated })) changed();
      if (look.step(seconds, animated, now)) invalidate();
      if (overlay.animate(now)) {
        // A thing that is taken up or set down takes its cables along. Not one a view has elsewhere.
        const lifted = !views.takesOver() && surroundings.lift(overlay.liftOf);
        if (overlay.backsMoved() || lifted) due.hand = true;
        changed();
      }
      if (frames.animate(now, animated)) invalidate();
      const handMoves = held.step(seconds, animated),
        standMoves = stand.step(seconds, animated),
        roomMoves = room.step(seconds, animated);
      if (roomMoves) {
        // What is plugged into the speakers goes where they go.
        surroundings.follow();
        positions.update();
        due.hand = true;
      }
      if (handMoves || standMoves || roomMoves) changed();
    },
    draw(whole = false) {
      drawnAt = performance.now();
      renderer.info.reset();
      sharpen();
      frames.follow();
      // The room is only mirrored as it is at rest: what a view lights its own way must not stay in the reflections.
      if (!props().rack?.resizingCase && !views.takesOver()) room.updateReflections(instruments);
      // Everything is where it belongs now, for all that is drawn from here on.
      scene.updateMatrixWorld();
      scene.matrixWorldAutoUpdate = false;
      if (updateShadows()) invalidate();
      handShadow.draw(scene, areaLight.key[0]!);
      look.attention.follow(rig.camera);
      showRoom(props().animations ? performance.now() : null);
      reporting.report();
      views.tellPlaces(rig.camera, host.clientWidth, host.clientHeight);
      if (whole) drawWhole();
      else picture.draw(scene, rig.camera);
      scene.matrixWorldAutoUpdate = true;
      pipeline.drew();
    },
  };
}
