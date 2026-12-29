import type { TogetherStep } from '../client/desk/racks';
import type { Placed } from '../model/patched';
/**
 * The public side of the workbench. Everything that is added to the studio - planning, sharing, or a new command - needs
 * only this file. A feature is a hook that gets the workbench and returns its actions and what it shows above the rack:
 *
 *   export function usePlanning(workbench: Workbench): Feature { ... }
 *
 * and is listed in `features.ts`. Keys, hints, search and the overview of keys all read the same actions.
 */
import type { CarryOptions } from '../client/edits/createEdits';
import type { Edit, Outcome } from '../model/edits/list';
import type { Turning } from './useTurning.ts';
import type { ReactNode } from 'react';
import type { IconName, MenuEntry } from '../design';
import type { StageLight } from '../design/scene.ts';
import type { Definition, Desk, DeskEnd, DeskOp, Endpoint, FileIdentity, Project } from '../generated/contracts.ts';
import type { CableInHand, CableSide } from '../model/cableInHand.ts';
import type { Aim, DropPlan, ModulesInHand, Point } from '../model/moduleInHand.ts';
import type { CameraRequest, CablesShown, ModulePart, Pointed } from '../views/scene.ts';
import type { RackMark, Shown } from '../model/marks.ts';
import type { Document } from '../client/session.ts';
import type { Moved } from '../client/history/steps.ts';
import type { Around } from '../model/desk/around.ts';
import type { RackScene } from '../rack3d/rackScene.ts';
import type { RowReport } from '../casing/places.ts';
import type { Selection } from '../model/selection.ts';
import type { ExampleItem } from '../files/exampleList.ts';
import type { TagFilter } from './useTagFilter.ts';
import type { Tagging } from './useTagging.ts';

/** The sheet under which the signal world is open. */
export const SIGNAL_SHEET = 'signal';

export type View = '2D' | '3D';

/** The sheet of case mode. Who opens it gets the case on the desk to work on. */
export const CASE_MODE = 'casing';
/** The sheet that goes through what changed in the open rack. */
export const HISTORY = 'history';

const DEFINITION = 'definition:';
/** The library opened at one module type. */
export const definitionSheet = (definitionId: string) => `${DEFINITION}${definitionId}`;
export const definitionOfSheet = (sheet: string | null) =>
  sheet?.startsWith(DEFINITION) ? sheet.slice(DEFINITION.length) : null;
/** The rack in a case that is not saved yet. The views draw it and report where its upright rows are. */
export type CasePreview = {
  project: Project;
  marks: readonly RackMark[];
  report: RowReport;
  /** The case is being pulled wider or narrower, so only the case itself has to keep up. */ resizing: boolean;
};

/** What the user carries of a rack. Nothing of it is in the project until it is put down. */
export type RackHand =
  | { kind: 'empty' }
  | { kind: 'cable'; cable: CableInHand }
  | { kind: 'modules'; modules: ModulesInHand; drop: DropPlan };
/** What the user carries, which may also be a thing of the desk that is being moved. */
export type Hand = RackHand | { kind: 'thing'; thing: string };

export type ActionGroup = 'Cables' | 'Modules' | 'Look around' | 'Find' | 'Plan' | 'Share' | 'Studio';

export type Action = {
  /** Unique and stable, for example `planning.open`. */
  id: string;
  /** What it does, as in "Take a cable". Shown in search, in the overview of keys and on labels. */
  title: string;
  /** What it is called in a menu whose heading already says what it is about. */
  inMenu?: string;
  /** What there is to know before choosing it, under its name in a menu. */
  detail?: string;
  /** For something that is on or off. */
  checked?: boolean;
  /** It takes something away. */
  look?: 'remove';
  group: ActionGroup;
  /** Chords such as `c`, `shift+e`, `mod+k`, `arrowleft` or `delete`; `mod` is Cmd on a Mac and Ctrl elsewhere. */
  keys?: readonly string[];
  /** Other words someone might search for. */
  words?: string;
  /** Whether it can be done right now. Without it, always. The first possible action takes a key. */
  when?(): boolean;
  /** Possible only while this sheet is open. All others are possible only while none is, except Escape. */
  during?: string;
  /** Offers it in the hint line while possible. A shorter wording than the title; lower ranks come first, and only four fit. */
  hint?: { label: string; rank: number };
  /** Lets the key act again while it is held down. */
  repeats?: boolean;
  /** Acts when the key is let go; held down, it names the keys on the screen instead. */
  labelsWhenHeld?: boolean;
  run(): void;
};

