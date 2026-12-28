import type { Project } from '../generated/contracts.ts';

/** Who is plugged into whom. A rack says that, and so does a desk read as one patch: whoever only reads it takes this. */
export type Patched = Pick<Project, 'definitions' | 'instances' | 'patch'>;

/** A patch with the case its modules are placed in, where there is one. */
export type Placed = Patched & Partial<Pick<Project, 'case'>>;

export const NOTHING_PATCHED: Patched = { definitions: [], instances: [], patch: { connections: [], paths: [] } };
