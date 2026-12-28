import { useEffect, useRef, useState } from 'react';
import type { Action, Workbench } from '../../workbench/api';
import { NOTHING } from '../../model/selection';
import type { Planner } from '../usePlanner';
import { GuideSheet } from './GuideSheet';
import { isLongNote } from './GuideWords';
import type { Pair } from './useCompareSheet';
import { useGuideSteps } from './useGuideSteps';
import { useScenery } from './useScenery';

const GUIDE = 'planning.guide';

/** Leads through a patch, or through the way from one version to another, one thing at a time at the real rack. */
export function useGuideSheet(workbench: Workbench, planner: Planner | null) {
  const [asked, setPair] = useState<Pair | null>(null),
    [ticked, setTicked] = useState<ReadonlySet<string>>(new Set()),
    [at, setAt] = useState<string | null>(null),
    [printing, setPrinting] = useState(false);
  const list = useRef<HTMLDivElement>(null),
    [listed, setListed] = useState(false),
    [wholeNote, setWholeNote] = useState(false);
  const isOpen = workbench.sheet === GUIDE,
    { rack } = workbench,
    // A rebuild is of the rack in view, so it goes with that one.
    pair = rack ? asked : null;
  const guide = useGuideSteps(workbench, planner, isOpen, pair, at, ticked),
    { steps, step, index, subject, shown } = guide;
  /** Of a step elsewhere on the desk, the rack at hand holds nothing or one end. */
  const inRack = step?.instanceIds.filter(id => rack?.project.instances.some(instance => instance.id === id)) ?? [],
    /* A rebuild is of the rack at hand alone. */
    elsewhere = !pair && !!step?.ends && inRack.length < step.instanceIds.length;
  useScenery(workbench, isOpen, {
    shown,
    cables: step ? (step.cableId ? [step.cableId] : []) : null,
    // Elsewhere on the desk the room keeps its light, which shows the jacks there.
    light: step && !elsewhere ? { look: 'guide', instanceIds: inRack } : null,
  });
  useEffect(() => setWholeNote(false), [step?.key]);
  useEffect(() => {
    if (!isOpen || !step) return;
    list.current?.querySelector('[aria-pressed=true]')?.scrollIntoView({ block: 'nearest' });
    workbench.select(NOTHING);
    workbench.camera(
      elsewhere ? { to: 'jacks', jacks: step.ends!.map(end => end.jack) } : { to: 'modules', instanceIds: inRack },
    );
  }, [isOpen, step?.key, listed]);
  useEffect(() => {
    if (isOpen)
      return () => {
        workbench.select(NOTHING);
        workbench.camera({ to: 'rack' });
        setPrinting(false);
        setListed(false);
      };
  }, [isOpen]);

  if (!planner) return { actions: [], sheet: null, rebuild: () => undefined };
  const begin = (next: Pair | null) => {
    setPair(next);
    setAt(null);
    workbench.openSheet(GUIDE);
  };
  const go = (by: number) => {
    const next = steps?.[Math.max(0, Math.min(steps.length - 1, index + by))];
    if (next) setAt(next.key);
  };
  const tick = (keys: readonly string[], isDone: boolean) => {
    if (subject !== null) return void planner.markDone(subject, keys, isDone);
    setTicked(current => {
      const next = new Set(current);
      for (const key of keys) next[isDone ? 'add' : 'delete'](key);
      return next;
    });
  };
  const mark = (isDone: boolean) => {
    if (!step) return;
    tick([step.key], isDone);
    if (isDone) go(1);
    else setAt(step.key);
  };
  const restart = () => {
    setAt(steps?.[0]?.key ?? null);
    tick(steps?.map(({ key }) => key) ?? [], false);
  };
  const during = { during: GUIDE, group: 'Plan', when: () => !!step } as const;
  const actions: Action[] = [
    // The guide is for a patch at a real rack.
    ...(rack
      ? ([
          {
            id: 'planning.guide',
            title: 'Patch guide',
            detail: 'One cable after the other, to follow at the real rack',
            words: 'step by step walkthrough walk through plug in tutorial checklist',
            group: 'Plan',
            keys: ['t'],
            when: () => workbench.wiring.project.patch.connections.length > 0,
            run: () => begin(null),
          },
          {
            id: 'planning.print',
            title: 'Print a patch sheet',
            detail: 'All cables as a list on paper',
            words: 'paper pdf a4',
            group: 'Plan',
            when: () => workbench.wiring.project.patch.connections.length > 0,
            run: () => {
              begin(null);
              setPrinting(true);
            },
          },
        ] satisfies Action[])
      : []),
    { id: 'planning.guide.done', title: 'Done, go on', keys: ['enter', ' '], run: () => mark(true), ...during },
    {
      id: 'planning.guide.undone',
      title: 'Not done after all',
      keys: ['backspace'],
      run: () => mark(false),
      ...during,
    },
    {
      id: 'planning.guide.next',
      title: 'Next step',
      keys: ['arrowright', 'arrowdown'],
      repeats: true,
      run: () => go(1),
      ...during,
    },
    {
      id: 'planning.guide.previous',
      title: 'Previous step',
      keys: ['arrowleft', 'arrowup'],
      repeats: true,
      run: () => go(-1),
      ...during,
    },
    { id: 'planning.guide.list', title: 'Show all steps', keys: ['l'], run: () => setListed(on => !on), ...during },
    {
      id: 'planning.guide.note',
      title: 'Read the whole note',
      keys: ['n'],
      run: () => setWholeNote(on => !on),
      ...during,
      when: () => isLongNote(step?.note),
    },
    { id: 'planning.guide.print', title: 'Print these steps', keys: ['p'], run: () => setPrinting(true), ...during },
  ];
  return {
    actions,
    rebuild: begin,
    sheet: isOpen ? (
      <GuideSheet
        workbench={workbench}
        planner={planner}
        pair={pair}
        at={guide}
        listed={{ on: listed, set: setListed }}
        wholeNote={{ on: wholeNote, set: setWholeNote }}
        printing={{ on: printing, set: setPrinting }}
        list={list}
        onGoTo={setAt}
        onGo={go}
        onDone={() => mark(true)}
        onRestart={restart}
      />
    ) : null,
  };
}
