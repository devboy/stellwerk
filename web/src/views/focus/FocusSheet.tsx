import { useImperativeHandle, useLayoutEffect, useMemo, useRef, useState, type Ref } from 'react';
import { Button, scaled, TextArea } from '../../design';
import type { Definition, Instance } from '../../generated/contracts';
import { forgetSetting, noteModule } from '../../model/commands';
import { menuSettings } from '../../model/menuSettings';
import { MenuSettings } from './MenuSettings';
import { summaryOf } from '../../model/description';
import { moduleConnections } from '../../model/connections';
import { createNames } from '../../model/names';
import { placeName, placeOf } from '../../model/place';
import { drawOf, drawWords } from '../../model/power';
import { indexProject } from '../../model/projectIndex';
import type { RackInView, Workbench } from '../../workbench/api';
import { useSavedText } from '../useSavedText';
import type { FollowsModule, ModuleInPicture } from './followModule';
import { definitionSheet } from '../../workbench/api';
import { jackWords } from '../../model/blankPanel';
import { MissingModule } from './MissingModule';
import { PanelChoice } from './PanelChoice';
import { jackLines, type JackLine } from './jackLines';
import { KnobList } from './KnobList';
import { PartLabel, type LabelInPlace } from './PartLabel';
import { useKnobWheel } from './useKnobWheel';
import { controlDisplayLabel } from '../../model/libraryDraft';
import { notedPositions, positioningOf, positionWords } from '../../model/knobPosition';
import { NeighbourNames } from './NeighbourNames';
import './focus.css';

/** Names that keep their place below the modules beside the one in focus. */
export type NamesInPlace = { follow(module: ModuleInPicture, width: number): void };

const EDGE_PX = 28;

/** The panels on the stage, each as its corners. */
type StagePanels = readonly ModuleInPicture['corners'][];

/** The words stand right beside everything on the stage. On a large screen they would be lost at its edge. */
function besideStage(panels: StagePanels, column: number): number {
  const lefts = panels.flatMap(panel => panel.map(({ left }) => left));
  return Math.max(scaled(EDGE_PX), Math.min(...lefts) - column - scaled(EDGE_PX));
}

/** Looked at closer than it was framed, the stage comes to lie where the words are. */
function liesUnder(panels: StagePanels, left: number, width: number): boolean {
  return panels.some(panel => {
    const across = panel.map(point => point.left);
    return Math.min(...across) < left + width && Math.max(...across) > left;
  });
}

