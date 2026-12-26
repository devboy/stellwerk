import { useMemo, useState } from 'react';
import type { PlanningWorkspace, Project } from '../../generated/contracts';
import { Button, Choice, Empty, ListRow, Sheet, Swatch } from '../../design';
import type { Action, Workbench } from '../../workbench/api';
import {
  compareRacks,
  isBuiltAlike,
  isSame,
  type ControlChange,
  type ModuleChange,
  type RackComparison,
} from '../model/compareRacks';
import { comparisonPicture, type Side } from '../model/comparisonPicture';
import { createPlaces } from '../model/places';
import { RACK_ID } from '../model/workspace';
import { AS_LOCKED } from '../store/planningClient';
import { useVersionProject } from '../store/useVersionProject';
import type { Planner } from '../usePlanner';
import { Rows } from './parts';
import { useScenery } from './useScenery';
import { counted } from '../../model/counted.ts';

const COMPARE = 'planning.compare';
export type Pair = { before: string; after: string };

/** What is there now comes first: the real rack, or else the current one. The other one is the plan. */
function inOrder({ realRack }: PlanningWorkspace, one: string, other: string): Pair {
  const known = [realRack?.versionId, RACK_ID].find(id => id === one || id === other) ?? other;
  return { before: known, after: known === one ? other : one };
}

/** While the real rack is locked it is patched every day, so cables and controls say nothing about another program. */
const withoutPatch = (comparison: RackComparison, wanted: boolean): RackComparison =>
  wanted ? { ...comparison, cables: [], controls: [] } : comparison;

const MODULE_WORDS: Record<ModuleChange['kind'], string> = {
  added: 'New',
  removed: 'Taken out',
  moved: 'Moved',
  turned: 'Turned',
  refaced: 'New panel',
};
const CABLE_WORDS = {
  added: 'New',
  removed: 'Taken out',
  moved: 'Goes elsewhere',
  recoloured: 'Other colour',
} as const;
const valueText = (value: ControlChange['before']) => (value === undefined ? 'not noted' : String(value));

function Differences({
  before,
  after,
  comparison,
  goTo,
  point,
}: {
  before: Project;
  after: Project;
  comparison: RackComparison;
  goTo(instanceIds: readonly string[], side: Side): void;
  point(cableId: string | null): void;
}) {
  const was = useMemo(() => createPlaces(before), [before]),
    is = useMemo(() => createPlaces(after), [after]);
  const { modules, cables, controls, enclosure } = comparison;
  const way = ({ kind, instanceId, from, to }: ModuleChange) =>
    kind === 'turned' || kind === 'refaced'
      ? is.of(instanceId)
      : [from ? was.at(from) : kind === 'removed' ? was.of(instanceId) : null, to ? is.at(to) : is.of(instanceId)]
          .filter(Boolean)
          .join(' → ');
  return (
    <Rows label="Differences">
      {modules.length > 0 && (
        <section>
          <h3 className="k-heading">{counted(modules.length, 'module')}</h3>
          {modules.map(change => (
            <ListRow
              key={change.instanceId}
              title={change.name}
              detail={way(change)}
              fact={MODULE_WORDS[change.kind]}
              onClick={() => goTo([change.instanceId], change.to ? 'after' : 'before')}
            />
          ))}
        </section>
      )}
      {cables.length > 0 && (
        <section>
          <h3 className="k-heading">{counted(cables.length, 'cable')}</h3>
          {cables.map(({ kind, id, name, before: old, after: now }) => (
            <ListRow
              key={`${kind}:${id}`}
              title={name}
              fact={CABLE_WORDS[kind]}
              picture={<Swatch color={(now ?? old)!.color ?? ''} name="" />}
              onPoint={pointed => point(pointed ? (now ? id : `removed:${id}`) : null)}
              onClick={() => {
                const { from, to } = (now ?? old)!;
                goTo([from.instanceId, to.instanceId], now ? 'after' : 'before');
              }}
            />
          ))}
        </section>
      )}
      {controls.length > 0 && (
        <section>
          <h3 className="k-heading">{counted(controls.length, 'control')}</h3>
          {controls.map(control => (
            <ListRow
              key={`${control.instanceId}.${control.controlId}`}
              title={`${control.module} ${control.label}`}
              detail={`${valueText(control.before)} → ${valueText(control.after)}`}
              onClick={() => goTo([control.instanceId], 'after')}
            />
          ))}
        </section>
      )}
      {enclosure.length > 0 && (
        <section>
          <h3 className="k-heading">The case</h3>
          {enclosure.map(({ name, before: old, after: now }) => (
            <ListRow
              key={name}
              title={name}
              detail={`${old ?? 'not there'} → ${now ?? 'not there'}`}
              onClick={() => goTo([], now ? 'after' : 'before')}
            />
          ))}
        </section>
      )}
    </Rows>
  );
}

