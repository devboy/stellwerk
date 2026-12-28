/**
 * Carries the edits of model/edits out through the open racks: one at a time, in the order they were asked for, each as
 * one step of undo.
 */
import type { Definition, Gear, Project } from '../../generated/contracts.ts';
import { messageOf } from '../../loading/parts.ts';
import { describeChange } from '../../model/changeSummary.ts';
import type { Measured } from '../../model/desk/layout.ts';
import { deskInSight } from '../../model/desk/inSight.ts';
import { absent } from '../../model/desk/layout.ts';
import { deskOfOne } from '../../model/desk/ownDesk.ts';
import { EDITS, type Edit, type Outcome, type Refusal } from '../../model/edits/list.ts';
import { isRefusal, needsOf, plan, type Planned, type Snapshot } from '../../model/edits/plan.ts';
import { listedModules } from '../../model/listing.ts';
import type { Tag } from '../../model/tags.ts';
import { rackPower } from '../../planning/model/rackPower.ts';
import type { createRacks } from '../desk/racks.ts';
import { keyOf } from '../inView/inView.ts';
import type { Change } from '../session.ts';

export type Racks = ReturnType<typeof createRacks>;

/** What an edit needs to know that the open racks do not say. */
export type Sources = {
  library: { list(): Promise<readonly Definition[]>; load(ids: readonly string[]): Promise<readonly Definition[]> };
  gear(): Promise<readonly Gear[]>;
  /** The racks the list has as deleted. */
  deleted(): Promise<ReadonlySet<string>>;
  /** Racks as they are stored, for what a deleted one would take of its desk. */
  stored(racks: readonly string[]): Promise<ReadonlyMap<string, Project>>;
  names(rack: string): string;
  /** Why nothing may be changed now, or null. */
  mayChange(): Refusal | null;
  /** Set while the modules of one rack have to stay where they are. */
  lock(): { rack: string; text: string; allows(before: Project, after: Project): boolean } | null;
  footprints(racks: ReadonlyMap<string, Project>): Promise<ReadonlyMap<string, Measured>>;
};

export type CarryOptions = {
  /** Nothing is done unless the rack at hand is still this one. */
  seen?: Project;
  /** The undo title of a change of the rack at hand alone, where it does not word itself. */
  title?: string;
  /** The id a new module gets, where the view already shows it under one. */
  newId?: string;
  /** The tags a new cable gets, as the hand carries them. */
  brings?: readonly Tag[];
};

export interface Edits {
  /** A refusal without `why` has been said by nobody yet. */
  carryOut(edit: Edit, options?: CarryOptions): Promise<Outcome>;
}

const UNCHANGED: Outcome = { done: false, refused: 'Nothing was changed', why: 'unchanged' };
const refusedBy = (refusal: Refusal): Outcome => ({ done: false, ...refusal });

