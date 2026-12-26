import type { Project } from '../generated/contracts';
import type { Rack2DProps } from '../rack2d/Rack2D';
import type { Scene3DProps } from '../rack3d/view/updates';
import type { SceneProps, SceneSlots } from '../views/scene';
import { moduleIds, NOTHING, oneCable, oneModule, toggleCable, toggleModule } from '../model/selection';
import { CASE_MODE, type CasePreview, type Workbench } from './api';
import { type Shown } from '../model/marks';
import type { HandControl } from './useHand';
import type { useSelection } from './useSelection';
import type { useViewReports } from './useViewReports';

/** What the two views get, before the room around them adds what it shows beside a cable or a module. */
type RackViewProps = Omit<Scene3DProps & Rack2DProps, keyof SceneSlots | 'onDragInstead' | 'cableFact'>;

type Parts = {
  /** With whatever is in the hand, or the other state that is being looked at. */
  project: Project;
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
} & Pick<
  RackViewProps,
  | 'highlightedCables'
  | 'lit'
  | 'found'
  | 'cameraRequest'
  | 'presentation'
  | 'studioEnvironment'
  | 'showRulers'
  | 'animations'
>;

const NO_IDS: ReadonlySet<string> = new Set(),
  NO_MARKS: SceneProps['marks'] = [];

/** Puts together what the two views get, and says what each thing asked for in the rack does. */
export function sceneState({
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
  ...display
}: Parts): RackViewProps {
  const { selection, part, select, selectedCables } = selected;
  const inHand = hand.hand.kind === 'modules' ? hand.hand : null;
  return {
    ...display,
    project,
    part,
    focusedId,
    selectedInstanceId: inHand ? null : selection.kind === 'modules' ? selection.primary : null,
    selectedIds: inHand ? NO_IDS : selected.selectedIds,
    selectedCableId: selectedCables.size === 1 ? menuCableId : null,
    selectedCableIds: selectedCables,
    menuCableId,
    cableInHand: hand.hand.kind === 'cable' ? hand.hand.cable : null,
    missedJack: hand.missed,
    modulesInHand: inHand?.modules ?? null,
    drop: inHand?.drop ?? null,
    fitting: hand.fitting,
    marks: shown?.marks ?? casing?.marks ?? NO_MARKS,
    reportCase: casing?.report ?? null,
    resizingCase: !!casing?.resizing,
    pullsPlugs: !sheet && !shown,

    onAim: hand.aim,
    onPoint: reports.onPoint,
    onHolderSeen: reports.onHolderSeen,
    onRackInView: reports.onRackInView,
    onScene3D: reports.onScene3D,
    onBox: selected.drawBox,
    onSelect: (id, extend) => select(extend ? toggleModule(selection, id) : oneModule(id)),
    onSelectPart: target =>
      select(oneModule(target.instanceId), {
        instanceId: target.instanceId,
        kind: target.on === 'jack' ? 'port' : 'control',
        id: target.id,
      }),
    onSelectCable: (id, extend) => select(extend ? toggleCable(selection, id) : oneCable(id)),
    onClear: () => {
      if (focusedId) focus(null);
      else select(NOTHING);
    },
    onTakeLoose: next => {
      hand.chooseColor(next);
      select(NOTHING);
      hand.takeCable({ color: next });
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
    // Two clicks on a knob or jack are meant for that one.
    onFocus: id => {
      if (id !== focusedId) focus(id);
      else if (part) select(selection, { ...part });
      else focus(null);
    },
    onOpenCase: () => {
      if (!shown && hand.hand.kind === 'empty') openSheet(CASE_MODE);
    },
    // While the case is being made, the rack is only its preview; on a phone it is only there to be looked at.
    ...((casing || lookOnly) && ONLY_LOOKING),
  };
}

const ONLY_LOOKING = {
  selectedInstanceId: null,
  selectedIds: NO_IDS,
  part: null,
  selectedCableId: null,
  selectedCableIds: NO_IDS,
  menuCableId: null,
  focusedId: null,
  highlightedCables: null,
  onSelect() {},
  onSelectPart() {},
  onSelectCable() {},
  onClear() {},
  onTakeLoose() {},
  onTakeCable() {},
  onPullPlug() {},
  onTakeModules() {},
  onPlugIn() {},
  onFocus() {},
  onBox() {},
  onOpenCase() {},
} satisfies Partial<SceneProps>;
