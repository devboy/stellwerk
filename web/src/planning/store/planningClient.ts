import { backend } from '../../backend';
import { learnRackNames } from '../../client/rackNames';
import type { Case, Choice, FileOpening, PlanningState, PlanningWorkspace, Project } from '../../generated/contracts';
import { RACK_ID } from '../model/workspace';

export type Revised = { workspace: PlanningWorkspace; etag: string };

/** Stands for the real rack as it was when it was locked. It can only be looked at. */
export const AS_LOCKED = 'locked';

/** The rack a version is, as operations name it. Undefined stands for the current rack itself, as in the workbench. */
export const rackOfVersion = (id: string): string | undefined => (id === RACK_ID ? undefined : id);

/** Every answer with the list goes through here, so that a rename is known everywhere at once. */
const revised = ({ workspace, revision }: PlanningState): Revised => {
  learnRackNames(workspace.versions);
  return { workspace, etag: revision };
};

/** All desks as they are kept, also those of racks that are not open. */
export const keptDesks = async () => (await backend().loadDesks()).desks.map(({ desk }) => desk);
export const loadWorkspace = async () => revised(await backend().loadPlanning());
export const saveWorkspace = async (workspace: PlanningWorkspace, etag: string) =>
  revised(await backend().savePlanning({ workspace, revision: etag }));
/** Brings back the last good list when the present one is lost or damaged. */
export const restoreWorkspace = async () => revised(await backend().restorePlanning());
/** Saves an exact copy of a version under a new name. It becomes the last in the list. */
export const copyVersion = async (fromId: string, name: string, etag: string) =>
  revised(await backend().addVersion({ fromId, name, revision: etag }));
/** Saves a new rack without modules and cables, with the module library of a version, in its case or in another one. */
export const emptyVersion = async (fromId: string, name: string, inCase: Case, etag: string) =>
  revised(await backend().addVersion({ fromId, name, empty: true, case: inCase, revision: etag }));
/** Saves the rack of a project file as a rack of its own, named like the project in it. */
export const fileVersion = async (yaml: string, etag: string) =>
  revised(await backend().addVersion({ fromId: '', name: '', yaml, revision: etag }));

/**
 * What a file holds, and how its rack stands to those here; `target` names the rack to hold it against, and `member`
 * one of the racks of a file with a desk.
 */
export const readFile = (file: File, target = '', member = '') => backend().readRackFile({ file, target, member });
/** Notes on a rack here that it has what is in the file, and gives the states that are new to it. */
export const noteFile = async (file: File, target: string, member = '') =>
  (await backend().noteRackFile({ file, target, member })).states;
export const restateRack = (id: string, states: readonly string[], present: boolean) =>
  backend().restatePassport({ rack: rackOfVersion(id), states: [...states], present });
/** Adds the rack of a file. */
export const openedFile = async (file: File, as: FileOpening['as'], target: string, member: string, etag: string) =>
  revised(await backend().openRackFile({ file, as, target, member, revision: etag }));

/** Saves a new rack with the modules of a ModularGrid file, beside the library of a version. */
export const importedVersion = async (
  fromId: string,
  name: string,
  inCase: Case,
  csv: string,
  choices: Record<string, Choice>,
  etag: string,
) => revised(await backend().addVersion({ fromId, name, case: inCase, csv, choices, revision: etag }));

/** Saves the rack of a share link as a version of its own. */
export const linkedVersion = async (link: string, name: string, etag: string, member = '') =>
  revised(await backend().addVersion({ fromId: '', link, member, name, revision: etag }));

/** The content of a version with its revision, without opening it. */
export async function loadVersionState(id: string): Promise<{ project: Project; etag: string }> {
  const { project, revision } = await (id === AS_LOCKED
    ? backend().loadLockedRack()
    : backend().loadRack({ rack: rackOfVersion(id) }));
  return { project, etag: revision };
}
export const loadVersion = async (id: string): Promise<Project> => (await loadVersionState(id)).project;
