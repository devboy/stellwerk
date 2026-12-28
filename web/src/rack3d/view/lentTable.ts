import { jointOf } from '../../model/leads.ts';
import * as THREE from 'three';
import { endName, portAt, type DeskParts } from '../../model/desk/cables.ts';
import type { DeskScene } from '../../views/desk.ts';
import type { LentTable, LentThing } from '../lentScene.ts';
import type { Standing } from './deskThings.ts';
import type { Unit } from './unit.ts';

/** The corners of what a thing takes of the world, however it is turned. */
function cornersOf({ object, outline, footprint }: Unit): THREE.Vector3[] {
  const { minX, maxX, minZ, maxZ } = outline(),
    { min, max } = footprint().case;
  return [minX, maxX].flatMap(x =>
    [minZ, maxZ].flatMap(z => {
      const at = new THREE.Vector3(x, 0, z).applyMatrix4(object.matrixWorld);
      return [min.y, max.y].map(y => new THREE.Vector3(at.x, y, at.z));
    }),
  );
}

/** What is on the desk and how it is wired, for whoever takes pictures of it; null while it is one rack. */
export function lentTable(desk: DeskScene | null | undefined, standing: readonly Standing[]): LentTable | null {
  if (!desk) return null;
  const things: LentThing[] = standing.flatMap(({ id, unit }) => {
    const view = desk.things.find(thing => thing.id === id);
    if (!view) return [];
    const device = view.kind === 'gear' ? { maker: view.gear.manufacturer, model: view.gear.model } : undefined;
    return [{ id: view.id, name: view.name, atHand: view.id === desk.atHand, points: cornersOf(unit), device }];
  });
  const parts: DeskParts = {
    things: desk.things.map(thing => ({
      id: thing.id,
      place: thing.place,
      ...(thing.kind === 'rack' ? { rack: thing.id } : { gear: thing.gear.id }),
    })),
    project: id => desk.things.flatMap(thing => (thing.kind === 'rack' && thing.id === id ? thing.project : []))[0],
    gear: id => desk.things.flatMap(thing => (thing.kind === 'gear' && thing.gear.id === id ? thing.gear : []))[0],
  };
  const cables = desk.cables
    .filter(({ from, to }) => portAt(parts, from) && portAt(parts, to))
    .map(({ id, from, to, color, tags }) => ({
      id,
      from: from.thing,
      to: to.thing,
      color,
      names: [endName(parts, from), endName(parts, to)] as const,
      joint: jointOf(portAt(parts, from) ?? undefined, portAt(parts, to) ?? undefined),
      tags: desk.tags.flatMap(tag => (tags?.includes(tag.id) ? tag.label : [])),
    }));
  return { things, cables, chosen: desk.selectedThing };
}
