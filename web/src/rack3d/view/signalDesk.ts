/**
 * What of the desk takes part in the signal flow beside the rack at hand: the other racks' modules, the devices and the
 * speakers, and the one patch that says who feeds whom among all of them.
 */
import * as THREE from 'three';
import { SPEAKER_PORTS, SPEAKERS, type Gear } from '../../generated/contracts.ts';
import { gearFace, topDepthMm } from '../../hardware/gearFace.ts';
import { SPEAKER_JACKS } from '../../model/desk/cables.ts';
import { scoped } from '../../model/desk/ends.ts';
import { deskPatch } from '../../model/desk/wiring.ts';
import type { Values } from '../../views/desk.ts';
import { patchOf, type SceneProps } from '../../views/scene.ts';
import type { Patched } from '../../model/patched.ts';
import { createFlap, pickBack, type Backs, type Flap } from '../desk/flap.ts';
import type { DeskLibraries } from '../desk/libraries.ts';
import { standOf } from '../gear/body.ts';
import { describePanelHardware } from '../hardwareParts.ts';
import { buildSpeakerPair } from '../scenery/speakers.ts';
import type { WorkspaceLayout } from '../workspaceLayout.ts';
import type { DeskThings } from './deskThings.ts';
import type { GearUnit } from './gearUnit.ts';
import { rackParts, standAt, type MovablePart } from './movable.ts';
import { describeSpeakerJack, SPEAKER_PLATE } from './speakerJacks.ts';
import { collectSiteAnchors } from '../moduleLayer.ts';
import type { PickPanel } from '../picker.ts';

/** A device wider than this would crush the modules around it, so it stands that much smaller among them. */
const WIDEST_MM = 260;
/** As close to a jack of a speaker as the pointer has to be, at least. */
const SPEAKER_REACH_MM = 8;
/** How far a plug on a raised back or a speaker sits above it. */
const SEAT_MM = 4;

export type SignalDesk = {
  /** Read anew whenever the views settle where everything belongs. */
  parts(): Iterable<readonly [string, MovablePart]>;
  /** The desk as one patch with the room it takes; null without a desk, where the rack is all there is. */
  wired(): { project: Patched; caseBounds: THREE.Box3 } | null;
  dispose(): void;
};

export type SignalDeskParts = {
  instruments: THREE.Object3D;
  things: DeskThings;
  libraries: DeskLibraries;
  layout(): WorkspaceLayout;
  /** Where the rack at hand stands. */
  stands(): THREE.Matrix4;
  props(): Pick<SceneProps, 'rack' | 'desk'>;
};