/** Lays two versions over each other: the rack shows one of them with everything marked that is different in the other. */
export function useCompareSheet(workbench: Workbench, planner: Planner | null, rebuild: (pair: Pair) => void) {
  const [otherId, setOther] = useState<string | null>(null),
    [side, setSide] = useState<Side>('after');
  const isOpen = workbench.sheet === COMPARE,
    others = planner?.versions.filter(({ id }) => id !== planner.open.id) ?? [];
  const other = others.find(({ id }) => id === otherId) ?? others.find(({ id }) => id === RACK_ID) ?? others.at(-1);
  const real = planner?.workspace.realRack,
    sinceLocked = otherId === AS_LOCKED && !!real && !real.unlocked;
  const pair =
      !isOpen || !planner
        ? null
        : sinceLocked
          ? { before: AS_LOCKED, after: real.versionId }
          : other
            ? inOrder(planner.workspace, planner.open.id, other.id)
            : null,
    open = planner && { id: planner.open.id, project: workbench.project };
  const before = useVersionProject(pair?.before ?? null, open),
    after = useVersionProject(pair?.after ?? null, open),
    problem = before.problem ?? after.problem;
  const nameOf = (id: string) =>
    id === AS_LOCKED ? 'When it was locked' : (planner?.versions.find(version => version.id === id)?.name ?? '');
  const comparison = useMemo(
    () =>
      before.project && after.project ? withoutPatch(compareRacks(before.project, after.project), sinceLocked) : null,
    [before.project, after.project, sinceLocked],
  );
  const picture = useMemo(
    () =>
      pair && comparison && before.project && after.project
        ? comparisonPicture(
            {
              before: { name: nameOf(pair.before), project: before.project },
              after: { name: nameOf(pair.after), project: after.project },
            },
            comparison,
            side,
          )
        : null,
    [comparison, side],
  );
  const [pointedCable, setPointedCable] = useState<string | null>(null);
  const changed = comparison
    ? [
        ...new Set([
          ...comparison.modules.map(({ instanceId }) => instanceId),
          ...comparison.controls.map(({ instanceId }) => instanceId),
        ]),
      ]
    : [];
  useScenery(workbench, isOpen, {
    shown: picture,
    whole: true,
    cables: pointedCable ? [pointedCable] : null,
    light: { look: 'compare', instanceIds: changed },
  });

  if (!planner) return { actions: [], sheet: null, compareWith: () => undefined };
  const { openSheet, camera } = workbench;
  const compareWith = (id: string) => {
    if (id !== planner.open.id) setOther(id);
    setSide('after');
    openSheet(COMPARE);
  };
  const flip = () => setSide(current => (current === 'after' ? 'before' : 'after'));
  const during = { during: COMPARE, group: 'Plan' } as const;
  const actions: Action[] = [
    {
      id: 'planning.compare',
      title: 'Compare two versions',
      words: 'difference changes moves',
      group: 'Plan',
      keys: ['m'],
      run: () => {
        if (others.length) compareWith(other!.id);
        else workbench.notify({ text: 'There is only one version so far. Try an idea first.' });
      },
    },
    {
      id: 'planning.compare.flip',
      title: 'Show the other side',
      keys: ['x', 'arrowleft', 'arrowright'],
      run: flip,
      ...during,
    },
    {
      id: 'planning.compare.next',
      title: 'Compare with the next version',
      keys: ['m'],
      when: () => !sinceLocked && others.length > 1,
      run: () => {
        setOther(others[(others.indexOf(other!) + 1) % others.length]!.id);
      },
      ...during,
    },
    {
      id: 'planning.compare.rebuild',
      title: 'Rebuild it step by step',
      keys: ['t'],
      when: () => !sinceLocked && !!comparison && !isBuiltAlike(comparison),
      run: () => rebuild(pair!),
      ...during,
    },
  ];
  if (!pair) return { actions, compareWith, sheet: null };

  const goTo = (instanceIds: readonly string[], wanted: Side) => {
    setSide(wanted);
    camera(instanceIds.length ? { to: 'modules', instanceIds: [...new Set(instanceIds)] } : { to: 'rack' });
  };
  return {
    actions,
    compareWith,
    sheet: (
      <Sheet
        size="beside"
        title="Compare"
        detail={
          sinceLocked
            ? `What another program changed in ${nameOf(pair.after)}`
            : `From ${nameOf(pair.before)} to ${nameOf(pair.after)}`
        }
        onClose={() => openSheet(null)}
      >
        <div data-testid="planning-compare">
          <div className="planning-actions planning-actions--first">
            <Choice<Side>
              label="What the rack shows"
              value={side}
              onChange={setSide}
              options={[
                { value: 'before', label: nameOf(pair.before) },
                { value: 'after', label: nameOf(pair.after) },
              ]}
            />
          </div>
          {!sinceLocked && others.length > 1 && (
            <label className="planning-other">
              <span>Compared with</span>
              <select value={other!.id} onChange={event => setOther(event.target.value)}>
                {others.map(({ id, name }) => (
                  <option key={id} value={id}>
                    {name}
                  </option>
                ))}
              </select>
            </label>
          )}
          {problem ? (
            <Empty title="This version cannot be shown" text={problem} />
          ) : !comparison ? (
            <p className="k-small" role="status">
              Loading…
            </p>
          ) : isSame(comparison) ? (
            <Empty
              title={sinceLocked ? 'Modules and case are the same' : 'No difference'}
              text={
                sinceLocked
                  ? 'Only a detail of a module, like its width or status, is different.'
                  : 'Modules, cables, noted controls and the case are the same in both.'
              }
            />
          ) : (
            <>
              <Differences
                before={before.project!}
                after={after.project!}
                comparison={comparison}
                goTo={goTo}
                point={setPointedCable}
              />
              {!sinceLocked && !isBuiltAlike(comparison) && (
                <div className="planning-actions">
                  <Button look="main" icon="guide" keys={['T']} onClick={() => rebuild(pair)}>
                    Rebuild it step by step
                  </Button>
                </div>
              )}
            </>
          )}
          {sinceLocked && (
            <div className="planning-actions">
              <Button
                look="main"
                onClick={() =>
                  void planner.acceptChange().then(done => {
                    if (done) openSheet(null);
                  })
                }
              >
                That is fine
              </Button>
            </div>
          )}
        </div>
      </Sheet>
    ),
  };
}