/** What one feature adds to the studio. Called with every render, so keep identities stable where that matters. */
export type Feature = {
  actions: readonly Action[];
  /** Lies above the rack and never resizes it. Give it `pointer-events: none` wherever it is empty. */
  layer?: ReactNode;
  /** While true, only this layer and the 3D picture are shown and only these actions take keys, Escape included. */
  exclusive?: boolean;
  /** What the rack in view is called, in place of the project's name. */
  title?: {
    /** Says in one word what kind of rack this is, such as "Variation". */ mark?: string;
    text: string;
    /** What it names, if that is not the rack at hand. */ project?: Project;
    locked?: boolean;
    /** A sentence on what kind of rack this is, for the list of a phone, which has no room to say it otherwise. */
    about?: string;
    /** Set while the rack is given a new name, right where its name stands. */
    naming?: { onName(name: string): void; onClose(): void };
  };
  /** Set while the desk in view is named in the top bar. An empty name takes its name off. */
  namingDesk?: { onName(name: string): void; onClose(): void };
  /** Offered in the sheet of the patch, beside its cables. */
  forPatch?: { label: string; icon?: IconName; run(): void };
  /** What the saved patch is called that is plugged in, if it is one. */
  patchName?: string;
  /** While set, only some changes are possible; trying another one says why, before it starts where that can be told. */
  locked?: Locked | null;
  /** What is open that only the 3D view can show, as in "photo mode". */
  needs3D?: string;
  /** Stays in the top bar, beside what there is to say about saving. */
  sign?: ReactNode;
  /** What it does with a file that turned out to be of one of these kinds. */
  opens?: Partial<Record<FileIdentity['kind'], (file: File) => unknown>>;
  /** Opens the file of an example under its title, or the copy of it that is here and unchanged. */
  opensExample?(file: File, title: string): Promise<unknown>;
  /** What is shipped to look at, for who offers it outside the page of files. */
  examples?: {
    /** Empty until asked for. */ items: readonly ExampleItem[];
    load(): void;
    open(name: string): unknown;
  };
  /** What it can put into a file. */
  saves?: readonly Saving[];
  /** What more there is to say about a cable that is pointed at. */
  cableFact?: (cableId: string) => string | undefined;
};
/** Something that can be saved to a file. */
export type Saving = {
  id: 'rack' | 'desk' | 'everything';
  title: string;
  /** One line about what is in it. */
  detail: string;
  /** What the file is proposed to be called. */
  name: string;
  /** Saves it under this name, to which the ending is added. */
  save(name: string): unknown;
};

export type Locked = {
  /** The rack it holds, by the id of its document, which need not be the one at hand. */
  rack: string;
  text: string;
  action?: { label: string; run(): void };
  /** Whether this change is possible all the same, for example because it only touches cables. Modules can never be picked up. */
  allows(before: Project, after: Project): boolean;
};

/** What a change was, as in "Opened patch Night Shift". */
export type ChangeAbout = {
  title: string;
  /** The states a file brought to the rack's passport with this change; Undo takes them out again, Redo puts them back. */
  arrived?: readonly string[];
};

export type Notice = {
  text: string;
  tone?: 'plain' | 'problem';
  action?: { label: string; run(): void };
  /** It waits until it is acted on or dismissed. */
  stays?: boolean;
  /** It answers nothing the user did, so it waits for empty hands and for other help to be done. */
  uninvited?: boolean;
  /** It tells of one's own racks and what became of them. A phone, where one only looks, is not told. */
  ofOwnRacks?: boolean;
};

export type Wiring = {
  project: Placed;
  /** The rack a module stands in, where that isn't the rack at hand. */
  rackOf(instanceId: string): string | undefined;
};

