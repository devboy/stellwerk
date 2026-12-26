import { memo, useMemo } from 'react';
import type { Definition, Instance, Placement, Project } from '../generated/contracts';
import { panelImageURL } from '../client/assetURL';
import { heldCable, type CableInHand } from '../model/cableInHand';
import type { Activate } from './anchorKeys';
import { indexProject } from '../model/projectIndex';
import { type ModulePart, type SceneProps } from '../views/scene';
import type { StageSituation } from '../views/stageLight';
import type { CableEmphasis } from '../views/cableEmphasis';
import { InvitingJacks } from './InvitingJacks';
import type { Bounds } from './camera';
import { RackCables } from './cables';
import { DeskDrawing, CaseDrawing } from './CaseDrawing';
import { deskBoundsWith, rowBounds, type Carrying } from './carriedModules';
import { ModuleView } from './ModuleView';
import type { RackLayout } from './rackLayout';

/** Names beside the jacks of a schematic panel: smaller ones take over as soon as they can be read, because more of them fit. */
const LABEL_FONTS = [
  { fromScale: 5, fontMm: 2.4 },
  { fromScale: 3.5, fontMm: 3.2 },
  { fromScale: 2.2, fontMm: 4.2 },
];
export const labelFont = (scale: number) => LABEL_FONTS.find(({ fromScale }) => scale >= fromScale)?.fontMm ?? 0;

function overlappingModules(placements: readonly Placement[], hpOf: (id: string) => number) {
  const overlapping = new Set<string>();
  placements.forEach((left, index) => {
    for (const right of placements.slice(index + 1)) {
      if (
        right.rowId !== left.rowId ||
        left.xHp >= right.xHp + hpOf(right.instanceId) ||
        right.xHp >= left.xHp + hpOf(left.instanceId)
      )
        continue;
      overlapping.add(left.instanceId).add(right.instanceId);
    }
  });
  return overlapping;
}

function ModuleFrame({
  bounds,
  kind,
}: {
  bounds: Bounds;
  kind: 'selected' | 'overlap' | 'landing' | 'blocked' | 'shifting' | 'fitting';
}) {
  return (
    <g className="rack2d-frame" data-kind={kind}>
      <rect {...bounds} rx="1" className="rack2d-frame-edge" />
      <rect {...bounds} rx="1" className="rack2d-frame-line" />
    </g>
  );
}

type Props = {
  project: Project;
  layout: RackLayout;
  modules: ReadonlyMap<string, Bounds>;
  carrying: Carrying | null;
  scale: number;
  selectedIds: ReadonlySet<string>;
  hand: CableInHand | null;
  selectedCableIds: ReadonlySet<string>;
  part: ModulePart | null;
  fitting: SceneProps['fitting'];
  marks: SceneProps['marks'];
  faceplateOpacity: number;
  cables: CableEmphasis;
  stage: StageSituation;
  /** What stands beside the module in focus, and that module itself. */
  onStage: ReadonlyMap<string, Bounds> | null;
  activate: Activate;
};

/** More than can ever be in view, so that darkness has no edge. */
const EVERYWHERE: Bounds = { x: -6000, y: -6000, width: 14000, height: 14000 };

const MARKED = { added: 'landing', removed: 'blocked', moved: 'shifting' } as const;

