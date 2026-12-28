/** The reading edits: the desk, the library and the gear as ids with names one can say. */
import { SPEAKERS, type Control, type Port } from '../../generated/contracts.ts';
import { gearControls, gearPorts } from '../../hardware/gearFace.ts';
import { endName, SPEAKER_JACKS } from '../desk/cables.ts';
import { present } from '../desk/layout.ts';
import { soughtGear } from '../desk/gearWords.ts';
import { controlDisplayLabel } from '../libraryDraft.ts';
import { createNames } from '../names.ts';
import { NOTHING_PATCHED } from '../patched.ts';
import { isReal } from '../placement.ts';
import { getSceneModules } from '../projectIndex.ts';
import { findModules, freeStretches } from '../searchTerms.ts';
import { tagsOfCable } from '../tags.ts';
import { taggedTogether } from '../desk/cableTags.ts';
import { allTags, deskEnd, deskParts, deskThings, openRacks, rackAtHand } from './desk.ts';
import type { ParamsOf } from './list.ts';
import type { Planned, Snapshot } from './plan.ts';

const LIMIT = 20;

const answer = (value: unknown): Planned => ({ racks: new Map(), ops: [], value });

/** `pin` marks a bare pin, which only a clip lead holds on to. */
const jacksOf = (ports: readonly Port[]) =>
  ports.map(({ id, label, direction, signal, socket }) => ({
    id,
    label,
    direction,
    ...(signal && { signal }),
    ...(socket === 'pin' && { pin: true }),
  }));

const knobsOf = (controls: readonly Control[], values: Readonly<Record<string, unknown>>) =>
  controls.map(control => {
    const { id, kind, min, max, options } = control;
    return {
      id,
      label: controlDisplayLabel(controls, control),
      kind,
      ...(min !== undefined && { min }),
      ...(max !== undefined && { max }),
      ...(options?.length && { options }),
      ...(values[id] !== undefined && { value: values[id] }),
    };
  });

export function readDesk(_: ParamsOf<'read_desk'>, snapshot: Snapshot): Planned {
  const racks = openRacks(snapshot),
    things = deskThings(snapshot),
    // A deleted rack has no names to give, though its patch may still be read.
    parts = { ...deskParts(snapshot), things: present(things, snapshot.rack, snapshot.deleted) },
    // The tags of the rack at hand and of the cables between things are one list.
    tagged = taggedTogether(racks[0]?.project ?? NOTHING_PATCHED, snapshot.desk);
  const between = snapshot.desk.cables.map(({ id, from, to, color, annotation }) => ({
    id,
    from: { ...from, name: endName(parts, from) },
    to: { ...to, name: endName(parts, to) },
    color,
    ...(annotation && { note: annotation }),
    tags: tagsOfCable(tagged, id).map(({ label }) => label),
    home: 'desk',
  }));
  const inRacks = racks.flatMap(({ id: rack, thing, project }) =>
    project.patch.connections.map(({ id, from, to, color, annotation }) => {
      const names = createNames(project);
      return {
        id,
        from: { ...deskEnd(thing, from), name: names.place(from) },
        to: { ...deskEnd(thing, to), name: names.place(to) },
        color,
        ...(annotation && { note: annotation }),
        tags: tagsOfCable(project, id).map(({ label }) => label),
        home: rack,
      };
    }),
  );
  return answer({
    racks: racks.map(({ id, thing, project }) => {
      const free = freeStretches(project);
      return {
        thing,
        rack: id,
        name: snapshot.nameOf(id),
        atHand: id === snapshot.rack,
        rows: project.case.rows.map(row => ({
          id: row.id,
          label: row.label,
          hp: row.capacityHp,
          format: row.format,
          free: free.filter(stretch => stretch.rowId === row.id).map(({ hp }) => hp),
        })),
        power: snapshot.power(project),
      };
    }),
    modules: racks.flatMap(({ id: rack, project }) => {
      const names = createNames(project);
      return getSceneModules(project)
        .filter(({ instance }) => isReal(instance))
        .map(({ instance, definition, placement }) => ({
          instance: instance.id,
          rack,
          name: names.module(instance.id),
          maker: definition.manufacturer,
          model: definition.model,
          hp: definition.hp,
          ...(placement && { row: placement.rowId, xHp: placement.xHp }),
          status: instance.status,
          locked: !!instance.locked,
          jacks: jacksOf(definition.ports),
          knobs: knobsOf(definition.controls, instance.values),
        }));
    }),
    devices: [
      ...things.flatMap(({ id, gear, values = {} }) => {
        const device = gear ? snapshot.gear.get(gear) : undefined;
        return device
          ? [
              {
                thing: id,
                gear,
                name: device.model,
                maker: device.manufacturer,
                sockets: jacksOf(gearPorts(device)),
                controls: knobsOf(gearControls(device), values),
              },
            ]
          : [];
      }),
      // Every desk has its speakers without holding them.
      { thing: SPEAKERS, name: 'Speakers', sockets: jacksOf(SPEAKER_JACKS), controls: [] },
    ],
    cables: [...inRacks, ...between],
    tags: allTags(snapshot).map(({ id, label, color, connectionIds }) => ({
      id,
      name: label,
      color,
      cables: connectionIds,
    })),
  });
}

export function findModulesFor({ text, limit = LIMIT }: ParamsOf<'find_modules'>, snapshot: Snapshot): Planned {
  const rack = rackAtHand(snapshot);
  return answer(
    findModules(rack ?? NOTHING_PATCHED, text, {}, snapshot.library)
      .slice(0, limit)
      .map(({ definition, instance, name, fitsIn, panels, excerpt }) => ({
        module: definition.id,
        ...(instance && { instance: instance.id }),
        name,
        maker: definition.manufacturer,
        model: definition.model,
        hp: definition.hp,
        ...(definition.does && { does: definition.does }),
        ...(rack && { fitsIn }),
        ...(panels.length && { variants: panels.map(({ id, name }) => ({ id, name })) }),
        ...(excerpt && { excerpt }),
      })),
  );
}

export function findGear({ text, limit = LIMIT }: ParamsOf<'find_gear'>, snapshot: Snapshot): Planned {
  return answer(
    soughtGear([...snapshot.gear.values()], text)
      .slice(0, limit)
      .map(({ id, manufacturer, model, description, kind }) => ({
        gear: id,
        maker: manufacturer,
        model,
        description,
        ...(kind && { kind }),
      })),
  );
}
