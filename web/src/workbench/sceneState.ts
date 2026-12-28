import type { Project } from '../generated/contracts';
import type { Rack2DProps } from '../rack2d/Rack2D';
import type { Scene3DProps } from '../rack3d/view/updates';
import type { SceneProps, SceneRack, SceneSlots } from '../views/scene';
import { moduleIds, NOTHING, oneCable, oneModule, toggleCable, toggleModule } from '../model/selection';
import { CASE_MODE, type CasePreview, type Workbench } from './api';
import { type Shown } from '../model/marks';
import type { HandControl } from './useHand';
import type { DeskControl } from '../desk/useDesk';
import type { Turning } from './useTurning';
import { positioningOf } from '../model/knobPosition';
import { indexProject } from '../model/projectIndex';
import type { useSelection } from './useSelection';
import type { useViewReports } from './useViewReports';

/** What the two views get, before the room around them adds what it shows beside a cable or a module. */
type RackViewProps = Omit<Scene3DProps & Rack2DProps, keyof SceneSlots | 'onDragInstead' | 'cableFact'>;

type Parts = {
  /** The id of the rack in view, or null on a desk without one. */
  rack: string | null;
  /** What is drawn of it: with whatever is in the hand, or the other state that is being looked at. */
  project: Project | undefined;
  shown: Shown | null;
  casing: CasePreview | null;
  hand: HandControl;
  selected: ReturnType<typeof useSelection>;
  reports: ReturnType<typeof useViewReports>;
  takeCable: Workbench['takeCable'];
  openSheet: Workbench['openSheet'];
  focus: Workbench['focus'];
  sheet: string | null;
  focusedId: string | null;
  menuCableId: string | null;
  lookOnly: boolean;
  turning: Turning;
  /** Knobs and switches can be noted: it is the project itself that is looked at, and it can be changed. */
  turns: boolean;
  desk: DeskControl;
  found: SceneRack['found'];
} & Pick<
  RackViewProps,
  'highlightedCables' | 'lit' | 'cameraRequest' | 'presentation' | 'studioEnvironment' | 'showRulers' | 'animations'
>;

const NO_IDS: ReadonlySet<string> = new Set(),
  NO_MARKS: SceneRack['marks'] = [];

