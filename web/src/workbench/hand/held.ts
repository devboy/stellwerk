import type { Project } from '../../generated/contracts';
import type { CableInHand } from '../../model/cableInHand';
import { NOWHERE, type Aim, type ModulesInHand } from '../../model/moduleInHand';
import type { Notice, Workbench } from '../api';

export type Held = { cable: CableInHand | null; modules: ModulesInHand | null; aim: Aim };
export const EMPTY: Held = { cable: null, modules: null, aim: NOWHERE };

export type HandOptions = {
  project: Project | undefined;
  canChange: boolean;
  change(change: (project: Project) => Project, lead?: ReadonlySet<string>): Promise<boolean>;
  carryOut: Workbench['carryOut'];
  notify(notice: Notice): void;
  /** Says why nothing can be changed right now. */
  refuse(): void;
  /** Set while modules have to stay where they are; it says why. */
  keepsModules: (() => void) | null;
  unlock(id: string): void;
  /** A cable was plugged in, or modules were put down. */
  onPlugged(cableId: string): void;
  onPlaced(ids: readonly string[], leader: string): void;
};

/** What handling cables and modules is made of: the hand as it is now, and the one save that may be under way. */
export type HandCore = HandOptions & {
  now(): Held;
  hold(next: Held): void;
  /** Whether something new may be taken or done, saying why not. */
  ready(): boolean;
  save(work: (project: Project) => Project, lead?: ReadonlySet<string>): Promise<boolean>;
  /** The same for an edit. */
  send: Workbench['carryOut'];
  /** Says that what was tried does not work there. */
  miss(): void;
};