/** Everything that lies on the rack, in millimetres. It knows the scale only to choose how much detail to draw. */
export const RackScene = memo(function RackScene({
  project,
  layout,
  modules,
  carrying,
  scale,
  selectedIds,
  hand,
  selectedCableIds,
  part,
  fitting,
  marks,
  faceplateOpacity,
  cables,
  stage,
  onStage,
  activate,
}: Props) {
  const index = useMemo(() => indexProject(project), [project]);
  const definitionOf = (instance: Instance | undefined): Definition | undefined => instance && index.drawn(instance);
  const overlapping = useMemo(
    () => overlappingModules(project.case.placements, id => definitionOf(index.instances.get(id))?.hp ?? 0),
    [project, index],
  );
  const devicePixelsPerMm = scale * window.devicePixelRatio;
  const inHand = new Set(carrying?.hand.ids),
    drop = carrying?.drop,
    shifting = drop?.displaced.map(({ id }) => id) ?? [];
  const proposals = new Map(drop?.placements.map(place => [place.instanceId, place])),
    blocked = !!drop?.error && drop.aim.on === 'row';
  // Whatever is being moved is drawn last, so it stays visible over the modules it crosses.
  const order = project.instances
    .filter(instance => modules.has(instance.id))
    .sort(
      (a, b) => Number(inHand.has(a.id) || !!onStage?.has(a.id)) - Number(inHand.has(b.id) || !!onStage?.has(b.id)),
    );
  const plugged = hand && heldCable(project, hand)?.plugged;
  const framed = (id: string) => ({ key: id, bounds: modules.get(id)! });
  const inLight = new Set(stage.ids);
  const duskOver = (id: string) =>
    stage.dusk.rack >= 1 || id === stage.chosen ? 0 : 1 - Math.min(1, inLight.has(id) ? stage.light : stage.dusk.rack);
  const markedCables = marks.flatMap(mark => ('cableId' in mark ? [mark.cableId] : []));

  return (
    <>
      {/* What hangs from the hand is lifted off the rack. */}
      <defs>
        <filter id="rack2d-held" x="-30%" y="-20%" width="160%" height="150%">
          <feDropShadow dx="3" dy="7" stdDeviation="5" floodColor="#000" floodOpacity="0.6" />
        </filter>
      </defs>
      <CaseDrawing layout={layout} />
      {/* Among other things an empty strip is only in the way, until there is something to put there. */}
      {(!layout.things || layout.deskItems.length > 0 || carrying) && (
        <DeskDrawing
          bounds={deskBoundsWith(carrying, layout)}
          state={drop?.aim.on !== 'desk' ? 'idle' : drop.error ? 'blocked' : 'valid'}
        />
      )}
      <rect {...EVERYWHERE} className="rack2d-dusk" fillOpacity={1 - stage.dusk.rack} />
      <g className="rack2d-frames">
        {fitting.map(stretch => {
          const bounds = rowBounds(layout, stretch);
          return bounds && <ModuleFrame key={`${stretch.rowId}:${stretch.xHp}`} bounds={bounds} kind="fitting" />;
        })}
      </g>
      {order.map(instance => {
        const definition = definitionOf(instance)!,
          placement = proposals.get(instance.id) ?? index.placements.get(instance.id);
        const onDesk = !placement || (drop?.aim.on === 'desk' && inHand.has(instance.id));
        return (
          <ModuleView
            key={instance.id}
            instance={instance}
            definition={definition}
            bounds={modules.get(instance.id)!}
            location={onDesk ? 'bench' : 'rack'}
            rowId={placement?.rowId}
            xHp={placement?.xHp}
            selected={selectedIds.has(instance.id)}
            overlapping={overlapping.has(instance.id)}
            displaced={shifting.includes(instance.id)}
            held={inHand.has(instance.id)}
            dusk={duskOver(instance.id)}
            behind={!!onStage && !onStage.has(instance.id)}
            photoHref={panelImageURL(definition, devicePixelsPerMm)}
            faceplateOpacity={faceplateOpacity}
            labelFontMm={labelFont(scale)}
            pendingPortId={plugged?.instanceId === instance.id ? plugged.portId : null}
            chosenPortId={part?.kind === 'port' && part.instanceId === instance.id ? part.id : null}
            focusedControlId={part?.kind === 'control' && part.instanceId === instance.id ? part.id : null}
            activate={activate}
          />
        );
      })}
      <g className="rack2d-frames">
        {[...overlapping]
          .filter(id => modules.has(id))
          .map(id => (
            <ModuleFrame {...framed(id)} kind="overlap" />
          ))}
        {[...selectedIds]
          .filter(id => modules.has(id) && !inHand.has(id))
          .map(id => (
            <ModuleFrame {...framed(id)} kind="selected" />
          ))}
        {shifting
          .filter(id => modules.has(id))
          .map(id => (
            <ModuleFrame {...framed(id)} kind="shifting" />
          ))}
        {[...inHand]
          .filter(id => modules.has(id))
          .map(id => (
            <ModuleFrame {...framed(id)} kind={blocked ? 'blocked' : 'landing'} />
          ))}
        {marks.map((mark, index) => {
          const bounds = 'rowId' in mark && rowBounds(layout, mark);
          return bounds && <ModuleFrame key={`mark-${index}`} bounds={bounds} kind={MARKED[mark.kind]} />;
        })}
      </g>
      <RackCables
        project={project}
        modules={modules}
        emphasis={cables}
        selected={selectedCableIds}
        marked={markedCables}
        hand={hand}
      />
      {hand && <InvitingJacks project={project} modules={modules} hand={hand} within={onStage} />}
    </>
  );
});