export function createEdits(racks: Racks, sources: Sources): Edits {
  /** A rack being read or written takes no change, and until its desk is found it is not known what stands beside it. */
  const settled = () => {
    const { busy, snapshot } = racks.state();
    return !busy && (!snapshot || racks.deskSought());
  };
  const idle = () =>
    new Promise<void>(resolve => {
      if (settled()) return resolve();
      const stop = racks.subscribe(() => {
        if (!settled()) return;
        stop();
        resolve();
      });
    });

  /** Why this edit is not carried out as things are, or null. */
  function barred(reads: boolean, madeIn: string, { seen }: CarryOptions): Outcome | null {
    if (!reads) {
      const refusal = sources.mayChange();
      if (refusal) return refusedBy(refusal);
      const inView = racks.inView();
      if (keyOf(inView) !== madeIn) {
        const now = inView.rack === null ? 'another desk' : sources.names(inView.rack);
        return { done: false, refused: `That change was not made, because ${now} is open now` };
      }
    }
    const { snapshot, error } = racks.state();
    // Without a rack in view the desk is what is open.
    if (!snapshot && !(racks.inView().rack === null && racks.desk()))
      return { done: false, refused: error || 'No rack is open' };
    return seen && snapshot?.project !== seen ? UNCHANGED : null;
  }

  /** What is open now. */
  const look = () => ({
    rack: racks.inView().rack,
    project: racks.state().snapshot?.project,
    kept: racks.desk()?.desk,
    others: racks.others(),
  });
  type View = ReturnType<typeof look>;
  const isStill = (view: View) =>
    settled() &&
    racks.state().snapshot?.project === view.project &&
    racks.desk()?.desk === view.kept &&
    racks.others() === view.others;

  /** What the open racks and the deleted ones of the desk take of it. */
  async function measured(open: ReadonlyMap<string, Project>, away: readonly string[]) {
    const unread = away.filter(id => !open.has(id));
    return sources.footprints(unread.length ? new Map([...open, ...(await sources.stored(unread))]) : open);
  }

  async function snapshotOf(edit: Edit, view: View, { newId, brings }: CarryOptions): Promise<Snapshot> {
    const { rack, project } = view,
      // Without a rack in view the desk is there, or nothing would be open.
      desk = view.kept ?? deskOfOne(rack!),
      open = rack !== null && project ? new Map([...view.others, [rack, project]]) : view.others,
      needs = needsOf(edit, { rack, racks: open, desk });
    const deleted = needs.deleted ? await sources.deleted() : new Set<string>(),
      away = absent(desk.things, rack, deleted);
    const [full, listed, gear, footprints] = await Promise.all([
      needs.modules.length ? sources.library.load(needs.modules) : [],
      needs.library ? sources.library.list() : [],
      needs.gear ? sources.gear() : [],
      needs.footprints
        ? measured(
            open,
            away.map(thing => thing.rack!),
          )
        : new Map<string, Measured>(),
    ]);
    return {
      rack,
      racks: open,
      desk: deskInSight(desk, deleted, rack),
      away,
      gear: new Map(gear.map(device => [device.id, device])),
      library: listedModules(full, listed),
      footprints,
      deleted,
      nameOf: sources.names,
      power: rackPower,
      newId,
      brings,
    };
  }

  /** The plan of an edit, unless a rule or the rack lock is against it. */
  function judged(edit: Edit, snapshot: Snapshot): Planned | Refusal {
    const planned = plan(edit, snapshot);
    if (isRefusal(planned)) return planned;
    const lock = sources.lock(),
      after = lock && planned.racks.get(lock.rack);
    return after && !lock.allows(snapshot.racks.get(lock.rack)!, after)
      ? { refused: lock.text, why: 'rack-locked' }
      : planned;
  }

  /** A write that did not happen has left why, unless there was nothing to do. */
  function notWritten(): Outcome {
    const { error } = racks.state();
    return error ? { done: false, refused: error, why: 'failed' } : UNCHANGED;
  }

  async function write(edit: Edit, snapshot: Snapshot, options: CarryOptions): Promise<Outcome> {
    let planned: Planned | Refusal;
    try {
      planned = judged(edit, snapshot);
    } catch (cause) {
      // What the commands throw is shown by the session, as for any change; without a rack the page says it.
      if (snapshot.rack === null) racks.fail(messageOf(cause));
      else
        await racks.commit(() => {
          throw cause;
        });
      return notWritten();
    }
    if (isRefusal(planned)) return refusedBy(planned);
    const { ops, lead } = planned,
      changed = [...planned.racks.keys()],
      here = snapshot.rack;
    if (!changed.length && !ops.length) return UNCHANGED;

    let made = planned,
      refusal: Refusal | null = null;
    /** The change of one rack, planned on the project it is given. */
    const changeOf =
      (id: string): Change =>
      current => {
        if (current !== snapshot.racks.get(id)) {
          const again = judged(edit, { ...snapshot, racks: new Map(snapshot.racks).set(id, current) });
          if (isRefusal(again)) {
            refusal = again;
            return current;
          }
          made = again;
        }
        return made.racks.get(id) ?? current;
      };
    const worded = (id: string) => describeChange(snapshot.racks.get(id)!, planned.racks.get(id)!, lead) ?? '';

    let title = planned.title,
      written: boolean;
    if (changed.some(id => id !== here)) {
      title ??= options.title ?? worded(changed[0]!);
      written = await racks.changeTogether({
        desk: snapshot.desk.id,
        title,
        ops,
        members: snapshot.desk.things.flatMap(thing => thing.rack ?? []),
        racks: changed.map(id => ({ id, change: changeOf(id), arrived: [] })),
      });
    } else if (!changed.length) written = await racks.changeDesk(ops, title!);
    else if (ops.length) written = await racks.changeBoth(changeOf(changed[0]!), ops, title!);
    else {
      title = options.title ?? title;
      written = await racks.commit(changeOf(changed[0]!), lead, title ? { title } : undefined);
    }
    if (refusal) return refusedBy(refusal);
    if (!written) return notWritten();
    return {
      done: true,
      // Only a change of the rack at hand alone may come without a title.
      said: title ?? describeChange(snapshot.racks.get(changed[0]!)!, made.racks.get(changed[0]!)!, lead) ?? '',
      value: made.value,
    };
  }

  async function carry(edit: Edit, options: CarryOptions, madeIn: string): Promise<Outcome> {
    const { reads } = EDITS.find(({ name }) => name === edit.name)!;
    for (;;) {
      await idle();
      const stop = barred(reads, madeIn, options);
      if (stop) return stop;
      const view = look(),
        snapshot = await snapshotOf(edit, view, options);
      // What was read meanwhile may belong to what is no longer there.
      if (!isStill(view)) continue;
      const late = barred(reads, madeIn, options);
      if (late) return late;
      if (!reads) return write(edit, snapshot, options);
      const planned = plan(edit, snapshot);
      return isRefusal(planned) ? refusedBy(planned) : { done: true, said: '', value: planned.value };
    }
  }

  let last: Promise<unknown> = Promise.resolve();
  return {
    carryOut(edit, options = {}) {
      const madeIn = keyOf(racks.inView());
      const outcome = last
        .then(() => carry(edit, options, madeIn))
        .catch((cause): Outcome => ({ done: false, refused: messageOf(cause) }));
      last = outcome;
      return outcome;
    },
  };
}
