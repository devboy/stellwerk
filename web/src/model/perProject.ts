/** Works something out once for each state of a project or patch. A change makes a new one, so nothing gets out of date. */
export function perProject<Read extends object, Derived>(read: (project: Read) => Derived): (project: Read) => Derived {
  const known = new WeakMap<Read, Derived>();
  return project => {
    let derived = known.get(project);
    if (derived === undefined) known.set(project, (derived = read(project)));
    return derived;
  };
}
