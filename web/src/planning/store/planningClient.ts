import { backend } from '../../backend';
import type { Project } from '../../generated/contracts';
import { RACK_ID } from '../model/workspace';

/** Stands for the real rack as it was when it was locked. It can only be looked at. */
export const AS_LOCKED = 'locked';

/** The rack a version is, as operations name it. Undefined stands for the current rack itself, as in the workbench. */
export const rackOfVersion = (id: string): string | undefined => (id === RACK_ID ? undefined : id);

/** All desks as they are kept, also those of racks that are not open. */
export const keptDesks = async () => (await backend().loadDesks()).desks.map(({ desk }) => desk);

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

/**
 * The content of a version with its revision as stored at this moment, without opening it: for whatever has to know
 * whether it has changed meanwhile. What is only looked at is read as held, from `pageRacks`.
 */
export async function loadVersionStateNow(id: string): Promise<{ project: Project; etag: string }> {
  const { project, revision } = await (id === AS_LOCKED
    ? backend().loadLockedRack()
    : backend().loadRack({ rack: rackOfVersion(id) }));
  return { project, etag: revision };
}
export const loadVersionNow = async (id: string): Promise<Project> => (await loadVersionStateNow(id)).project;
