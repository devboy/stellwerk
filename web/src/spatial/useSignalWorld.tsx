import { useEffect, useMemo, useRef, useState } from 'react';
import { SIGNAL_SHEET, type Action, type Feature, type Workbench } from '../workbench/api';
import { keyNames } from '../workbench/keys';
import { jackOf } from '../views/rackGesture';
import type { SignalPort } from '../rack3d/view/specialViews';
import { followStream, type Step } from './signal/followStream';
import { cableKindNames, cablesOfKind } from './signal/kindCables';
import { KINDS, type SignalKind } from './signal/signalKinds';
import { SignalLayer } from './signal/SignalLayer';
import { readSignals } from './signal/signalGraph';
import { streamTags } from './signal/streamTags';

/** The signal world is open while the workbench shows it as its sheet. */

const STEPS: readonly [key: string, step: Step, title: string][] = [
  ['arrowright', 'onwards', 'Follow the signal'],
  ['arrowleft', 'back', 'Go back to where the signal comes from'],
  ['arrowdown', 'next beside', 'Next cable from the same module'],
  ['arrowup', 'previous beside', 'Previous cable from the same module'],
];

/** Shows how the signal flows through the patch. It only looks: what is patched here is patched as anywhere else. */
export function useSignalWorld(workbench: Workbench): Feature {
  const {
    rack,
    wiring,
    sheet,
    openSheet,
    view,
    setView,
    hand,
    selection,
    animations,
    showCables,
    focusedId,
    scene3D,
    tagFilter,
  } = workbench;
  const { project } = wiring,
    open = sheet === SIGNAL_SHEET,
    signal = useSignalPort(scene3D, open);
  const [followed, setFollowed] = useState<string | null>(null);
  const graph = useMemo(() => (open ? readSignals(project) : null), [open, project]),
    tags = useMemo(() => (graph ? streamTags(project, graph) : []), [graph, project]);
  const cableFact = useMemo(() => (open ? cableKindNames(project) : undefined), [open, project]);
  const stream = graph?.streams.find(({ cableId }) => cableId === followed);
  const forward = useMemo(() => (stream ? new Set([stream.cableId]) : tagFilter.cables), [stream, tagFilter.cables]);

  // One kind of signal can be asked for on top of the tags, for as long as the signal world is open.
  const showKind = (kind: SignalKind | null) => {
    const cables = kind && graph ? cablesOfKind(graph, kind) : null;
    tagFilter.narrow(kind && cables?.size ? { id: kind, label: KINDS[kind].name, cables } : null);
  };
  useEffect(() => {
    if (tagFilter.narrowed) showKind(open ? (tagFilter.narrowed.id as SignalKind) : null);
  }, [graph]);
  useEffect(() => {
    signal?.enter(open, animations);
  }, [signal, open]);
  useEffect(() => {
    if (!open) setFollowed(null);
  }, [open]);
  useEffect(() => {
    if (open) showCables(forward);
  }, [open, forward]);
  useEffect(() => {
    if (open) signal?.look(stream ? [stream.source.instanceId, stream.destination.instanceId] : null, animations);
  }, [stream?.cableId]);
  // Who came from the plan gets back to it, unless something else goes on in the rack.
  const fromPlan = useRef(false);
  useEffect(() => {
    if (open || !fromPlan.current) return;
    fromPlan.current = false;
    if (!sheet && !focusedId && hand.kind === 'empty') setView('2D');
  }, [open]);
  // Modules are moved in the rack, and the flat view has no room for depth.
  useEffect(() => {
    if (open && (hand.kind === 'modules' || view === '2D')) openSheet(null);
  }, [open, hand.kind, view]);

  const enter = () => {
    // The signal world shows the whole patch, so it takes over from a module in focus.
    workbench.focus(null);
    fromPlan.current = view === '2D';
    setView('3D');
    openSheet(SIGNAL_SHEET);
  };
  const follow = (step: Step) => {
    if (graph) setFollowed(current => followStream(graph, current, step, tagFilter.cables));
  };
  const showAll = () => {
    setFollowed(null);
    tagFilter.clear();
    signal?.look(null, animations);
  };
  const toggle = (tagId: string) => {
    setFollowed(null);
    tagFilter.toggle(tagId);
  };
  const toggleKind = (kind: SignalKind) => {
    setFollowed(null);
    showKind(tagFilter.narrowed?.id === kind ? null : kind);
  };
  const primary = selection.kind === 'modules' ? selection.primary : null,
    inside = { group: 'Look around', during: SIGNAL_SHEET } as const;
  const actions: Action[] = [
    {
      id: 'signal.open',
      title: 'Signal flow',
      detail: 'Where sound and control signals go',
      words: 'show how the signal flows world graph path source output',
      group: 'Look around',
      keys: ['x'],
      when: () => project.patch.connections.length > 0 && hand.kind !== 'modules',
      run: enter,
      hint: { label: 'Signal flow', rank: 5 },
    },
    ...STEPS.map(([key, step, title]): Action => ({
      ...inside,
      id: `signal.${step.replaceAll(' ', '-')}`,
      title,
      keys: [key],
      repeats: true,
      when: () => hand.kind === 'empty',
      run: () => follow(step),
      hint: step === 'onwards' ? { label: title, rank: 0 } : undefined,
    })),
    {
      ...inside,
      id: 'signal.all',
      title: 'See the whole patch',
      keys: ['0'],
      when: () => true,
      run: showAll,
      hint: forward ? { label: 'Whole patch', rank: 1 } : undefined,
    },
    {
      ...inside,
      id: 'signal.cable',
      title: 'Take a cable',
      keys: ['c'],
      when: () => hand.kind === 'empty',
      run: () => {
        const at = workbench.pointed();
        workbench.takeCable((at && jackOf(at.target)) || undefined);
      },
      hint: { label: 'Cable', rank: 2 },
    },
    {
      ...inside,
      id: 'signal.closer',
      title: 'Look closely at the module',
      keys: ['f'],
      when: () => !!primary,
      run: () => workbench.focus(primary),
      hint: { label: 'Look closer', rank: 3 },
    },
    ...tags.slice(0, 9).map(({ id, label }, index): Action => ({
      ...inside,
      id: `signal.tag.${id}`,
      title: `Show only ${label}`,
      keys: [String(index + 1)],
      when: () => hand.kind === 'empty',
      run: () => toggle(id),
    })),
    {
      ...inside,
      id: 'signal.plan',
      title: rack ? 'Show the rack in 2D' : 'Show the desk in 2D',
      keys: ['v'],
      run: () => {
        fromPlan.current = false;
        openSheet(null);
        setView('2D');
      },
    },
    {
      ...inside,
      id: 'signal.close',
      title: rack ? 'Back to the rack' : 'Back to the desk',
      keys: ['x'],
      run: () => openSheet(null),
    },
  ];
  const hints = actions
    .filter(({ during, hint, when }) => during && hint && (!when || when()))
    .sort((a, b) => a.hint!.rank - b.hint!.rank)
    .map(({ id, keys, hint, run }) => ({ id, keys: keyNames(keys![0]!), label: hint!.label, run }));
  return {
    actions,
    cableFact,
    needs3D: open ? 'signal world' : undefined,
    layer: open && graph && hand.kind !== 'modules' && (
      <SignalLayer
        project={project}
        graph={graph}
        rackOf={wiring.rackOf}
        tags={tags}
        chosen={tagFilter.ids}
        kind={tagFilter.narrowed}
        animated={animations}
        followed={stream?.cableId ?? null}
        forward={forward}
        signal={signal}
        hints={hints}
        onToggle={toggle}
        onToggleKind={toggleKind}
        onClose={() => openSheet(null)}
      />
    ),
  };
}

/** The signal world of the scene, which may still be loading when somebody asks for it. */
function useSignalPort(scene3D: Workbench['scene3D'], wanted: boolean): SignalPort | null {
  const [signal, setSignal] = useState<SignalPort | null>(null);
  useEffect(() => {
    if (!wanted) return;
    let request = 0;
    const look = () => {
      const scene = scene3D();
      if (scene) setSignal(scene.views.signal);
      else request = requestAnimationFrame(look);
    };
    look();
    return () => cancelAnimationFrame(request);
  }, [wanted]);
  return signal;
}
