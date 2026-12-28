import type { RackVersion } from '../../generated/contracts';
import { Button, Icon, IconButton, ListRow, Sheet } from '../../design';
import { counted } from '../../model/counted';
import { canDelete, deletedGroups } from '../model/racks';
import { isLocked, versions } from '../model/workspace';
import { AS_LOCKED } from '../store/planningClient';
import type { RackSizes } from '../store/useRackSizes';
import type { Planner } from '../usePlanner';
import type { ListedRack } from '../model/deskList';
import type { DeskRow } from './useDeskRows';
import { NameForm, Rows, RowWithTools, when } from './parts';

type Props = {
  planner: Planner;
  sizes: RackSizes;
  /** The name of the rack shown in the place of the open one, if the list points at another. */
  shown: string | null;
  /** The rack that is being given a new name. */
  renaming: string | null;
  showDeleted: boolean;
  onShowDeleted(show: boolean): void;
  onHere(id: string): void;
  /** Whether it is known which rack stands on which desk; no row is shown before. */
  ready: boolean;
  /** The desks that are listed, each with its racks, and the racks that stand on none of them. */
  desks: readonly DeskRow[];
  others: readonly ListedRack[];
  onOpenDesk(id: string): void;
  onRenameDesk(id: string, name: string): Promise<unknown>;
  onDeleteDesk(id: string): void;
  onOpen(id: string): void;
  onRename(id: string): void;
  onRenamed(): void;
  onDuplicate(id: string): void;
  onDelete(id: string): void;
  onNew(): void;
  onCompareOutside(): void;
  onClose(): void;
};

