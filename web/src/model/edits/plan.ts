/** What an edit would do to the racks and the desk, with every rule that may refuse it. Nothing is written here. */
import type { Definition, Desk, DeskOp, Gear, Project, Thing } from '../../generated/contracts.ts';
import type { Measured } from '../desk/layout.ts';
import type { Tag } from '../tags.ts';
import { colorCables, tagCable, unplugCables, untagCable } from './cableEdits.ts';
import { rackAtHand } from './desk.ts';
import { addDevice, removeDevice } from './devices.ts';
import { forgetKnob, setKnob } from './knobs.ts';
import type { Edit, EditName, ParamsOf, Refusal } from './list.ts';
import { addModule, moveModules, removeModules } from './modules.ts';
import { renameDesk } from './naming.ts';
import { plugCable, replugCable } from './patching.ts';
import { findGear, findModulesFor, readDesk } from './reading.ts';

export type Snapshot = {
  /** Id of the rack at hand, or null when none is in view. */
  rack: string | null;
  /** It and the other racks of its desk, as far as open. */
  racks: ReadonlyMap<string, Project>;
  /** As it is seen, or that of the rack alone while none is kept. */
  desk: Desk;
  /** The things of deleted racks, which the desk as it is seen leaves out; their places stay theirs. */
  away?: readonly Thing[];
  gear: ReadonlyMap<string, Gear>;
  /** What `needsOf` asked for: full modules by id, and/or the listed library. */
  library: readonly Definition[];
  footprints: ReadonlyMap<string, Measured>;
  /** The deleted racks. */
  deleted: ReadonlySet<string>;
  nameOf(rack: string): string;
  power(project: Project): unknown;
  /** The id a new module gets, if the caller has given it one already. */
  newId?: string;
  /** The tags a new cable is to get. */
  brings?: readonly Tag[];
};

export type Planned = {
  /** Only the racks that change, as they become. */
  racks: ReadonlyMap<string, Project>;
  ops: DeskOp[];
  /** The undo title; there whenever the desk changes. A rack's change words itself. */
  title?: string;
  /** The modules the change is about. */
  lead?: ReadonlySet<string>;
  /** The id of what was made or changed, or the answer of a reading edit. */
  value?: unknown;
};

export const isRefusal = (result: object): result is Refusal => 'refused' in result;

const PLANNERS: { [N in EditName]: (params: ParamsOf<N>, snapshot: Snapshot) => Planned | Refusal } = {
  read_desk: readDesk,
  find_modules: findModulesFor,
  find_gear: findGear,
  add_module: addModule,
  remove_module: removeModules,
  move_module: moveModules,
  add_device: addDevice,
  remove_device: removeDevice,
  rename_desk: renameDesk,
  plug_cable: plugCable,
  replug_cable: replugCable,
  unplug_cable: unplugCables,
  color_cable: colorCables,
  tag_cable: tagCable,
  untag_cable: untagCable,
  set_knob: setKnob,
  forget_knob: forgetKnob,
};

export function plan({ name, params }: Edit, snapshot: Snapshot): Planned | Refusal {
  return (PLANNERS[name] as (params: Edit['params'], snapshot: Snapshot) => Planned | Refusal)(params, snapshot);
}

/**
 * What has to be fetched into the snapshot before an edit can be planned. Nothing is asked for that the edit does not
 * look at: an edit must not wait, or fail offline, for what it can do without.
 */
export function needsOf(
  edit: Edit,
  { rack, racks, desk }: Pick<Snapshot, 'rack' | 'racks' | 'desk'>,
): { modules: readonly string[]; library: boolean; gear: boolean; footprints: boolean; deleted: boolean } {
  const { name, params } = edit,
    here = rackAtHand({ rack, racks }),
    placing = name === 'add_device' || name === 'remove_device';
  const onDesk = (cable: string) => desk.cables.find(({ id }) => id === cable);
  /** The things at the ends of a cable that is plugged, and of the desk cable that is moved for it. */
  const ends = () => {
    if (name !== 'plug_cable' && name !== 'replug_cable') return [];
    const moved = name === 'replug_cable' ? onDesk(params.cable) : undefined;
    return [params.from.thing, params.to.thing, moved?.from.thing, moved?.to.thing].flatMap(
      id => desk.things.find(thing => thing.id === id) ?? [],
    );
  };
  const elsewhere = (cables: readonly string[]) =>
    cables.some(id => !onDesk(id) && !here?.patch.connections.some(cable => cable.id === id));
  const away = (instances: readonly string[]) => instances.some(id => !here?.instances.some(item => item.id === id));
  /** Whether it may come to another rack of the desk, which may be a deleted one. */
  const beyond = () => {
    switch (name) {
      case 'add_module':
        return (params.rack ?? rack) !== rack;
      case 'remove_module':
      case 'move_module':
        return away(params.instances);
      case 'plug_cable':
        return ends().some(thing => thing.rack && thing.rack !== rack);
      case 'replug_cable':
        return elsewhere([params.cable]) || ends().some(thing => thing.rack && thing.rack !== rack);
      case 'unplug_cable':
      case 'color_cable':
      case 'tag_cable':
      case 'untag_cable':
        return elsewhere(params.cables);
      case 'set_knob':
      case 'forget_knob':
        return params.instance !== undefined && away([params.instance]);
      case 'find_gear':
      case 'rename_desk':
        return false;
      default:
        return true;
    }
  };
  /** The module that is to be added and that its rack does not hold yet; without a rack none is added. */
  const unheld = () => {
    if (name !== 'add_module' || rack === null) return [];
    const target = racks.get(params.rack ?? rack);
    return target?.definitions.some(({ id }) => id === params.module) ? [] : [params.module];
  };
  return {
    modules: unheld(),
    library: name === 'find_modules',
    gear:
      placing ||
      name === 'read_desk' ||
      name === 'find_gear' ||
      ends().some(thing => thing.gear) ||
      ((name === 'set_knob' || name === 'forget_knob') && params.thing !== undefined),
    footprints: placing,
    deleted: desk.things.some(thing => thing.rack && thing.rack !== rack) && beyond(),
  };
}
