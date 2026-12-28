import type { Project } from '../../generated/contracts.ts';
import type { Action, RackInView } from '../../workbench/api.ts';
import { tookPanel } from '../lastPanels.ts';
import { choosePanel } from '../../model/commands.ts';
import { indexProject } from '../../model/projectIndex.ts';

/** Another panel for the selected modules, where they are all of one kind that has several. */
export function panelActions(
  { project, change }: Pick<RackInView, 'project' | 'change'>,
  ids: readonly string[],
): Action[] {
  const { instances, panelsOf } = indexProject(project),
    definitionId = ids.length ? instances.get(ids[0]!)?.definitionId : undefined;
  if (!definitionId || ids.some(id => instances.get(id)?.definitionId !== definitionId)) return [];
  const whose = ids.length > 1 ? ` of ${ids.length} modules` : '';
  return panelsOf(ids[0]!)
    .filter(({ id }) => choosePanel(project, ids, id) !== project)
    .map(({ id, name }) => ({
      id: `module.panel.${id}`,
      title: `Panel${whose}: ${name}`,
      words: 'faceplate variant colour',
      group: 'Modules',
      run: () => {
        void change((current: Project) => choosePanel(current, ids, id), new Set(ids)).then(done => {
          if (done) tookPanel(definitionId, id);
        });
      },
    }));
}
