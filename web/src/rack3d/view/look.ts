import type * as THREE from 'three';
import { emphasise, REST_MS, type PointedAt } from '../../views/cableEmphasis.ts';
import { patchOf, type SceneProps } from '../../views/scene.ts';
import { stageLight, type StageSituation } from '../../views/stageLight.ts';
import { UNREADY_ROOM } from '../../design/arrival.ts';
import { LIT } from '../../design/scene.ts';
import { createArrival } from '../arrival.ts';
import { createAttention } from '../attention.ts';
import { attentionFor } from '../attentionFor.ts';
import type { CableLayer } from '../cableLayer.ts';
import type { CameraPose, CameraRig } from '../cameraRig.ts';
import type { CarriedModules } from '../carriedModules.ts';
import type { CableStand } from '../cableStand.ts';
import type { HeldCable } from '../heldCable.ts';
import type { createHighlightFrames } from '../highlightFrames.ts';
import { highlightsFor } from '../highlights.ts';
import { siteShape, type FrameTarget } from '../highlightFrames.ts';
import { PANEL_FRONT_Z } from '../hardwareParts.ts';
import type { DeskThings } from './deskThings.ts';
import type { DeskOverlay } from '../desk/overlay.ts';
import type { Surroundings } from './surroundings.ts';
import type { createJackLights } from '../jackLights.ts';
import type { HoverTarget } from '../pointerInput.ts';
import { handOf } from '../../views/deskHandlers.ts';
import type { Endpoint } from '../../generated/contracts.ts';
import { risenBacks } from '../../model/desk/risenBacks.ts';
import type { Patching } from './patching.ts';
import type { AtHand } from './rackAtHand.ts';
import type { SpecialViews } from './specialViews.ts';

export type LookParts = {
  rig: CameraRig;
  model: AtHand;
  things: DeskThings;
  overlay: DeskOverlay;
  /** The jacks the camera was sent to, whose backs stand up although nobody points at them. */
  shownJacks(): readonly Endpoint[];
  surroundings: Surroundings;
  patching: Patching;
  views: SpecialViews;
  cables: CableLayer;
  held: HeldCable;
  stand: CableStand;
  frames: ReturnType<typeof createHighlightFrames>;
  lights: ReturnType<typeof createJackLights>;
  props(): SceneProps;
  /** Where on the desk the modules in hand would lie. */
  landingOnDesk: CarriedModules['landingOnDesk'];
  /** Sends the camera where the opening was taking it. */
  land(pose: CameraPose): void;
  /** The pointer is over something else now. */
  onHover(target: HoverTarget | null): void;
  /** What the pointer rests on now may be looked at closely next. */
  onRest(): void;
  /** The picture is out of date, and perhaps its shadows. */
  changed(shadows: boolean): void;
  wake(): void;
};

const hoverKey = (target: HoverTarget | null) =>
  target &&
  [
    target.instanceId,
    target.site?.kind,
    target.site?.id,
    target.cable?.id,
    target.cable?.side,
    target.holder?.lead,
    target.holder?.color,
  ].join('|');

