import { backend } from '../backend';
import { download } from '../workbench/fileActions';

/** Downloads modules of this rack with their pictures as one file; all of them unless some are named. */
export async function exportBundle(rack: string | undefined, definitionIds?: string[], name = 'stellwerk-modules') {
  const { content } = await backend().exportModules({ rack, definitionIds });
  download({ name: `${name}.stellwerk-module`, content });
}
