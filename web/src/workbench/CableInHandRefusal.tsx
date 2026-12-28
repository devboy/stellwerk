import { plugRefusal, takesNoPlug } from '../model/blankPanel';
import { createNames } from '../model/names';
import { indexProject } from '../model/projectIndex';
import type { Project } from '../generated/contracts';

/** Why the module under the pointer takes no plug, or null where one can go on. */
export function refusalAt(project: Project, instanceId: string | null): string | null {
  const definition = instanceId ? indexProject(project).definitionOf(instanceId) : undefined;
  return definition && takesNoPlug(definition) ? plugRefusal(createNames(project).module(instanceId!)) : null;
}

export function Refusal({ why }: { why: string }) {
  return (
    <span className="in-hand" data-tone="blocked">
      <strong>{why}</strong>
    </span>
  );
}
