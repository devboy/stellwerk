import type { Instance, Project } from '../generated/contracts.ts';

/** What is noted on a module; none of it changes where anything stands. */
const NOTED = new Set(['values', 'settings', 'notes']);

const standsAs = (a: Instance, b: Instance) =>
  a === b ||
  [...new Set([...Object.keys(a), ...Object.keys(b)])].every(
    key => NOTED.has(key) || a[key as keyof Instance] === b[key as keyof Instance],
  );

/** Whether two states of a project differ in nothing but what is noted on the modules, as while a knob is turned. */
export const sameArrangement = (a: Project, b: Project): boolean =>
  a.case === b.case &&
  a.patch === b.patch &&
  a.definitions === b.definitions &&
  a.instances.length === b.instances.length &&
  a.instances.every((instance, index) => standsAs(instance, b.instances[index]!));
