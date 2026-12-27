import type { RefObject } from 'react';
import { allCablesWords, countEverywhere } from '../../model/cableCount';
import { Button, Empty, HintLine, ListRow, Sheet, Swatch } from '../../design';
import type { Workbench } from '../../workbench/api';
import type { Planner } from '../usePlanner';
import { GuideWords, isLongNote } from './GuideWords';
import { PrintedSteps } from './PrintedSteps';
import type { Pair } from './useCompareSheet';
import type { GuideSteps } from './useGuideSteps';

type Toggled = { on: boolean; set(on: boolean): void };
type Props = {
  workbench: Workbench;
  planner: Planner;
  pair: Pair | null;
  at: GuideSteps;
  listed: Toggled;
  wholeNote: Toggled;
  printing: Toggled;
  list: RefObject<HTMLDivElement | null>;
  onGoTo(key: string): void;
  onGo(by: number): void;
  onDone(): void;
  onRestart(): void;
};

/** The step in words with the way onwards under it, the list of all of them, and the sheet to print. */
export function GuideSheet({
  workbench,
  planner,
  pair,
  at: { steps, step, index, done, shown, problem },
  listed,
  wholeNote,
  printing,
  list,
  onGoTo,
  onGo: go,
  onDone,
  onRestart,
}: Props) {
  const nameOf = (id: string) => planner.versions.find(version => version.id === id)?.name ?? '',
    finished = steps?.filter(({ key }) => done.has(key)).length ?? 0;
  const title = pair ? 'Rebuild' : 'Patch guide',
    from = pair
      ? `From ${nameOf(pair.before)} to ${nameOf(pair.after)}`
      : [planner.openPatch?.name, planner.open.name].filter(Boolean).join(' · ');
  /** What the steps of a patch count; those of a rebuild are not all cables. */
  const cables =
    !pair && steps
      ? allCablesWords(
          countEverywhere(
            workbench.project,
            workbench.around?.cables ?? [],
            new Set(steps.flatMap(({ cableId }) => cableId ?? [])),
          ),
        )
      : null;
  const close = () => workbench.openSheet(null);
  const hints = step
    ? [
        { id: 'done', keys: ['↵'], label: 'Done', run: () => onDone() },
        { id: 'previous', keys: ['←'], label: 'Previous', run: index > 0 ? () => go(-1) : undefined },
        { id: 'skip', keys: ['→'], label: 'Skip', run: index < steps!.length - 1 ? () => go(1) : undefined },
        ...(isLongNote(step.note)
          ? [
              {
                id: 'note',
                keys: ['N'],
                label: wholeNote.on ? 'Shorter note' : 'Whole note',
                run: () => wholeNote.set(!wholeNote.on),
              },
            ]
          : []),
        {
          id: 'list',
          keys: ['L'],
          label: listed.on ? 'Only this step' : 'All steps',
          run: () => listed.set(!listed.on),
        },
        { id: 'print', keys: ['P'], label: 'Print', run: () => printing.set(true) },
      ]
    : [];
  return (
    <>
      <section
        className="guide k-ui"
        role="dialog"
        aria-label={`${title}. ${from}`}
        data-covers="bottom"
        data-testid="planning-guide"
      >
        {problem ? (
          <Empty title="This rack cannot be shown" text={problem} />
        ) : !steps ? (
          <p role="status">Loading…</p>
        ) : !step ? (
          <Empty title="Nothing to do" text="Both are built the same way." />
        ) : (
          <>
            {!listed.on && (
              <GuideWords
                step={step}
                project={pair ? (shown?.project ?? workbench.project) : workbench.wiring.project}
                wholeNote={wholeNote.on}
              />
            )}
            {index === 0 && !listed.on && (
              <p className="guide__what k-small">
                <strong>{title}</strong>: one cable after the other, to follow at the real rack.
              </p>
            )}
            <div className="guide__progress">
              <strong>
                {index + 1} of {steps.length}
              </strong>
              {cables && <small>{cables}</small>}
              <progress max={steps.length} value={finished} aria-label="Progress" />
              <span role="status">
                {finished === steps.length
                  ? 'Everything is done'
                  : done.has(step.key)
                    ? 'This one is done'
                    : `${finished} done`}
              </span>
              {finished === steps.length && pair && (
                <Button icon="rack" onClick={() => void planner.makeLike(pair.before, pair.after)}>
                  Make {nameOf(pair.before)} like {nameOf(pair.after)}
                </Button>
              )}
              {finished > 0 && <Button onClick={onRestart}>Start over</Button>}
            </div>
          </>
        )}
        <HintLine onBack={close} hints={hints} />
      </section>
      {listed.on && steps && (
        <Sheet size="beside" title={title} detail={from} onClose={() => listed.set(false)}>
          <div ref={list} className="planning-rows">
            {steps.map(item => (
              <ListRow
                key={item.key}
                title={item.ends ? `${item.ends[0].module} → ${item.ends[1].module}` : item.title}
                detail={item.ends ? `${item.ends[0].name} → ${item.ends[1].name}` : item.detail}
                picture={item.color ? <Swatch color={item.color} name="" /> : undefined}
                fact={done.has(item.key) ? 'Done' : item.kind === 'unplug' ? 'Unplug' : undefined}
                on={item === step}
                onClick={() => onGoTo(item.key)}
              />
            ))}
          </div>
        </Sheet>
      )}
      {printing.on && steps && (
        <PrintedSteps
          printed={{
            title,
            subtitle: [
              from,
              cables,
              new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }),
            ]
              .filter(Boolean)
              .join(' · '),
            note: pair ? undefined : planner.openPatch?.note,
            steps,
          }}
          onDone={() => printing.set(false)}
        />
      )}
    </>
  );
}
