import { createNames } from './names.ts';
import type { Connection, Endpoint, Project } from '../generated/contracts.ts';
import { endpointInfo } from './commands.ts';
import { equalEndpoints } from './projectIndex.ts';
import { isPin } from './leads.ts';
import { perProject } from './perProject.ts';
import type { Patched, Placed } from './patched.ts';

const jackKey = ({ instanceId, portId }: Endpoint) => `${instanceId}\u0000${portId}`;

/** The cables plugged into a jack, bottom plug first. Their order in the project is the stack order. */
export function jackStack(project: Patched, endpoint: Endpoint): readonly Connection[] {
  return project.patch.connections.filter(
    ({ from, to }) => equalEndpoints(from, endpoint) || equalEndpoints(to, endpoint),
  );
}

/**
 * Puts the cables at a jack into a new order, bottom first. They only swap the places they already have among all
 * cables, so that stacks at their other ends change as little as possible.
 */
export function restack(project: Project, endpoint: Endpoint, connectionIds: readonly string[]): Project {
  const stack = jackStack(project, endpoint),
    byId = new Map(stack.map(cable => [cable.id, cable]));
  const wanted = connectionIds.flatMap(id => byId.get(id) ?? []);
  if (wanted.length !== stack.length || new Set(wanted).size !== stack.length)
    throw new Error('The cables at this jack have changed.');
  if (wanted.every((cable, index) => cable === stack[index])) return project;
  let next = 0;
  return {
    ...project,
    patch: {
      ...project.patch,
      connections: project.patch.connections.map(cable => (byId.has(cable.id) ? wanted[next++]! : cable)),
    },
  };
}

/** Finds the jacks where two or more outputs meet, directly or through other cables and stacks. */
export const joinedOutputs = perProject((project: Patched): ((endpoint: Endpoint) => boolean) => {
  const parents = new Map<string, string>(),
    jacks = new Map<string, Endpoint>();
  const root = (key: string): string => {
    let top = key;
    while (parents.get(top) !== undefined) top = parents.get(top)!;
    return top;
  };
  for (const { from, to } of project.patch.connections) {
    jacks.set(jackKey(from), from).set(jackKey(to), to);
    const a = root(jackKey(from)),
      b = root(jackKey(to));
    if (a !== b) parents.set(a, b);
  }
  const outputs = new Map<string, number>();
  for (const [key, jack] of jacks) {
    if (endpointInfo(project, jack).port?.direction === 'out')
      outputs.set(root(key), (outputs.get(root(key)) ?? 0) + 1);
  }
  return endpoint => (outputs.get(root(jackKey(endpoint))) ?? 0) > 1;
});

/** Names a jack together with what is plugged into it, for example "Metropolix X - 2 cables" or "BD TRIG - 2 clips". */
export function stackName(project: Placed, endpoint: Endpoint): string {
  return withCables(
    createNames(project).place(endpoint),
    jackStack(project, endpoint).length,
    isPin(endpointInfo(project, endpoint).port),
  );
}

export const withCables = (jack: string, count: number, pin = false) =>
  count ? `${jack} - ${count} ${pin ? 'clip' : 'cable'}${count === 1 ? '' : 's'}` : jack;