/** How the rack looks without anything moving: what is highlighted, which cables stand out, and where the light is. */
export function createLook({
  rig,
  model,
  things,
  overlay,
  surroundings,
  patching,
  views,
  cables,
  held,
  stand,
  frames,
  lights,
  props,
  landingOnDesk,
  shownJacks,
  land,
  onHover,
  onRest,
  changed,
  wake,
}: LookParts) {
  const attention = createAttention();
  /** Until all of the room has arrived it stays dark, so that nothing appears in it. */
  let roomReady = false;
  let hovered: HoverTarget | null = null,
    restedOn: PointedAt = null,
    resting: number | undefined;

  const light = (situation: StageSituation) => {
    const staged = views.focusBounds(),
      rack = things.hand();
    const lit = attentionFor(situation, {
      rack: rack && { object: rack.object, bounds: rack.cabinet.bounds },
      closeUp: staged ? { object: model.object, bounds: staged } : null,
      panelOf: id => model.panels.get(id),
    });
    return attention.show(views.relight({ ...lit, places: [...lit.places, ...overlay.lit(LIT.plain)] }));
  };
  const atRest = ({ dusk, ...situation }: StageSituation): StageSituation => ({
    ...situation,
    dusk: roomReady ? dusk : { ...dusk, room: Math.min(dusk.room, UNREADY_ROOM) },
  });
  /** A control chosen on a device, framed like one of a module. */
  const chosenOnDesk = (): FrameTarget[] => {
    const chosen = props().desk?.chosen;
    if (chosen?.on !== 'control') return [];
    for (const { object, outlines, sites } of things.of(chosen.thing)?.unit.panels.values() ?? []) {
      const outline = outlines.controls.get(chosen.id),
        site = sites.find(({ id, kind }) => id === chosen.id && kind === 'control');
      if (outline && site)
        return [
          {
            key: `desk:${chosen.thing}:${chosen.id}`,
            host: object,
            shape: { ...siteShape(outline), raised: site.base - PANEL_FRONT_Z },
            look: 'primary',
          },
        ];
    }
    return [];
  };
  /** Frames, rims, lit jacks, the cables that come forward and the light, as the props and the pointer ask. Nothing moves. */
  const show = () => {
    const { cableInHand: hand, desk, animations } = props(),
      project = patchOf(props());
    const { plusAt, plusNear } = props();
    overlay.plus(plusAt ?? null, !!plusNear, animations);
    // While a view has the things elsewhere, no back folds up where a device no longer is.
    const raised = desk && !views.takesOver() ? risenBacks(desk, shownJacks()) : [];
    overlay.update(desk ?? null, raised, surroundings.top(), animations);
    const { frames: targets, rims } = highlightsFor(
      props(),
      hovered,
      id => model.panels.get(id),
      patching.panelOfJack,
      model.rowSurface,
      landingOnDesk,
    );
    // In focus only what stands in front can be patched; the rack is behind it, in the dark.
    const closeUp = views.closeUp();
    const inviting = held.shows(hand) ? patching.invitingJacks(hand!, closeUp?.modules ?? null) : [];
    const emphasis = emphasise(props(), hand ? null : restedOn);
    views.bringForward(emphasis.lit);
    if (desk?.selectedCable) rims.set(desk.selectedCable, 'selected');
    // A view that takes the rack alone shows its cables alone; those of the desk would hang across it.
    const alone = desk ? new Set(project.patch.connections.map(({ id }) => id)) : null;
    const shadows = [
      cables.emphasise(
        views.takesOver()
          ? { lit: null, shown: views.showsDesk() ? null : alone }
          : closeUp
            ? { lit: closeUp.cables, shown: null }
            : emphasis,
      ),
      stand.show({
        pointed: hovered?.holder ?? null,
        taken: hand && hand.kind !== 'replug' ? { color: hand.color, lead: hand.lead ?? 'patch' } : null,
      }),
    ].some(Boolean);
    const drawn = [
      frames.show([...targets, ...chosenOnDesk()]),
      cables.setRims(rims),
      lights.show(inviting),
      !arrival.running() && !views.ownLight() && light(atRest(stageLight(props(), hovered?.instanceId ?? null))),
    ].some(Boolean);
    if (shadows || drawn) changed(shadows);
  };
  const arrival = createArrival({
    show({ shot, dusk }) {
      rig.setPose(shot);
      light({ dusk, ids: [], light: 1, chosen: null });
      attention.step(0, false);
    },
    over(rest) {
      if (rest) land(rest);
      show();
      wake();
    },
    roomReady: () => roomReady,
  });
  const pointedAt = (target: HoverTarget | null): PointedAt => {
    if (!target || handOf(props()) !== 'empty') return null;
    if (target.cable) return { cableId: target.cable.id };
    if (target.instanceId && target.site?.kind === 'port')
      return { jack: { instanceId: target.instanceId, portId: target.site.id } };
    return target.instanceId ? { instanceId: target.instanceId } : null;
  };
  return {
    attention,
    arrival,
    light,
    show,
    /** All of the room is there now. */
    revealRoom() {
      roomReady = true;
      show();
      wake();
    },
    /** Lets the light come and go, or the opening run. Returns whether the picture changed. */
    step(seconds: number, animated: boolean, now: number): boolean {
      // The views that light the picture themselves set the pace of the light too.
      const own = views.ownLight();
      if (own) {
        const moved = attention.show(own);
        attention.step(0, false);
        return moved;
      }
      if (arrival.running()) {
        arrival.step(now);
        return false;
      }
      return attention.step(seconds, animated);
    },
    hovered: () => hovered,
    /** What the pointer has rested on for a moment; its cables come forward. */
    rested: () => restedOn,
    point(target: HoverTarget | null) {
      if (hoverKey(target) === hoverKey(hovered)) return;
      hovered = target;
      onHover(target);
      show();
      window.clearTimeout(resting);
      resting = window.setTimeout(() => {
        restedOn = pointedAt(target);
        show();
        onRest();
      }, REST_MS);
    },
    /** Forgets the pointer, because someone else has the scene. */
    forgetPointer() {
      hovered = null;
      restedOn = null;
    },
    dispose() {
      arrival.dispose();
      window.clearTimeout(resting);
    },
  };
}
export type Look = ReturnType<typeof createLook>;
