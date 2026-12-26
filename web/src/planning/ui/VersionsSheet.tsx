import type { RackVersion } from '../../generated/contracts';
import { Button, IconButton, ListRow, Sheet } from '../../design';
import type { ReactNode } from 'react';
import { deletedOnes, freeAmong, isLocked, isOwnRack, RACK_ID } from '../model/workspace';
import type { Planner } from '../usePlanner';
import { AS_LOCKED } from '../store/planningClient';
import { NameForm, Rows, RowWithTools, when } from './parts';
import type { Asking } from './useVersionsSheet';

/** Something to do, and in one sentence what it leads to. */
const Offer = ({ text, children }: { text: string; children: ReactNode }) => (
  <div>
    {children}
    <small>{text}</small>
  </div>
);

type Props = {
  planner: Planner;
  /** The version looked at, and the name of the one shown in the rack if it is not the open one. */
  chosen: RackVersion;
  shown: { name: string } | null;
  asking: Asking;
  showDeleted: boolean;
  onShowDeleted(show: boolean): void;
  onAsk(what: NonNullable<Asking>['for'], id?: string): void;
  onAnswered(): void;
  onHere(id: string): void;
  onChoose(id: string): void;
  onMakeCurrent(id: string): void;
  onCompare(id: string): void;
  onClose(): void;
  onSheet: Planner['workbench']['openSheet'];
};