/** What there is exactly while a rack is in view. */
export type RackInView = {
  /** The id of its document. */ id: string;
  /** Null for the live rack. */
  document: Document | null;
  /** The saved project, without anything from the hand. */
  project: Project;
  /** What stands around it and the desk cables. */
  around: Around;
  /** Saves one change, which is also one undo. Resolves to false if nothing was saved. Changes run one after another. `about` names it where its effect alone wouldn't say what was done. */
  change(change: (project: Project) => Project, lead?: ReadonlySet<string>, about?: ChangeAbout): Promise<boolean>;
  /** The saved states around the present one, oldest first; the last of `future` is the next redo. */
  history: { past: readonly Project[]; future: readonly Project[] };
  /** Whether its modules and case are locked, as far as the workbench has heard. */
  modulesLocked: boolean;
};

/** A jack or pin a new cable can start in: of the rack at hand, or of anything on the desk. */
export type CableStart = { rack: Endpoint } | { desk: DeskEnd };

export interface Workbench {
  /** Null without a rack in view. */
  rack: RackInView | null;
  /**
   * What the desk in view goes by where it stands for all of it: its own name, or, with no rack in view, what stands on
   * it. Null for a desk without a name that has a rack in view.
   */
  deskName: string | null;
  /** The name the user gave the desk in view, or the one that is looked at. */
  namedDesk: string | null;
  /** Nothing stands on the desk in view, so there is nothing to cable. */
  bare: boolean;
  /** Who feeds whom: the rack's patch, or on a desk that of everything cabled on it, read as one. */
  wiring: Wiring;
  /** A click as one of the edits of model/edits, which is one change and one undo like `change`. */
  carryOut(edit: Edit, options?: CarryOptions): Promise<Outcome>;
  /** False while a conflict has to be dealt with first. */
  canChange: boolean;
  undo(): void;
  /** What names the step Undo would take back now, or null without one. */
  nextStep(): Promise<number | null>;
  /** Takes back that step if it is still the next one of what is shown, and says so if it is not. */
  undoStep(step: number | null): Promise<boolean>;
  /**
   * These racks have just been deleted in the list, which the next Undo takes back and the Redo after it does again.
   * Answers with what names that step.
   */
  deletedRacks(racks: readonly string[], moved?: Moved): Promise<number>;
  /** Racks have just been brought back in the list: those of the desk in view are there again. */
  broughtBack(): Promise<void>;
  /** The id of the rack that was in view when another window deleted it, until it is brought back. */
  deletedElsewhere: string | null;
  /** Takes all that stands on a desk off it, and deletes these racks with it, as one step of Undo. */
  deleteDesk(desk: string, racks?: readonly string[]): Promise<number | null>;
  /** Names a desk, or with an empty name takes its name; one step of Undo. */
  renameDesk(desk: string, name: string): Promise<unknown>;
  redo(): void;
  /** Draws the case that is being made, until it is given up with null. The rack can't be worked on meanwhile. */
  reshape(preview: CasePreview | null): void;
  /** Opens case mode with the case made this wide, as a Doepfer case if need be. */
  widenCase(hp: number): void;
  /** The width asked for with `widenCase`, as long as case mode is open. */
  wantedCaseHp: number | null;
  /** Whether a rack asked for now comes to stand on the desk it was asked for from. */
  rackForDesk: boolean;
  /** Whether modules and case can't be changed right now; if so, it has just said why. */
  refusesRebuild(): boolean;
  /** Draws another project instead of the open one, only to look at. Escape ends it. */
  show(shown: Shown | null): void;
  shown: Shown | null;
  /** Says why nothing can be changed right now, with the way out. */
  refuse(): void;

