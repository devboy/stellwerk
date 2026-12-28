import { NOTHING_PATCHED } from '../model/patched';
import { useRef, useState } from 'react';
import type { Connection } from '../generated/contracts';
import { Button, Empty, IconButton, ListRow, Sheet, Swatch, TextField } from '../design';
import { allCablesWords, countCables } from '../model/cableCount';
import { counted } from '../model/counted';
import { createNames, freeName } from '../model/names';
import { oneCable } from '../model/selection';
import { addTag, findTag, namesOnCable, newTagColor, newTagId } from '../model/tags';
import type { Feature, Workbench } from './api';
import { TagList, type DeskLine } from './TagList';
import { connectionWords } from '../model/commands';
import { cableJoint } from '../model/leads';

/** The whole patch: its tags, and the cables they leave. Pointing at a line lights up its cables in the rack; choosing a cable goes there. */
export function PatchSheet({
  workbench,
  keep,
  between,
}: {
  workbench: Workbench;
  /** Where the patch is kept. */ keep?: Feature['forPatch'];
  /** The cables between things on the desk. */
  between: readonly (DeskLine & { detail: string; choose(): void })[];
}) {
  const { tags: tagging, showCables, select, camera, openSheet, tagFilter } = workbench,
    project = workbench.rack?.project ?? NOTHING_PATCHED,
    { connections } = project.patch,
    { paths: tags } = tagging.project.patch,
    names = createNames(project);
  const [filter, setFilter] = useState(''),
    [editing, setEditing] = useState<string | null>(null),
    list = useRef<HTMLDivElement>(null);
  const tagsOn = (cableId: string) => namesOnCable(tagging.project, cableId).join(', ');
  const words = filter.toLocaleLowerCase().split(/\s+/).filter(Boolean);
  const wanted = (cable: Connection) => {
    const text =
      `${cable.annotation ?? ''} ${names.inFull(cable.from)} ${names.inFull(cable.to)} ${tagsOn(cable.id)}`.toLocaleLowerCase();
    return words.every(word => text.includes(word));
  };
  const listed = connections.filter(cable => (!tagFilter.cables || tagFilter.cables.has(cable.id)) && wanted(cable));
  const across = between.filter(
    ({ id, title, detail }) =>
      (!tagFilter.cables || tagFilter.cables.has(id)) &&
      words.every(word => `${title} ${detail} ${tagsOn(id)}`.toLocaleLowerCase().includes(word)),
  );
  const row = (cable: Connection) => (
    <ListRow
      key={cable.id}
      title={`${names.module(cable.from.instanceId)} ${cableJoint(project, cable)} ${names.module(cable.to.instanceId)}`}
      detail={[
        tagsOn(cable.id),
        `${names.jack(cable.from)} ${cableJoint(project, cable)} ${names.jack(cable.to)}`,
        connectionWords(project, cable),
        cable.annotation,
      ]
        .filter(Boolean)
        .join(' · ')}
      picture={<Swatch color={cable.color ?? ''} name="" />}
      onPoint={pointed => showCables(pointed ? new Set([cable.id]) : null)}
      onClick={() => {
        openSheet(null);
        select(oneCable(cable.id));
        camera({ to: 'modules', instanceIds: [cable.from.instanceId, cable.to.instanceId] });
      }}
    />
  );
  const step = (by: number) => {
    const all = [...list.current!.querySelectorAll<HTMLElement>('input[type=text], .tag-list__tag:enabled, .k-row')],
      at = all.indexOf(document.activeElement as HTMLElement);
    all[Math.max(0, Math.min(all.length - 1, at + by))]?.focus();
  };
  const create = () => {
    const id = newTagId();
    void tagging
      .change(current =>
        addTag(current, {
          id,
          label: freeName('New tag', name => !!findTag(current, name)),
          annotation: '',
          color: newTagColor(current),
          connectionIds: [],
        }),
      )
      .then(done => {
        if (done) setEditing(id);
      });
  };
  return (
    <Sheet
      title="Patch"
      // Without a rack all cables are the desk's, so there is nothing to tell them apart from.
      detail={`${workbench.rack ? allCablesWords(countCables(project, between)) : counted(between.length, 'cable')}, ${tags.length} tags`}
      onClose={() => openSheet(null)}
      actions={
        <>
          {keep && (
            <Button icon={keep.icon} onClick={keep.run}>
              {keep.label}
            </Button>
          )}
          <IconButton icon="plus" label="New tag" side="left" onClick={create} />
        </>
      }
    >
      <div
        ref={list}
        className="patch-sheet"
        data-testid="patch-sheet"
        onKeyDown={event => {
          if (event.key === 'Escape' && !event.defaultPrevented) openSheet(null);
          else if (
            (event.key === 'ArrowDown' || event.key === 'ArrowUp') &&
            !(event.target instanceof HTMLTextAreaElement)
          )
            step(event.key === 'ArrowDown' ? 1 : -1);
          else return;
          event.preventDefault();
          event.stopPropagation();
        }}
      >
        <TextField
          label="Show only"
          placeholder={workbench.rack ? 'Module, jack, tag or note' : 'Jack, tag or note'}
          type="text"
          autoFocus
          value={filter}
          onChange={setFilter}
        />
        {!connections.length && !between.length && (
          <Empty title="Nothing patched yet" text="Take a cable from the holder, or press C." />
        )}
        {tags.length > 0 && (
          <section aria-label="Tags">
            <header>
              <h3 className="k-heading">Tags</h3>
            </header>
            <TagList workbench={workbench} between={between} editing={editing} onEdit={setEditing} />
          </section>
        )}
        {listed.length > 0 && (
          <section aria-label="Cables">
            <header>
              <h3 className="k-heading">Cables</h3>
              <small>{listed.length}</small>
            </header>
            {listed.map(row)}
          </section>
        )}
        {across.length > 0 && (
          <section aria-label="On the desk">
            <header>
              <h3 className="k-heading">On the desk</h3>
              <small>{across.length}</small>
            </header>
            {across.map(cable => (
              <ListRow
                key={cable.id}
                title={cable.title}
                detail={[tagsOn(cable.id), cable.detail].filter(Boolean).join(' · ')}
                picture={<Swatch color={cable.color} name="" />}
                onClick={cable.choose}
              />
            ))}
          </section>
        )}
      </div>
    </Sheet>
  );
}