/** What is known about a module, written beside it: what is plugged in where, how it is set, and notes. The rack behind it steps back. */
export function FocusSheet({
  workbench,
  rack,
  instance,
  definition,
  place,
}: {
  workbench: Workbench;
  rack: RackInView;
  instance: Instance;
  definition: Definition;
  place: Ref<FollowsModule>;
}) {
  const { showCables, select, part } = workbench,
    { project, change } = rack,
    names = useMemo(() => createNames(project), [project]);
  const lines = useMemo(() => jackLines(project, instance, definition, names), [project, instance, definition, names]);
  const root = useRef<HTMLDivElement>(null),
    column = useRef<HTMLDivElement>(null),
    neighbours = useRef<NamesInPlace>(null),
    label = useRef<LabelInPlace>(null);
  const [listed, setListed] = useState<string | null>(null);
  useKnobWheel(workbench, root);
  const { controls } = definition,
    turnable = useMemo(() => controls.filter(positioningOf), [controls]);
  const menu = menuSettings(instance);
  const chosen = part?.kind === 'control' && part.instanceId === instance.id ? part.id : null,
    labelled = turnable.find(({ id }) => id === (listed ?? chosen));
  const last = useRef<Parameters<FollowsModule['follow']> | null>(null);

  const follow: FollowsModule['follow'] = (module, view) => {
    last.current = [module, view];
    root.current!.style.visibility = module ? 'visible' : 'hidden';
    if (!module) return;
    const panels = [module.corners, ...(module.neighbours?.values() ?? [])],
      width = column.current!.offsetWidth,
      left = Math.round(besideStage(panels, width));
    column.current!.style.left = `${left}px`;
    root.current!.toggleAttribute('data-under', liesUnder(panels, left, width));
    neighbours.current?.follow(module, view.right - view.left);
    label.current?.follow(module);
  };
  useImperativeHandle(place, () => ({ follow }));
  useLayoutEffect(() => {
    if (last.current) follow(...last.current);
  });

  const go = ({ at }: JackLine) => {
    showCables(null);
    workbench.goTo(at.other.instanceId, at.other.portId, at.cable.id);
  };
  const note = useSavedText(instance.notes ?? '', text => change(current => noteModule(current, instance.id, text)));
  const summary = definition.standIn ? null : summaryOf(definition);
  const free = moduleConnections(project, instance.id).free.length;
  const facts = [
    definition.variant,
    definition.depthMm !== undefined && `${definition.depthMm} mm deep`,
    definition.passive && 'passive',
    instance.rotationDeg === 180 && 'turned',
    instance.locked && 'locked',
    jackWords(definition, free),
  ]
    .filter(Boolean)
    .join(' · ');
  return (
    <div
      ref={root}
      className="focus-sheet k-ui"
      data-testid="focus"
      aria-label={`${definition.manufacturer} ${definition.model}`}
      role="region"
    >
      <div ref={column} className="focus-sheet__words">
        <header>
          <h2>{names.module(instance.id)}</h2>
          <p>
            {definition.manufacturer} · {definition.hp} HP ·{' '}
            <button
              type="button"
              className="focus-sheet__place"
              title="Move to an exact place"
              disabled={!!instance.locked}
              onClick={() => workbench.placeExactly([instance.id], instance.id)}
            >
              {placeName(instance, placeOf(project, instance.id))}
            </button>
          </p>
          <p>{facts}</p>
          {!definition.passive && !definition.standIn && (
            <p data-testid="focus-power">{drawWords(drawOf(definition))}</p>
          )}
          {summary && (
            <p className="focus-sheet__about" title={summary}>
              {summary}
            </p>
          )}
        </header>
        <div className="focus-sheet__foot">
          {definition.standIn && (
            <MissingModule rack={rack} openSheet={workbench.openSheet} instance={instance} definition={definition} />
          )}
          <PanelChoice rack={rack} instance={instance} />
          {turnable.length > 0 && (
            <KnobList
              noted={notedPositions(instance.values, controls)}
              onPoint={setListed}
              onChoose={id => select(workbench.selection, { instanceId: instance.id, kind: 'control', id })}
              onForget={id => workbench.turning.forget(instance.id, id)}
            />
          )}
          {menu.length > 0 && (
            <MenuSettings
              settings={menu}
              onForget={key => void change(current => forgetSetting(current, instance.id, key))}
            />
          )}
          <TextArea label="Note" placeholder="Anything worth remembering" rows={1} maxLength={2000} {...note} />
          {!definition.standIn && (
            <Button icon="edit" onClick={() => workbench.openSheet(definitionSheet(definition.id))}>
              Edit this module type
            </Button>
          )}
        </div>
      </div>
      {labelled && (
        <PartLabel
          ref={label}
          controlId={labelled.id}
          title={positionWords(labelled, instance.values[labelled.id]) ?? 'Not noted'}
          detail={controlDisplayLabel(controls, labelled)}
        />
      )}
      <NeighbourNames
        ref={neighbours}
        lines={lines}
        onPoint={line => showCables(line && new Set([line.at.cable.id]))}
        onGo={go}
      />
    </div>
  );
}

export function focusOf(workbench: Workbench): { rack: RackInView; instance: Instance; definition: Definition } | null {
  const { rack } = workbench;
  if (!rack) return null;
  const { instances, definitionOf } = indexProject(workbench.turning.shown ?? rack.project),
    instance = instances.get(workbench.focusedId ?? ''),
    definition = instance && definitionOf(instance.id);
  return definition ? { rack, instance, definition } : null;
}