/** The desks with their racks and the racks on no desk, each with what can be done to it. */
export function RacksSheet({
  planner,
  sizes,
  shown,
  renaming,
  showDeleted,
  onShowDeleted,
  onHere,
  onOpen,
  onRename,
  onRenamed,
  onDuplicate,
  onDelete,
  ready,
  desks,
  others,
  onRenameDesk,
  onOpenDesk,
  onDeleteDesk,
  onNew,
  onCompareOutside,
  onClose,
}: Props) {
  const { open, workspace } = planner,
    deleted = deletedGroups(workspace);
  const looking = (name: string) => `Looking at ${name}.`,
    { deskName } = planner.workbench,
    atRest = !open
      ? deskName === null
        ? 'No rack is open.'
        : `${deskName} is open.`
      : open.deletedAt
        ? `${open.name} is open, but was deleted. Bring it back to go on with it.`
        : `${open.name} is open.`;
  const isVariationOf = new Map(
    planner.families.flatMap(({ variations }) => variations.map(({ id }) => [id, true] as const)),
  );
  // A rack that goes to another desk or off one keeps its row, and with it the keyboard: it goes by its own id, except
  // where it is listed a second time.
  const listed = new Set<string>();
  const row = (version: RackVersion, inset: boolean, under = '') => {
    const key = listed.has(version.id) ? under + version.id : version.id;
    listed.add(version.id);
    const isVariation = isVariationOf.has(version.id),
      size = sizes.of(version.id),
      locked = isLocked(workspace, version.id);
    return (
      <RowWithTools
        key={key}
        inset={inset}
        onHere={() => onHere(version.id)}
        below={
          renaming === version.id && (
            <NameForm
              label="Name"
              action="Rename"
              proposal={version.name}
              onClose={onRenamed}
              onName={name => planner.rename(version.id, name).then(done => done && onRenamed())}
            />
          )
        }
        tools={
          <>
            <IconButton icon="edit" label="Rename" keys={['R']} side="left" onClick={() => onRename(version.id)} />
            <IconButton
              icon="versions"
              label="Duplicate as variation"
              keys={['I']}
              side="left"
              onClick={() => onDuplicate(version.id)}
            />
            {isVariation && (
              <IconButton
                icon="rack"
                label="Make it a rack of its own"
                side="left"
                onClick={() => void planner.detach(version.id)}
              />
            )}
            {canDelete(workspace, version.id) && (
              <IconButton icon="remove" label="Delete" keys={['⌫']} side="left" onClick={() => onDelete(version.id)} />
            )}
          </>
        }
      >
        <ListRow
          onPoint={pointed => {
            if (pointed) onHere(version.id);
          }}
          title={version.name}
          detail={[
            version.id === open?.id && 'Open now',
            size && counted(size.modules, 'module'),
            locked && 'Modules locked',
          ]
            .filter(Boolean)
            .join(' · ')}
          kind="rack"
          fact={(locked || isVariation) && <Icon name={locked ? 'lock' : 'versions'} size={16} />}
          on={version.id === open?.id}
          onClick={() => onOpen(version.id)}
        />
      </RowWithTools>
    );
  };

  return (
    <Sheet
      size="beside"
      title="Desks and racks"
      detail={shown ? looking(shown) : atRest}
      mayRead={[atRest, ...versions(workspace).map(({ name }) => looking(name))]}
      onClose={onClose}
    >
      <div data-testid="planning-racks">
        {planner.changedOutside && (
          <p className="planning-warning" role="status">
            <span>Another program changed the locked rack: {planner.changedOutside}.</span>
            <Button onClick={onCompareOutside}>Look at it</Button>
            <Button onClick={() => void planner.acceptChange()}>That is fine</Button>
          </p>
        )}
        {ready && (
          <>
            <Rows label="Desks and racks">
              {[
                ...desks.flatMap(({ id, name, own, unnamed, detail, openNow, racks }) => [
                  <RowWithTools
                    key={id}
                    onHere={() => onHere(id)}
                    below={
                      renaming === id && (
                        <NameForm
                          label="Name"
                          action="Rename"
                          proposal={own}
                          fallback={unnamed}
                          onClose={onRenamed}
                          onName={wanted => onRenameDesk(id, wanted).then(onRenamed)}
                        />
                      )
                    }
                    tools={
                      <>
                        <IconButton icon="edit" label="Rename" keys={['R']} side="left" onClick={() => onRename(id)} />
                        <IconButton
                          icon="remove"
                          label="Delete"
                          keys={['⌫']}
                          side="left"
                          onClick={() => onDeleteDesk(id)}
                        />
                      </>
                    }
                  >
                    <ListRow
                      onPoint={pointed => {
                        if (pointed) onHere(id);
                      }}
                      title={name}
                      detail={detail}
                      kind="desk"
                      on={openNow}
                      onClick={() => onOpenDesk(id)}
                    />
                  </RowWithTools>,
                  ...racks.map(version => row(version, true, `${id}/`)),
                ]),
                desks.length > 0 && others.length > 0 && (
                  <h3 key="others" className="k-heading planning-others">
                    Other racks
                  </h3>
                ),
                ...others.map(({ version, inset }) => row(version, inset)),
              ]}
            </Rows>
            <div className="planning-actions">
              <Button look="main" icon="plus" onClick={onNew}>
                New rack…
              </Button>
            </div>
            {deleted.length > 0 && (
              <details
                className="planning-deleted"
                open={showDeleted}
                onToggle={event => onShowDeleted(event.currentTarget.open)}
              >
                <summary>{deleted.length} deleted, can be brought back</summary>
                {deleted.map(({ rack, variations }) => (
                  <ListRow
                    key={rack.id}
                    kind="rack"
                    title={rack.name}
                    detail={[
                      `Deleted ${when(rack.deletedAt!)}`,
                      variations.length > 0 && `with ${counted(variations.length, 'variation')}`,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                    fact="Bring back"
                    onClick={() => void planner.restore([rack, ...variations].map(({ id }) => id))}
                  />
                ))}
              </details>
            )}
          </>
        )}
      </div>
    </Sheet>
  );
}