/** Puts together what the two views get, and says what each thing asked for in the rack does. */
export function sceneState({
  rack,
  project,
  shown,
  casing,
  hand,
  selected,
  reports,
  takeCable,
  openSheet,
  focus,
  sheet,
  focusedId,
  menuCableId,
  lookOnly,
  turning,
  turns,
  desk,
  found,
  ...display
}: Parts): RackViewProps {
  const { selection, part, select, selectedCables } = selected;
  const inHand = hand.hand.kind === 'modules' ? hand.hand : null;
  /** How the control of the module in focus can be turned. */
  const turnable = (instanceId: string, controlId: string) => {
    const control =
      turns && project && instanceId === focusedId
        ? indexProject(project)
            .definitionOf(instanceId)
            ?.controls.find(({ id }) => id === controlId)
        : undefined;
    return control ? positioningOf(control) : null;
  };
  // A rack that is only looked at is drawn also where none is in view.
  const inRack: SceneRack | null = project
    ? {
        project,
        part,
        focusedId,
        selectedInstanceId: inHand ? null : selection.kind === 'modules' ? selection.primary : null,
        selectedIds: inHand ? NO_IDS : selected.selectedIds,
        modulesInHand: inHand?.modules ?? null,
        drop: inHand?.drop ?? null,
        fitting: hand.fitting,
        found,
        marks: shown?.marks ?? casing?.marks ?? NO_MARKS,
        reportCase: casing?.report ?? null,
        resizingCase: !!casing?.resizing,
        // While the case is being made, the rack is only its preview; on a phone it is only there to be looked at.
        ...((casing || lookOnly) && ONLY_LOOKED_AT),
      }
    : null;
  return {
    ...display,
    // Without a rack the desk itself is what a view remembers things by.
    opened: shown ? `look:${shown.name}:${shown.visit?.rack ?? ''}` : (rack ?? `desk:${desk.scene?.id}`),
    rack: inRack,
    selectedCableId: selectedCables.size === 1 ? menuCableId : null,
    selectedCableIds: selectedCables,
    menuCableId,
    cableInHand: hand.hand.kind === 'cable' ? hand.hand.cable : null,
    missedJack: hand.missed,
    pullsPlugs: !sheet && !shown,
    desk: casing ? null : desk.scene,
    deskComing: !casing && desk.coming,
    plusAt: desk.plusAt,
    plusNear: desk.plusNear,

    onAim: hand.aim,
    onPoint: reports.onPoint,
    onHolderSeen: reports.onHolderSeen,
    onRackInView: reports.onRackInView,
    onScene3D: reports.onScene3D,
    onBox: selected.drawBox,
    onSelect: (id, extend) => select(extend ? toggleModule(selection, id) : oneModule(id)),
    onSelectPart: target => {
      select(oneModule(target.instanceId), {
        instanceId: target.instanceId,
        kind: target.on === 'jack' ? 'port' : 'control',
        id: target.id,
      });
      if (target.on === 'control' && turnable(target.instanceId, target.id)?.kind === 'steps')
        turning.click(target.instanceId, target.id);
    },
    turnOf: target => {
      if (target.on !== 'control' || !turnable(target.instanceId, target.id)) return null;
      const turn = turning.drag(target.instanceId, target.id);
      let chosen = false;
      return {
        ...turn,
        by(dx, dy) {
          // What is turned is chosen, so that the label beside it stays with it for the whole turn.
          if (!chosen)
            select(oneModule(target.instanceId), { instanceId: target.instanceId, kind: 'control', id: target.id });
          chosen = true;
          turn.by(dx, dy);
        },
      };
    },
    onSelectCable: (id, extend) => select(extend ? toggleCable(selection, id) : oneCable(id)),
    onClear: () => {
      if (focusedId) focus(null);
      else select(NOTHING);
    },
    onTakeLoose: (next, lead) => {
      hand.chooseColor(next);
      select(NOTHING);
      hand.takeCable({ color: next, lead });
    },
    onTakeCable: takeCable,
    onPullPlug: hand.pullPlug,
    onTakeModules: (leader, grip) =>
      hand.takeModules(moduleIds(selection).includes(leader) ? moduleIds(selection) : [leader], leader, grip),
    onPlugIn: (jack, again) => void hand.plugIn(jack, again),
    onDropPlug: jack => void hand.dropPlug(jack),
    onMissedJack: hand.missJack,
    onPutBack: hand.putBack,
    onPutDown: () => void hand.putDown(),
    // Two clicks on a knob or jack are meant for that one: a switch goes on twice, a knob or slider is noted no more.
    onFocus: id => {
      if (id !== focusedId) focus(id);
      else if (!part) focus(null);
      else {
        const positioning = part.kind === 'control' ? turnable(part.instanceId, part.id) : null;
        if (positioning?.kind === 'steps') turning.click(part.instanceId, part.id);
        else if (positioning) turning.forget(part.instanceId, part.id);
        else select(selection, { ...part });
      }
    },
    onOpenCase: () => {
      if (!shown && hand.hand.kind === 'empty') openSheet(CASE_MODE);
    },
    ...desk.rackHandlers(),
    ...((casing || lookOnly) && ONLY_LOOKING),
  };
}

/** What of the rack is left out while it is only looked at. */
const ONLY_LOOKED_AT = {
  selectedInstanceId: null,
  selectedIds: NO_IDS,
  part: null,
  focusedId: null,
} satisfies Partial<SceneRack>;

const ONLY_LOOKING = {
  selectedCableId: null,
  selectedCableIds: NO_IDS,
  menuCableId: null,
  highlightedCables: null,
  onSelect() {},
  onSelectPart() {},
  onSelectCable() {},
  onClear() {},
  onTakeLoose() {},
  onTakeCable() {},
  onPullPlug() {},
  turnOf: () => null,
  onTakeModules() {},
  onPlugIn() {},
  onFocus() {},
  onBox() {},
  onOpenCase() {},
} satisfies Partial<SceneProps>;
