import { useState } from 'react';
import { Button, Choice, Sheet } from '../../design';
import type { Thing } from '../../generated/contracts';
import { describeChange } from '../../model/changeSummary';
import { counted } from '../../model/counted';
import { deskWords } from '../../model/desk/arrival';
import { endName } from '../../model/desk/cables';
import type { Workbench } from '../../workbench/api';
import { sameBuild } from '../model/build';
import { compareRacks, type RackComparison } from '../model/compareRacks';
import {
  asks,
  deskHere,
  deskName,
  meets,
  onOwnDesk,
  proposed,
  unread,
  type DeskArrival,
  type Member,
  type RackChoice,
} from '../model/deskArrival';
import { isLocked } from '../model/workspace';
import { lostOnDesk } from '../store/deskFile';
import type { Planner } from '../usePlanner';
import { LostCables } from './LostCables';
import { when } from './parts';

const DESK_FILE = 'planning.desk-file';

type Asked = { arrival: DeskArrival; savedAt: string; lost: ReadonlyMap<string, readonly string[]> };

const SAID = {
  new: 'New to you. It joins your racks.',
  same: 'You have it as it is.',
  further: 'Newer than yours, which you have not changed since.',
  older: 'Older than yours.',
  both: 'You have both changed it.',
  unlinked: '',
} as const;

/** A few words on how much differs, and what the last of it was. */
function summed(seen: Member['seen'], member: Member, comparison: RackComparison | null) {
  if (!seen || !comparison) return null;
  const { modules, cables, controls, enclosure } = comparison;
  const counts = [
    modules.length && counted(modules.length, 'module'),
    cables.length && counted(cables.length, 'cable'),
    controls.length && counted(controls.length, 'knob'),
    enclosure.length && 'the case',
  ].filter(Boolean);
  return counts.length
    ? `Differs in ${counts.join(', ')}.`
    : (describeChange(seen, member.found.taken!) ?? 'Only a detail is different.');
}

/** A desk from a file that touches what is here: all of it on one sheet, and taken or left as one step. */
export function useDeskFileSheet(workbench: Workbench, planner: Planner | null) {
  const [asked, setAsked] = useState<Asked | null>(null),
    [choices, setChoices] = useState<ReadonlyMap<string, RackChoice>>(new Map()),
    [takesDesk, setTakesDesk] = useState(true);
  const { openSheet } = workbench;
  /** Whether theirs would change the locked modules of one's own. */
  const lockedOut = ({ found, seen }: Member) =>
    !!planner && !!seen && isLocked(planner.workspace, found.target!) && !sameBuild(seen, found.taken!);

  const ask = async (arrival: DeskArrival, savedAt: string) => {
    const lost = await Promise.all(
      arrival.members
        .filter(asks)
        .map(async ({ id, found, seen }) => [id, await lostOnDesk(found.target!, seen!, found.taken!)] as const),
    );
    setAsked({ arrival, savedAt, lost: new Map(lost) });
    setChoices(new Map(arrival.members.map(member => [member.id, proposed(member, lockedOut(member))])));
    setTakesDesk(true);
    openSheet(DESK_FILE);
    workbench.camera({ to: 'desk' });
  };
  if (workbench.sheet !== DESK_FILE || !asked || !planner) return { ask, sheet: null };

  const { arrival, savedAt, lost } = asked,
    { desk, members, gear, file } = arrival,
    { mine, next } = deskHere(arrival),
    differences = onOwnDesk(arrival),
    versions = planner.workspace.versions;
  const theirName = (rack: string) => members.find(member => rack === unread(member.id))?.found.name;
  const nameOf = (thing: Thing) =>
    thing.gear
      ? (gear.get(thing.gear)?.model ?? thing.gear)
      : (versions.find(({ id }) => id === thing.rack)?.name ?? theirName(thing.rack!) ?? 'a rack');
  /** Names a jack on either desk, by the racks as they are on it. */
  const parts = {
    things: [...next.things, ...(mine?.things ?? []).filter(thing => !next.things.some(t => t.id === thing.id))],
    project: (rack: string) => {
      const member = members.find(({ id, found }) => rack === unread(id) || found.target === rack);
      return member?.found.taken ?? member?.seen;
    },
    gear: (id: string) => gear.get(id),
  };
  const words = deskWords(next, differences, nameOf, end => endName(parts, end));
  const title = deskName(arrival, rack => versions.find(({ id }) => id === rack)?.name);
  const open = () => {
    openSheet(null);
    void planner.openDesk(arrival, choices, takesDesk);
  };
  return {
    ask,
    sheet: (
      <Sheet
        size="beside"
        title={title}
        detail={`A desk from ${file.name}${savedAt ? `, saved ${when(savedAt)}` : ''}.`}
        foot={
          <div className="planning-actions">
            <Button look="main" onClick={open}>
              Open it
            </Button>
            <Button onClick={() => openSheet(null)}>Cancel</Button>
          </div>
        }
        onClose={() => openSheet(null)}
      >
        <div className="planning-desk-file" data-testid="planning-desk-file">
          {members.map(member => {
            const { id, found, seen } = member,
              comparison = seen ? compareRacks(seen, found.taken!) : null,
              locked = lockedOut(member),
              name = versions.find(version => version.id === found.target)?.name ?? found.name;
            return (
              <section key={id} className="planning-group">
                <h3 className="k-heading">{name}</h3>
                <p>
                  {SAID[found.relation!]} {summed(seen, member, comparison)}
                </p>
                {asks(member) && (
                  <Choice<RackChoice>
                    label={`What happens to ${name}`}
                    value={choices.get(id)!}
                    onChange={choice => setChoices(current => new Map(current).set(id, choice))}
                    options={[
                      ...(locked ? [] : [{ value: 'take' as const, label: 'Take it' }]),
                      { value: 'variation', label: 'As a variation' },
                      { value: 'keep', label: 'Keep yours' },
                    ]}
                  />
                )}
                {locked && <p className="k-small">Its modules are locked. Unlock them to take it.</p>}
                {choices.get(id) === 'take' && <LostCables names={lost.get(id) ?? []} />}
                {found.replaced.length > 0 && choices.get(id) === 'take' && (
                  <p className="planning-warning">
                    <span>Your own would change to theirs: {found.replaced.join(', ')}</span>
                  </p>
                )}
              </section>
            );
          })}
          <section className="planning-group">
            <h3 className="k-heading">On the desk</h3>
            {!mine ? (
              <p>It comes as a desk of its own: {desk.things.map(nameOf).join(', ')}.</p>
            ) : words.length ? (
              <>
                <ul>
                  {words.map(line => (
                    <li key={line}>{line}</li>
                  ))}
                </ul>
                <Choice<'theirs' | 'mine'>
                  label="Which desk stays"
                  value={takesDesk ? 'theirs' : 'mine'}
                  onChange={value => setTakesDesk(value === 'theirs')}
                  options={[
                    { value: 'theirs', label: 'Theirs' },
                    { value: 'mine', label: 'Yours' },
                  ]}
                />
              </>
            ) : (
              <p>Everything stands and is plugged as on yours.</p>
            )}
          </section>
          <p className="k-small">One Undo takes it back. New racks stay in your list.</p>
        </div>
      </Sheet>
    ),
  };
}