  /** Takes the rack of this document to hand, null being the live one. It empties the hand and the selection. */
  openDocument(document: Document | null): Promise<boolean>;
  /** Takes a desk into view in the same way, with a rack that stands on it at hand if it has one. */
  openDesk(desk: string): Promise<boolean>;
  /** The desk in view if more than the open rack stands on it, else null. */
  deskId: string | null;
  /** The desk of the open rack as it is seen, once something stands or is plugged beside it. */
  desk: Desk | null;
  /** Says whether the next rack that is new here is to stand on this desk once it is there. */
  putNextRackOnDesk(wanted: boolean): void;
  /** A module file that waits to be looked into in the library. */
  moduleFile: File | null;
  openModuleFile(file: File): void;
  /** Changes desk cables of the rack at hand, and with `rack` the rack too, as one step of Undo. */
  changeCables(rack: ((project: Project) => Project) | null, ops: DeskOp[], title: string): Promise<boolean>;
  /** Changes a desk and racks on it as one step of Undo. */
  changeTogether(step: TogetherStep): Promise<boolean>;
  /** Loads the open document again after the server has changed it. */
  reload(): Promise<unknown>;

  /** What to call the patch in view: like the saved patch, or else like the version, or else like the project. */
  patchName: string;

  hand: Hand;
  /** The cable in the hand was pulled out of the desk, which `hand` does not tell apart from a fresh one. */
  pulledOfDesk: boolean;
  /** Turns knobs, pulls sliders and clicks switches, to note where they stand. */
  turning: Turning;
  /** Takes a cable from the holder, or starts one in a jack. */
  takeCable(from?: Endpoint): void;
  /**
   * A new cable from the jack or pin under the pointer, in the rack or on the desk; else from the chosen one; else a
   * loose one.
   */
  takeCableHere(chosen?: CableStart): void;
  pullPlug(cableId: string, side: CableSide): void;
  takeModules(ids: readonly string[], leader: string, grip?: Point | null): void;
  /** Takes modules into the hand and asks for the exact place to put them. */
  placeExactly(ids: readonly string[], leader: string): void;
  /** Takes a module from the library that is not in the project yet. */
  takeNewModule(definition: Definition, variant?: string): void;
  aim(aim: Aim): void;
  /** Plugs in, or puts the modules down where they were last aimed. */
  plugIn(jack: Endpoint, again?: boolean): void;
  putDown(): void;
  putBack(): void;

  selection: Selection;
  part: ModulePart | null;
  select(selection: Selection, part?: ModulePart | null): void;
  /** What the pointer is over right now. Read it when acting; it does not cause a render. */
  pointed(): Pointed | null;
  /** Calls back when that changes. Returns how to stop. */
  onPointed(listener: () => void): () => void;
  /** Brings these cables forward while something in a layer points at them. Null ends it. */
  showCables(ids: ReadonlySet<string> | null): void;
  cablesShown: CablesShown;
  /** The tags of all cables one can tag: those of the rack at hand and those between things on the desk. */
  tags: Tagging;
  tagFilter: TagFilter;
  /** Puts these modules and jacks into the light. Null ends it, and so does closing the sheet. */
  light(lit: StageLight | null): void;

  view: View;
  setView(view: View): void;
  camera(request: Wanted): void;
  /** The module the camera stays with, or null. */
  focusedId: string | null;
  focus(instanceId: string | null): void;
  /** Looks closely at the jack at the other end of a cable. */
  goTo(instanceId: string, portId: string, cableId: string): void;

  /** The one sheet that is open, by the id its feature gave it. Opening one closes the others. */
  sheet: string | null;
  /** The sheet that shows and takes keys: none while a module in focus lies over the open one. */
  frontSheet: string | null;
  openSheet(id: string | null): void;
  /** Says something for a few seconds. */
  notify(notice: Notice): void;
  animations: boolean;
  /** The 3D scene once it is there. */
  scene3D(): RackScene | null;
  /**
   * Has the 3D studio built for a picture, unseen unless `seen`. Returns how to give it back, which leaves the view as it
   * was before.
   */
  borrowStudio(seen?: boolean): () => void;
}

/** A camera request without its serial number. */
export type Wanted = CameraRequest extends infer Request
  ? Request extends { serial: number }
    ? Omit<Request, 'serial'>
    : never
  : never;

/** Something else than tags that only some cables have, asked for on top of them. */
export type Narrowing = { id: string; label: string; cables: ReadonlySet<string> };
