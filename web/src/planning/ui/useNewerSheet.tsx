import { useMemo, useState } from 'react';
import type { FileContent } from '../../generated/contracts';
import { Button, Choice, Empty, Sheet } from '../../design';
import { describeChange } from '../../model/changeSummary';
import { counted } from '../../model/counted';
import type { Action, Workbench } from '../../workbench/api';
import { sameBuild } from '../model/build';
import { compareRacks, isSame } from '../model/compareRacks';
import { comparisonPicture, type Side } from '../model/comparisonPicture';
import { isLocked } from '../model/workspace';
import { useVersionProject } from '../store/useVersionProject';
import type { Planner } from '../usePlanner';
import { Differences } from './Differences';
import { when } from './parts';
import { useScenery } from './useScenery';

const NEWER = 'planning.newer';

/** A file whose rack is here already, and what was found out about it. `spare` is the rack it had come in as. */
type Asked = { file: File; found: FileContent; spare?: string };

const WORDS = {
  further: ['A newer', 'It goes on from the state that stands here; you have changed nothing in it since.'],
  older: ['An older', 'It is older than what stands here.'],
  both: ['Another', 'You have both changed it since you last handed it over.'],
  unlinked: ['A newer', 'The file does not say which rack it comes from.'],
} as const;

/** What a file would change in a rack that is here, shown before anything is saved, and what can be done with it. */
export function useNewerSheet(workbench: Workbench, planner: Planner | null) {
  const [asked, setAsked] = useState<Asked | null>(null),
    [side, setSide] = useState<Side>('after'),
    [pointedCable, setPointedCable] = useState<string | null>(null);
  const { openSheet, camera } = workbench,
    isOpen = workbench.sheet === NEWER && !!asked && !!planner;
  const target = isOpen ? asked.found.target! : null;
  const here = useVersionProject(target, planner && { id: planner.open.id, project: workbench.project });
  const taken = asked?.found.taken;
  const comparison = useMemo(
    () => (here.project && taken ? compareRacks(here.project, taken) : null),
    [here.project, taken],
  );
  const picture = useMemo(
    () =>
      isOpen && comparison && here.project && taken
        ? comparisonPicture(
            { before: { name: 'Yours', project: here.project }, after: { name: 'From the file', project: taken } },
            comparison,
            side,
          )
        : null,
    [isOpen, comparison, side],
  );
  const changed = comparison
    ? [...new Set([...comparison.modules, ...comparison.controls].map(({ instanceId }) => instanceId))]
    : [];
  useScenery(workbench, isOpen, {
    shown: picture,
    cables: pointedCable ? [pointedCable] : null,
    light: { look: 'compare', instanceIds: changed },
  });

  const ask = (file: File, found: FileContent, spare?: string) => {
    setAsked({ file, found, spare });
    setSide('after');
    openSheet(NEWER);
    camera({ to: 'rack' });
  };
  const actions: Action[] = [
    {
      id: 'planning.newer.flip',
      title: 'Show the other side',
      keys: ['x', 'arrowleft', 'arrowright'],
      group: 'Plan',
      during: NEWER,
      run: () => setSide(current => (current === 'after' ? 'before' : 'after')),
    },
  ];
  if (!isOpen) return { ask, actions, sheet: null };

  const { file, found, spare } = asked,
    relation = found.relation as keyof typeof WORDS,
    [kind, sentence] = WORDS[relation],
    name = planner.workspace.versions.find(({ id }) => id === target)!.name,
    close = () => openSheet(null);
  const locked = isLocked(planner.workspace, target!) && !!here.project && !!taken && !sameBuild(here.project, taken);
  const take = () => {
    close();
    void planner.takeFile(file, found, here.project!, spare);
  };
  const keepBeside = () => {
    close();
    void planner.receiveFile(file, 'variation', target!);
  };
  const takeIt = (main: boolean) => (
    <Button key="take" look={main ? 'main' : undefined} disabled={!comparison || locked} onClick={take}>
      Take it
    </Button>
  );
  const variation = (main: boolean) => (
    <Button key="variation" look={main ? 'main' : undefined} onClick={keepBeside}>
      Keep as a variation
    </Button>
  );
  const cancel = (label: string, main = false) => (
    <Button key="cancel" look={main ? 'main' : undefined} onClick={close}>
      {label}
    </Button>
  );
  const offers = {
    further: [takeIt(true), variation(false), cancel('Cancel')],
    older: [cancel('Keep yours', true), variation(false), takeIt(false)],
    both: [variation(true), takeIt(false), cancel('Cancel')],
    // It is in the racks already, so there is nothing to keep beside.
    unlinked: [takeIt(true), cancel('Keep both')],
  }[relation];

  return {
    ask,
    actions,
    sheet: (
      <Sheet
        size="beside"
        title={`${kind} ${name}`}
        detail={`From ${file.name}${found.savedAt ? `, saved ${when(found.savedAt)}` : ''}. ${sentence}`}
        foot={<div className="planning-actions">{offers}</div>}
        onClose={close}
      >
        <div data-testid="planning-newer">
          <div className="planning-actions planning-actions--first">
            <Choice<Side>
              label="What the rack shows"
              value={side}
              onChange={setSide}
              options={[
                { value: 'before', label: 'Yours' },
                { value: 'after', label: 'From the file' },
              ]}
            />
          </div>
          {here.problem ? (
            <Empty title="This rack cannot be shown" text={here.problem} />
          ) : !comparison || !here.project || !taken ? (
            <p className="k-small" role="status">
              Loading…
            </p>
          ) : isSame(comparison) ? (
            <Empty
              title="Modules, cables and case are the same"
              text={describeChange(here.project, taken) ?? 'Only a detail is different.'}
            />
          ) : (
            <Differences
              before={here.project}
              after={taken}
              comparison={comparison}
              goTo={(instanceIds, wanted) => {
                setSide(wanted);
                camera(instanceIds.length ? { to: 'modules', instanceIds: [...new Set(instanceIds)] } : { to: 'rack' });
              }}
              point={setPointedCable}
            />
          )}
          {found.replaced.length > 0 && (
            <p className="planning-warning">
              <span>
                {counted(found.replaced.length, 'module')} of your own would change to theirs:{' '}
                {found.replaced.join(', ')}
              </span>
            </p>
          )}
          {locked ? (
            <p className="planning-warning">
              <span>The modules of {name} are locked. Unlock them to take it.</span>
            </p>
          ) : (
            <p className="k-small">One Undo takes it back.</p>
          )}
        </div>
      </Sheet>
    ),
  };
}
