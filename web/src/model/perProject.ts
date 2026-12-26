import type { Project } from '../generated/contracts.ts';

/** Works something out once for each state of a project. A change makes a new project, so nothing gets out of date. */
export function perProject<Derived>(read: (project: Project) => Derived): (project: Project) => Derived {
  const known = new WeakMap<Project, Derived>();
  return project => {
    let derived = known.get(project);
    if (derived === undefined) known.set(project, (derived = read(project)));
    return derived;
  };
}