export function createSignalDesk({
  instruments,
  things,
  libraries,
  layout,
  stands,
  props,
  // As `Backs` it has those of the devices it has folded out flat, so that their jacks take a cable as any do.
}: SignalDeskParts): SignalDesk & Backs {
  let speakers: ReturnType<typeof buildSpeakerPair> | null = null,
    /** Where the jacks of that pair are, for a cable as for any other. */ speakerPanels: PickPanel[] = [];
  /** Those of the pair while it stands among the rest. */
  const shownSpeakerPanels = () => (speakers?.object.visible ? speakerPanels : []);
  const flaps = new Map<GearUnit, Flap>();
  /** By the thing each is the back of. */
  const backs = () => [...flaps.values()].map(flap => [flap.panel.instanceId, flap] as const);

  const takeDown = (unit: GearUnit) => {
    const flap = flaps.get(unit);
    if (!flap) return;
    unit.object.remove(flap.object);
    flap.dispose();
    flaps.delete(unit);
  };

  /** Its top as one looks down on it, with the back folded out flat behind it, so that every jack is in one picture. */
  const device = (id: string, unit: GearUnit, gear: Gear, values: Values): MovablePart => {
    const { body } = gear,
      { topY, backZ } = standOf(gear),
      size = { width: body.widthMm, height: topDepthMm(body) + body.heightMm };
    const panel = new THREE.Matrix4()
      .makeBasis(new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 0, -1), new THREE.Vector3(0, 1, 0))
      .setPosition(-body.widthMm / 2, topY, backZ - body.heightMm);
    const back = describePanelHardware(gearFace(gear, 'raised'), { values: {} }).sites;
    const home = unit.object.matrix.clone();
    return {
      object: unit.object,
      size,
      panel,
      face: panel,
      shrink: Math.min(1, WIDEST_MM / body.widthMm),
      visiting: true,
      litByPoint: true,
      awayJack(port) {
        const site = back.find(({ id, kind }) => kind === 'port' && id === port);
        return site?.kind === 'port'
          ? {
              position: new THREE.Vector3(site.x, site.y, SEAT_MM).applyMatrix4(panel),
              normal: new THREE.Vector3(0, 1, 0),
              socket: site.socket,
            }
          : null;
      },
      place(seen) {
        standAt(unit.object, seen.multiply(panel.clone().invert()));
        let flap = flaps.get(unit);
        if (!flap) {
          flap = createFlap(libraries, id, gear, values);
          flaps.set(unit, flap);
          unit.object.add(flap.object);
        }
        unit.object.updateWorldMatrix(true, true);
        flap.raise(false, false);
      },
      restore() {
        home.decompose(unit.object.position, unit.object.quaternion, unit.object.scale);
        takeDown(unit);
      },
    };
  };

  /** Stands between the real ones until the signal flow calls them together. */
  const pair = (): MovablePart => {
    if (!speakers) {
      speakers = buildSpeakerPair(SPEAKER_PLATE);
      const { object, jacks } = speakers;
      speakerPanels = SPEAKER_JACKS.map((port, index) => {
        const { sites, outlines } = describeSpeakerJack(port),
          plate = new THREE.Group();
        // A plate has its origin in its top left corner; the jack is in the middle of it.
        plate.position
          .copy(jacks[index]!)
          .add(new THREE.Vector3(-SPEAKER_PLATE.width / 2, SPEAKER_PLATE.height / 2, 0));
        object.add(plate);
        return { instanceId: SPEAKERS, object: plate, ...SPEAKER_PLATE, sites, outlines, movable: false };
      });
    }
    const { object, width, height, front, jacks } = speakers,
      places = layout().speakers,
      middle = (of: (at: (typeof places)[number]) => number) =>
        places.reduce((sum, at) => sum + of(at), 0) / places.length;
    if (!object.parent) instruments.add(object);
    object.position.set(
      middle(at => at.x),
      middle(at => at.tweeterY) - height,
      middle(at => at.z),
    );
    object.quaternion.identity();
    object.scale.setScalar(1);
    object.visible = false;
    object.updateWorldMatrix(true, true);
    const home = object.matrix.clone(),
      panel = new THREE.Matrix4().makeTranslation(-width / 2, height, front);
    return {
      object,
      size: { width, height },
      panel,
      face: panel,
      visiting: true,
      litByPoint: true,
      awayJack(port) {
        const index = SPEAKER_PORTS.indexOf(port as (typeof SPEAKER_PORTS)[number]),
          at = jacks[index];
        return at
          ? { position: at.clone(), normal: new THREE.Vector3(0, 0, 1), socket: SPEAKER_JACKS[index]!.socket }
          : null;
      },
      place(seen) {
        standAt(object, seen.multiply(panel.clone().invert()));
        object.visible = true;
      },
      restore() {
        home.decompose(object.position, object.quaternion, object.scale);
        object.visible = false;
      },
    };
  };

  return {
    *parts() {
      if (!props().desk) return;
      const hand = things.hand();
      for (const standing of things.standing()) {
        const id = standing.id!;
        if (standing.kind === 'gear') {
          const { desk } = props(),
            view = desk!.things.find(thing => thing.id === id);
          if (view?.kind === 'gear') yield [id, device(id, standing.unit, view.gear, view.values)];
        } else if (standing.unit !== hand) {
          for (const [own, part] of rackParts(standing.unit.modules, own => scoped(id, own)))
            yield [own, { ...part, visiting: true }];
        }
      }
      yield [SPEAKERS, pair()];
    },
    wired() {
      const { desk } = props(),
        project = patchOf(props());
      if (!desk) return null;
      const toRack = stands().clone().invert(),
        caseBounds = new THREE.Box3();
      for (const { unit } of things.standing()) caseBounds.union(unit.footprint().case.clone().applyMatrix4(toRack));
      return { project: deskPatch(project, desk), caseBounds };
    },
    pick(ray, reach) {
      const { cableInHand, cables = [] } = props().desk ?? {};
      for (const flap of flaps.values()) flap.mark({ cables, skipped: cableInHand?.cable ?? null });
      const speaker = shownSpeakerPanels().flatMap(({ object, sites }) => {
        const at = object.localToWorld(new THREE.Vector3(SPEAKER_PLATE.width / 2, -SPEAKER_PLATE.height / 2, 0)),
          distance = ray.origin.distanceTo(at),
          port = sites.find(site => site.kind === 'port')!;
        return ray.distanceToPoint(at) <= Math.max(SPEAKER_REACH_MM, reach * distance)
          ? [{ distance, target: { on: 'jack' as const, thing: SPEAKERS, id: port.id } }]
          : [];
      });
      const back = pickBack(backs(), ray, reach, 0);
      return speaker[0] && !(back && back.distance <= speaker[0].distance) ? speaker[0] : back;
    },
    panels: () => [...[...flaps.values()].map(flap => flap.panel), ...shownSpeakerPanels()],
    collectAnchors(anchors) {
      for (const flap of flaps.values()) flap.collectAnchors(anchors);
      for (const { object, sites } of shownSpeakerPanels()) collectSiteAnchors(anchors, SPEAKERS, object, sites);
    },
    dispose() {
      for (const unit of [...flaps.keys()]) takeDown(unit);
      speakers?.dispose();
    },
  };
}
