import { useEffect, useMemo, useState } from 'react';
import type { PlanningWorkspace, Project, RackVersion } from '../../generated/contracts';
import { Button, Choice, Empty, Sheet } from '../../design';
import { HISTORY, type Action, type Workbench } from '../../workbench/api';
import { compareRacks, isBuiltAlike, isSame, type RackComparison } from '../model/compareRacks';
import { comparisonPicture, type Side } from '../model/comparisonPicture';
import { rackOf } from '../model/racks';
import { versions } from '../model/workspace';
import { AS_LOCKED } from '../store/planningClient';
import { useVersionProject } from '../store/useVersionProject';
import type { Planner } from '../usePlanner';
import { Differences } from './Differences';
import { useScenery } from './useScenery';

const COMPARE = 'planning.compare';
export type Pair = { before: string; after: string };

const isVariationOf = (workspace: PlanningWorkspace, id: string, rackId: string) => {
  const version = workspace.versions.find(item => item.id === id);
  return !!version && version.id !== rackId && rackOf(workspace, version).id === rackId;
};

/**
 * What is there now comes first: the locked rack, or else a rack before its variation, or else the other one before the
 * open one. The second one is the plan.
 */
function inOrder(workspace: PlanningWorkspace, open: string, other: string): Pair {
  const locked = workspace.realRack?.versionId,
    before = locked === open || locked === other ? locked : isVariationOf(workspace, other, open) ? open : other;
  return { before, after: before === open ? other : open };
}

/** What the open rack is compared with at first: the rack it is a variation of, or else its latest variation. */
function likeliest(
  workspace: PlanningWorkspace,
  open: RackVersion,
  others: readonly RackVersion[],
): RackVersion | undefined {
  return (
    others.find(({ id }) => id === rackOf(workspace, open).id) ??
    others.findLast(({ id }) => isVariationOf(workspace, id, open.id)) ??
    others[0]
  );
}

/** While the real rack is locked it is patched every day, so cables and controls say nothing about another program. */
const withoutPatch = (comparison: RackComparison, wanted: boolean): RackComparison =>
  wanted ? { ...comparison, cables: [], controls: [] } : comparison;

/** The same question over time: what changed in the open rack since earlier. */
const ThroughChanges = ({ onClick }: { onClick(): void }) => (
  <div className="planning-actions">
    <Button icon="undo" keys={['Z']} onClick={onClick}>
      Go through what changed
    </Button>
  </div>
);

