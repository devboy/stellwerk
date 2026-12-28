import type { ReactNode, Ref } from 'react';
import type { CableInHand, CableSide } from '../model/cableInHand.ts';
import type { RackMark } from '../model/marks.ts';
import type { StageLight } from '../design/scene.ts';
import type { FollowsModule } from './focus/followModule.ts';
import type { Aim, DropPlan, ModulesInHand, Point, RowStretch } from '../model/moduleInHand.ts';
import type { RackHandlers, RackTarget } from './rackGesture.ts';
import type { Definition, Endpoint, Instance, Project } from '../generated/contracts';
import type { RowReport } from '../casing/places.ts';
import type { Point as DeskPoint } from '../model/desk/outline.ts';
import type { DeskScene } from './desk.ts';
import { NOTHING_PATCHED, type Patched } from '../model/patched.ts';

export type ScenePresentation = {
  faceplateOpacity: number;
  /** Which cables are drawn: all of them, those of what is selected, or none. */
  cables: CablesShown;
};
export type CablesShown = 'all' | 'selected' | 'none';

/** A jack or a control that is selected on its module. */
export type ModulePart = { instanceId: string; kind: 'port' | 'control'; id: string };

/** Asks a view to move its camera. A new serial asks again. */
export type CameraRequest = { serial: number } & (
  | {
      to:
        | 'rack'
        | 'front'
        | 'side'
        | 'studio'
        | 'closer'
        | 'further'
        | 'left'
        | 'right'
        | 'up'
        | 'down'
        | 'holder'
        | 'actual'
        /** Everything out of view that the cable in hand can go to. */
        | 'reach'
        /** The whole desk. */
        | 'desk';
    }
  | { to: 'modules'; instanceIds: readonly string[] }
  | { to: 'thing'; thing: string }
  /** What has just arrived on the desk, together with what stands nearest to it. */
  | { to: 'added'; thing: string }
  /** Close to these jacks, wherever on the desk they are; a device's back stands up to show the ones it has there. */
  | { to: 'jacks'; jacks: readonly Endpoint[] }
  /** Makes sure that this stretch of a row can be seen; does nothing if it can already. */
  | { to: 'stretch'; rowId: string; xHp: number; hp: number }
);

/** What is under the pointer, and where on the module that is. */
export type Pointed = {
  target: RackTarget;
  /** Where the pointer would hold this module, whatever hangs in front of it, or null beside it. */ gripOn(
    instanceId: string,
  ): Point | null;
};

/** A box being drawn around modules, in client pixels, and the modules in it. */
export type SelectionBox = {
  left: number;
  top: number;
  right: number;
  bottom: number;
  ids: readonly string[];
  done: boolean;
};

/** What a search lists, best first, which of it is chosen, and what the picture can ask of it. Modules from the library are in no project. */
export type FoundModules = {
  instances: readonly Instance[];
  chosen: number;
  /** What is drawn for one of them: the module as it is listed until it is loaded in full. */
  drawn(instance: Instance): Definition | undefined;
  /** Marks another one, by its place in the list. */
  choose(index: number): void;
  /** Puts one into the hand. */
  take(index: number): void;
  close(): void;
};

/** What the views show only of a rack at hand. */
export type SceneRack = {
  /** With whatever is in the user's hand already in it. */
  project: Project;
  selectedInstanceId: string | null;
  selectedIds: ReadonlySet<string>;
  part: ModulePart | null;
  /** Set in case mode: the views say with it where the upright rows are, for the handles on the case. */
  reportCase: RowReport | null;
  /** The side of the case is being dragged. */
  resizingCase: boolean;
  modulesInHand: ModulesInHand | null;
  drop: DropPlan | null;
  /** What stands out in a project that is only being looked at. */
  marks: readonly RackMark[];
  /** What a search has found, to stand in front of the rack. */
  found: FoundModules | null;
  /** Free stretches the modules in hand would fit into. */
  fitting: readonly RowStretch[];
  /** The module the camera stays with while everything else steps back. */
  focusedId: string | null;
};

/** What both views show. */
export type SceneState = {
  /** Names what is shown: what a view remembers, such as where its camera was, holds for that alone. */
  opened: string;
  /** Null without a rack in view. */
  rack: SceneRack | null;
  selectedCableId: string | null;
  /** All selected cables; `selectedCableId` is set only while there is one. */
  selectedCableIds: ReadonlySet<string>;
  /** The cable the small menu belongs to: the selected one, or the one just plugged in. */
  menuCableId: string | null;
  /** The cables that stand out while the others are dimmed; null while none are dimmed. */
  highlightedCables: ReadonlySet<string> | null;
  /** What more there is to say about a cable that is pointed at. */
  cableFact?: (cableId: string) => string | undefined;
  cableInHand: CableInHand | null;
  /** Counts the clicks with this cable that hit no jack. */
  missedJack: number;
  /** The modules and jacks in the light; null while everything is. */
  lit: StageLight | null;
  presentation: ScenePresentation;
  /** Lets things swing, slide and light up. The user's own choice, whatever the system prefers. */
  animations: boolean;
  cameraRequest?: CameraRequest;
  /** Whether a plug comes out when it is dragged. */
  pullsPlugs: boolean;
  /** Null or left out for one rack alone. */
  desk?: DeskScene | null;
  /** The desk, or something that stands on it, is still being read. */
  deskComing?: boolean;
  /** Where on the free desk the + stands, while it is offered. */
  plusAt?: DeskPoint | null;
  /** The pointer or the keyboard is at the +. */
  plusNear?: boolean;
};

/** The rack as a view hears of it that is not the one asked for: it does not say where the case is. */
export const unheard = (rack: SceneRack | null, asked: boolean) =>
  rack && !asked ? { ...rack, reportCase: null } : rack;

/** The patch of the rack at hand, which without one has nothing patched. */
export const patchOf = ({ rack }: Pick<SceneState, 'rack'>): Patched => rack?.project ?? NOTHING_PATCHED;

/** What both views ask for. */
export interface SceneActions extends RackHandlers {
  /** A double-click on the body of the case. */
  onOpenCase(): void;
  onAim(aim: Aim): void;
  onPoint(pointed: Pointed | null): void;
  onBox(box: SelectionBox | null): void;
  onFocus(instanceId: string): void;
  /** A drag that began on a module or plug moves the camera and not the thing. */
  onDragInstead(at: { x: number; y: number }): void;
  onTakeModules(leader: string, grip: Point | null): void;
  /** Plugs a new cable in here and takes its other end in hand. */
  onTakeCable(from: Endpoint): void;
  /** Pulls out one end of a cable; the other end stays. */
  onPullPlug(cableId: string, side: CableSide): void;
}

/** What belongs beside a cable or around a module; the views only keep it in its place. */
export type SceneSlots = {
  cableMenu: ReactNode;
  focusSheet: ((place: Ref<FollowsModule>) => ReactNode) | null;
  /** The + itself; the view puts its middle at `plusAt`. */
  plus?: ReactNode;
  /** What belongs beside the chosen thing or desk cable. */
  deskMenu?: ReactNode;
};

export type SceneProps = SceneState & SceneActions & SceneSlots;
