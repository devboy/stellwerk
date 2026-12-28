import { useEffect, useMemo, useState } from 'react';
import type { Project } from '../../generated/contracts';
import { compareRacks, comparisonPicture, historyStates, type RackComparison } from '../../planning';
import { HISTORY, type Action, type Feature, type Workbench } from '../../workbench/api';
import { keyNames } from '../../workbench/keys';
import { Timeline } from './Timeline';

/** The modules a change is about: moved ones, and those at either end of a cable that came, went or was moved. */
const touched = ({ modules, cables, controls }: RackComparison) => [
  ...new Set([
    ...[...modules, ...controls].map(({ instanceId }) => instanceId),
    ...cables.flatMap(({ before, after }) =>
      [before, after].flatMap(cable => (cable ? [cable.from.instanceId, cable.to.instanceId] : [])),
    ),
  ]),
];

/**
 * Leads through everything that can be undone or redone, live in the rack. Looking changes nothing; bringing a state back
 * is one save and one step to undo.
 */
export function useTimeline(workbench: Workbench): Feature {
  const { rack, sheet, openSheet, show, light, showCables, canChange, shown } = workbench,
    open = !!rack && sheet === HISTORY;
  const project = rack?.project,
    past = rack?.history.past,
    future = rack?.history.future;
  const states = useMemo(
      () => (open && project ? historyStates(past!, project, future!) : []),
      [open, past, project, future],
    ),
    now = states.findIndex(({ current }) => current);
  const [chosen, setChosen] = useState<number | null>(null),
    at = Math.max(0, Math.min(states.length - 1, chosen ?? now));
  const [wanted, setWanted] = useState<Project | null>(null);

  /** The state itself, with everything marked that led to it. */
  const picture = useMemo(() => {
    const state = states[at],
      before = states[at - 1];
    if (!state || state.current) return null;
    if (!before) return { shown: { project: state.project, marks: [], name: state.text }, modules: [], cables: null };
    const comparison = compareRacks(before.project, state.project);
    const cables = new Set(comparison.cables.flatMap(({ after }) => after?.id ?? []));
    return {
      shown: {
        ...comparisonPicture(
          { before: { name: '', project: before.project }, after: { name: state.text, project: state.project } },
          comparison,
          'after',
        ),
        project: state.project,
      },
      modules: touched(comparison),
      cables: cables.size ? cables : null,
    };
  }, [states, at]);
  useEffect(() => {
    if (open) show(picture?.shown ?? null);
  }, [open, picture]);
  useEffect(() => {
    if (open) light(picture ? { look: 'choose', instanceIds: picture.modules } : null);
  }, [open, picture]);
  useEffect(() => {
    if (open) showCables(picture?.cables ?? null);
  }, [open, picture]);
  useEffect(() => {
    if (open)
      return () => {
        show(null);
        light(null);
        showCables(null);
        setChosen(null);
      };
  }, [open]);
  // The rack has to show the saved state again before anything can be saved.
  useEffect(() => {
    if (!wanted || shown || !canChange) return;
    setWanted(null);
    void rack?.change(() => wanted);
  }, [wanted, shown, canChange]);
  if (!rack) return { actions: [] };

  const go = (index: number) => setChosen(Math.max(0, Math.min(states.length - 1, index)));
  const bringBack = () => {
    const state = states[at];
    if (!state || state.current) return;
    setWanted(state.project);
    openSheet(null);
  };
  const inside = { group: 'Plan', during: HISTORY } as const;
  const actions: Action[] = [
    {
      id: 'history.open',
      title: 'Go through what changed',
      words: 'history time undo scrub back',
      group: 'Plan',
      keys: ['z'],
      when: () => rack.history.past.length + rack.history.future.length > 0 && !shown,
      run: () => openSheet(HISTORY),
    },
    {
      ...inside,
      id: 'history.back',
      title: 'One change back',
      keys: ['arrowleft'],
      repeats: true,
      when: () => at > 0,
      run: () => go(at - 1),
      hint: { label: 'Earlier', rank: 0 },
    },
    {
      ...inside,
      id: 'history.on',
      title: 'One change on',
      keys: ['arrowright'],
      repeats: true,
      when: () => at < states.length - 1,
      run: () => go(at + 1),
      hint: { label: 'Later', rank: 1 },
    },
    { ...inside, id: 'history.first', title: 'The oldest state', keys: ['home'], run: () => go(0) },
    { ...inside, id: 'history.now', title: 'As it is now', keys: ['end', '0'], run: () => go(now) },
    {
      ...inside,
      id: 'history.return',
      title: 'Bring this state back',
      keys: ['enter'],
      when: () => at !== now,
      run: bringBack,
    },
    { ...inside, id: 'history.close', title: 'Back to the rack', keys: ['z'], run: () => openSheet(null) },
  ];
  const hints = actions
    .filter(({ during, hint, when }) => during && hint && (!when || when()))
    .map(({ id, keys, hint, run }) => ({ id, keys: keyNames(keys![0]!), label: hint!.label, run }));
  return {
    actions,
    layer: open && states.length > 0 && (
      <Timeline moments={states} at={at} hints={hints} onGo={go} onReturn={bringBack} onClose={() => openSheet(null)} />
    ),
  };
}