/** Lays two racks over each other: the rack shows one of them with everything marked that is different in the other. */
export function useCompareSheet(workbench: Workbench, planner: Planner | null, rebuild: (pair: Pair) => void) {
  const [otherId, setOther] = useState<string | null>(null),
    [side, setSide] = useState<Side>('after'),
    /** Set while it is asked whether the locked rack has been rebuilt already. */
    [asking, setAsking] = useState(false);
  const rack = workbench.rack,
    at = (rack && planner?.open) || null;
  const isOpen = workbench.sheet === COMPARE,
    others = planner && at ? versions(planner.workspace).filter(({ id }) => id !== at.id) : [];
  const other =
    planner && at ? (others.find(({ id }) => id === otherId) ?? likeliest(planner.workspace, at, others)) : undefined;
  const real = planner?.workspace.realRack,
    sinceLocked = otherId === AS_LOCKED && !!real && !real.unlocked;
  const pair =
      !isOpen || !planner || !at
        ? null
        : sinceLocked
          ? { before: AS_LOCKED, after: real.versionId }
          : other
            ? inOrder(planner.workspace, at.id, other.id)
            : null,
    open = at && { id: at.id, project: rack!.project };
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
    cables: pointedCable ? [pointedCable] : null,
    light: { look: 'compare', instanceIds: changed },
  });

  useEffect(() => setAsking(false), [isOpen, pair?.before, pair?.after]);

  if (!planner || !rack || !at) return { actions: [], sheet: null, compareOutside: () => undefined };
  const { openSheet, camera } = workbench,
    { history } = rack,
    changes = history.past.length + history.future.length > 0;
  const show = (id: string | null) => {
    setOther(id);
    setSide('after');
    openSheet(COMPARE);
  };
  const compareOutside = () => show(AS_LOCKED);
  const flip = () => setSide(current => (current === 'after' ? 'before' : 'after'));
  const during = { during: COMPARE, group: 'Plan' } as const;
  const actions: Action[] = [
    // Only offered if there is something to compare: another rack, or the changes of this one.
    ...(others.length || changes
      ? [
          {
            id: 'planning.compare',
            title: 'Compare with another rack…',
            inMenu: 'Compare with…',
            words: 'difference changes moves variation',
            group: 'Plan',
            keys: ['m'],
            run: () => show(otherId === AS_LOCKED ? null : otherId),
          } satisfies Action,
        ]
      : []),
    {
      id: 'planning.compare.flip',
      title: 'Show the other side',
      keys: ['x', 'arrowleft', 'arrowright'],
      run: flip,
      ...during,
    },
    {
      id: 'planning.compare.next',
      title: 'Compare with the next rack',
      keys: ['m'],
      when: () => !sinceLocked && others.length > 1,
      run: () => setOther(others[(others.indexOf(other!) + 1) % others.length]!.id),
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
  if (!pair)
    return {
      actions,
      compareOutside,
      sheet: isOpen ? (
        <Sheet size="beside" title="Compare" onClose={() => openSheet(null)}>
          <div data-testid="planning-compare">
            <Empty title="No other rack yet" text="Duplicate this one to try something on a variation." />
            {changes && <ThroughChanges onClick={() => openSheet(HISTORY)} />}
          </div>
        </Sheet>
      ) : null,
    };

  const goTo = (instanceIds: readonly string[], wanted: Side) => {
    setSide(wanted);
    camera(instanceIds.length ? { to: 'modules', instanceIds: [...new Set(instanceIds)] } : { to: 'rack' });
  };
  /** Asks first if the locked rack would have to be built differently. */
  const makeLike = async () => {
    if (await planner.needsRebuilding(pair.before, pair.after).catch(() => false)) setAsking(true);
    else await planner.makeLike(pair.before, pair.after);
  };
  const listed = planner.families.flatMap(({ rack, variations }) =>
    [rack, ...variations]
      .filter(({ id }) => id !== at.id)
      .map(version => ({ id: version.id, name: version === rack ? version.name : `– ${version.name}` })),
  );
  return {
    actions,
    compareOutside,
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
                {listed.map(({ id, name }) => (
                  <option key={id} value={id}>
                    {name}
                  </option>
                ))}
              </select>
            </label>
          )}
          {problem ? (
            <Empty title="This rack cannot be shown" text={problem} />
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
              {!sinceLocked && !isBuiltAlike(comparison) && !asking && (
                <div className="planning-actions">
                  <Button look="main" icon="guide" keys={['T']} onClick={() => rebuild(pair)}>
                    Rebuild it step by step
                  </Button>
                </div>
              )}
            </>
          )}
          {!sinceLocked &&
            comparison &&
            !isSame(comparison) &&
            (asking ? (
              <section className="planning-question" role="alertdialog" aria-label="Is it really built like this?">
                <p>
                  The modules of {nameOf(pair.before)} are locked. Have you rebuilt it like {nameOf(pair.after)}?
                </p>
                <Button look="main" onClick={() => void planner.makeLike(pair.before, pair.after)}>
                  Yes, take it over
                </Button>
                <Button onClick={() => rebuild(pair)}>Not yet, show what to change</Button>
              </section>
            ) : (
              <div className="planning-actions">
                <Button onClick={() => void makeLike()}>
                  Make {nameOf(pair.before)} like {nameOf(pair.after)}
                </Button>
              </div>
            ))}
          {!sinceLocked && changes && <ThroughChanges onClick={() => openSheet(HISTORY)} />}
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