/** The list of versions with what can be done to each, and the questions that brings up. */
export function VersionsSheet({
  planner,
  chosen,
  shown,
  asking,
  showDeleted,
  onShowDeleted,
  onAsk: ask,
  onAnswered,
  onHere,
  onChoose: choose,
  onMakeCurrent: makeCurrent,
  onCompare: compareWith,
  onClose: close,
  onSheet: openSheet,
}: Props) {
  const { open, versions } = planner,
    deleted = deletedOnes(planner.workspace).versions,
    rack = versions.find(({ id }) => id === RACK_ID)!;
  const describe = ({ id, createdAt, fromId, deletedAt }: RackVersion) =>
    [
      id === open.id && 'Open now',
      deletedAt && 'Deleted',
      id === RACK_ID && 'The rack you own',
      isLocked(planner.workspace, id) && 'Modules locked',
      createdAt &&
        `${when(createdAt)}${fromId ? `, from ${planner.workspace.versions.find(version => version.id === fromId)?.name ?? 'a deleted version'}` : ''}`,
    ]
      .filter(Boolean)
      .join(' · ');
  const form = (id: string) =>
    asking?.id === id &&
    asking.for !== 'rebuilt' &&
    asking.for !== 'new' && (
      <NameForm
        key={asking.for}
        label={asking.for === 'name' ? 'Name' : asking.for === 'idea' ? 'Name of the idea' : 'Name of the copy'}
        action={asking.for === 'name' ? 'Rename' : asking.for === 'idea' ? 'Start' : 'Keep'}
        proposal={
          asking.for === 'name'
            ? chosen.name
            : freeAmong(asking.for === 'idea' ? 'Idea' : versions.find(version => version.id === id)!.name, versions)
        }
        onClose={() => onAnswered()}
        onName={name => {
          const work =
            asking.for === 'name'
              ? planner.rename(id, name)
              : asking.for === 'idea'
                ? planner.startIdea(id, name)
                : planner.keepCopy(id, name);
          return work.then(done => {
            if (done) {
              onAnswered();
              if (asking.for === 'idea') openSheet(null);
            }
          });
        }}
      />
    );

  return (
    <Sheet
      size="beside"
      title="Versions"
      detail={
        shown
          ? `You are looking at ${shown.name}. ${open.name} is still the open one.`
          : open.deletedAt
            ? `${open.name} is open, but was deleted. Bring it back to go on with it.`
            : `${open.name} is open. What you change goes there and nowhere else.`
      }
      onClose={close}
    >
      <div data-testid="planning-versions">
        {planner.changedOutside && (
          <p className="planning-warning" role="status">
            <span>Another program changed the locked rack: {planner.changedOutside}.</span>
            <Button onClick={() => compareWith(AS_LOCKED)}>Look at it</Button>
            <Button onClick={() => void planner.acceptChange()}>That is fine</Button>
          </p>
        )}
        {asking?.for === 'rebuilt' && (
          <section className="planning-question" role="alertdialog" aria-label="Is it really built like this?">
            <p>
              The modules of {rack.name} are locked. Have you rebuilt it like {open.name}?
            </p>
            <Button
              look="main"
              onClick={() => {
                onAnswered();
                void planner.makeCurrent(asking.id);
              }}
            >
              Yes, take it over
            </Button>
            <Button
              onClick={() => {
                onAnswered();
                compareWith(RACK_ID);
              }}
            >
              Not yet, show what to change
            </Button>
          </section>
        )}
        {asking?.for === 'new' && (
          <NameForm
            label="Name of the new rack"
            action="Start"
            proposal={freeAmong('New rack', versions)}
            onClose={() => onAnswered()}
            onName={name =>
              planner.newRack(name).then(done => {
                if (done) onAnswered();
              })
            }
          />
        )}
        <Rows label="Versions">
          {versions.map(version => (
            <RowWithTools
              key={version.id}
              onHere={() => onHere(version.id)}
              below={form(version.id)}
              tools={
                <>
                  <IconButton
                    icon="plus"
                    label="Try an idea on a copy"
                    keys={['I']}
                    side="left"
                    onClick={() => ask('idea', version.id)}
                  />
                  <IconButton
                    icon="edit"
                    label="Rename"
                    keys={['R']}
                    side="left"
                    onClick={() => ask('name', version.id)}
                  />
                  {versions.length > 1 && (
                    <IconButton
                      icon="versions"
                      label="Compare"
                      keys={['M']}
                      side="left"
                      onClick={() => compareWith(version.id)}
                    />
                  )}
                  {version.id !== RACK_ID && (
                    <IconButton
                      icon="remove"
                      label="Delete"
                      keys={['⌫']}
                      side="left"
                      onClick={() => void planner.remove(version.id)}
                    />
                  )}
                </>
              }
            >
              <ListRow
                onPoint={pointed => {
                  if (pointed) onHere(version.id);
                }}
                title={version.name}
                detail={describe(version)}
                icon={isLocked(planner.workspace, version.id) ? 'lock' : isOwnRack(version) ? 'rack' : 'versions'}
                on={version.id === open.id}
                onClick={() => choose(version.id)}
              />
            </RowWithTools>
          ))}
        </Rows>
        <div className="planning-choices">
          <Offer text={`On a copy. ${chosen.name} stays as it is.`}>
            <Button look="main" icon="plus" keys={['I']} onClick={() => ask('idea')}>
              Try an idea
            </Button>
          </Offer>
          <Offer text="Empty, in the case you choose, with the same module library.">
            <Button icon="rack" onClick={() => ask('new')}>
              New rack
            </Button>
          </Offer>
          <Offer text={`Saves how ${chosen.name} is now, to come back to.`}>
            <Button keys={['C']} onClick={() => ask('copy')}>
              Keep a copy
            </Button>
          </Offer>
          {open.id !== RACK_ID && (
            <Offer text={`${rack.name} becomes like ${open.name}. How it was is kept.`}>
              <Button icon="rack" onClick={() => void makeCurrent(open.id)}>
                Use it as {rack.name}
              </Button>
            </Offer>
          )}
          {planner.locked ? (
            <Offer text="Then modules can be moved again.">
              <Button icon="unlock" onClick={() => void planner.setLocked(false)}>
                Unlock the modules
              </Button>
            </Offer>
          ) : (
            open.id === RACK_ID && (
              <Offer text="Nothing moves by accident. Cables and knobs stay free.">
                <Button icon="lock" onClick={() => void planner.setLocked(true)}>
                  Lock the modules
                </Button>
              </Offer>
            )
          )}
        </div>
        {deleted.length > 0 && (
          <details
            className="planning-deleted"
            open={showDeleted}
            onToggle={event => onShowDeleted(event.currentTarget.open)}
          >
            <summary>{deleted.length} deleted, can be brought back</summary>
            {deleted.map(version => (
              <ListRow
                key={version.id}
                title={version.name}
                detail={`Deleted ${when(version.deletedAt!)}`}
                fact="Bring back"
                onClick={() => void planner.restore(version.id)}
              />
            ))}
          </details>
        )}
      </div>
    </Sheet>
  );
}
