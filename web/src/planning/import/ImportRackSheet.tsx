import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { Button, ListRow, SelectField, Sheet as Panel, TextField } from '../../design';
import type { Case, Choice, Item, Project, Sheet } from '../../generated/contracts';
import { counted } from '../../model/counted';
import { CASES } from '../../model/libraryCases';
import { caseFor, kinds, otherLook, proposedSize, unplaced, willLieOnDesk, type Kind } from '../model/rackSheet';
import { Rows } from '../ui/parts';
import { CopyMissing } from '../../missing/CopyMissing';

export const WHERE_FROM = 'In ModularGrid, open the rack’s data sheet and export it as CSV.';

export type Choices = Record<string, Choice>;
export type Picked = { name: string; inCase: Case; choices: Choices };

type Props = {
  /** Null until a file is chosen. */ sheet: Sheet | null;
  fileName: string | null;
  proposal: string;
  /** The rack as it would be started now; null until it is built. */ preview: Project | null;
  /** Why the file cannot be read. */ problem: string;
  onFile(file: File): void;
  /** The case or a choice changed: the rack to come looks different. */ onLook(inCase: Case, choices: Choices): void;
  /** What the new rack is to be called, as it is typed. */ onName(name: string): void;
  onStart(picked: Picked): Promise<unknown>;
  onClose(): void;
};

export function ImportRackSheet(props: Props) {
  const { sheet, fileName, problem, onFile, onClose } = props;
  const input = useRef<HTMLInputElement>(null),
    [ready, setReady] = useState<ReactNode>(null);
  const choose = (
    <Button look={fileName ? undefined : 'main'} onClick={() => input.current!.click()}>
      {fileName ? 'Another file' : 'Choose a CSV file'}
    </Button>
  );
  return (
    <Panel size="beside" title="Rack from ModularGrid" foot={sheet && ready} onClose={onClose}>
      <div className="planning-new" data-testid="planning-import">
        <input
          ref={input}
          type="file"
          hidden
          accept=".csv,text/csv"
          onChange={event => {
            const file = event.currentTarget.files?.[0];
            if (file) onFile(file);
            event.currentTarget.value = '';
          }}
        />
        <div className="planning-file">
          {fileName && <span className="k-small">{fileName}</span>}
          {sheet && <span className="k-small">A new rack beside yours</span>}
          {choose}
          {!fileName && <span className="k-small">or drop it anywhere</span>}
        </div>
        {problem && (
          <p className="planning-warning" role="alert">
            {problem}
          </p>
        )}
        {sheet ? (
          <Review key={fileName} {...props} sheet={sheet} onFoot={setReady} />
        ) : (
          <p className="k-small">{WHERE_FROM}</p>
        )}
      </div>
    </Panel>
  );
}

const widths = (min: number, max: number, usual: readonly number[], also: number) =>
  [...new Set([...usual, also, max])].filter(hp => hp >= min && hp <= max).sort((a, b) => a - b);

/** The case a rack like the file's is most likely in, else the first. */
function suited({ formats, widestHp }: Sheet): number {
  const rows = formats.filter(row => !row.format).length;
  return Math.max(
    0,
    CASES.findIndex(entry => entry.suits?.(rows, widestHp)),
  );
}

/** Lists longer than this start folded. */
const UNFOLDED = 8;

function Review({
  sheet,
  proposal,
  preview,
  onLook,
  onName,
  onStart,
  onFoot,
}: Props & { sheet: Sheet; onFoot(foot: ReactNode): void }) {
  const [name, setName] = useState(proposal),
    [chosen, setChosen] = useState(() => suited(sheet)),
    [sizes, setSizes] = useState(() => CASES.map(entry => proposedSize(entry, sheet))),
    [choices, setChoices] = useState<Choices>({}),
    [busy, setBusy] = useState(false),
    form = useRef<HTMLFormElement>(null);
  useEffect(() => {
    const input = form.current?.querySelector('input');
    input?.focus({ preventScroll: true });
    input?.select();
  }, []);
  const entry = CASES[chosen]!,
    size = sizes[chosen]!,
    inCase = useMemo(() => caseFor(entry, size, sheet.formats), [entry, size, sheet]),
    shallow = sheet.formats.some(row => row.format);
  useEffect(() => onLook(inCase, choices), [inCase, choices]);
  useEffect(() => onName(name), [name]);
  const resize = (part: Partial<typeof size>) =>
    setSizes(all => all.map((value, index) => (index === chosen ? { ...value, ...part } : value)));
  const groups = useMemo(() => {
    const all = kinds(sheet.items),
      of = (status: Item['status']) => all.filter(({ item }) => item.status === status),
      found = of('found');
    return {
      unsure: of('unsure'),
      missing: of('missing'),
      left: of('left-out'),
      otherLook: found.filter(({ item }) => item.module!.askedLook),
      found: found.filter(({ item }) => !item.module!.askedLook),
    };
  }, [sheet]);
  const total = (list: readonly Kind[]) => list.reduce((sum, { count }) => sum + count, 0);
  const desk = useMemo(() => (preview ? unplaced(sheet.items, preview) : []), [sheet, preview]),
    wider = size.hp < entry.sizing.range.hp.max && desk.some(({ pastEnd }) => pastEnd),
    brought = sheet.items.filter(({ status }) => status !== 'left-out').length;
  const start = () => {
    if (busy || !name.trim()) return;
    setBusy(true);
    void onStart({ name: name.trim(), inCase, choices }).finally(() => setBusy(false));
  };
  const submit = (event: FormEvent) => {
    event.preventDefault();
    start();
  };
  const latest = useRef(start);
  latest.current = start;
  useEffect(() => {
    onFoot(
      <>
        <Button look="main" disabled={busy || !name.trim()} onClick={() => latest.current()}>
          Start
        </Button>
        <span className="k-small">
          {counted(brought, 'module')}
          {desk.length > 0 && `, ${desk.length} on the desk`}
        </span>
      </>,
    );
    return () => onFoot(null);
  }, [busy, !name.trim(), brought, desk.length]);
  const { hp } = entry.sizing.range;
  return (
    <form ref={form} className="planning-new" onSubmit={submit}>
      <TextField label="Name" type="text" value={name} maxLength={200} autoComplete="off" onChange={setName} />
      <Rows label="Case">
        {CASES.map((value, index) => (
          <ListRow
            key={value.name}
            title={value.name}
            detail={`${sizes[index]!.hp} HP, ${counted(sizes[index]!.rows, 'row')}${shallow ? ' and 1U' : ''}`}
            icon="rack"
            on={index === chosen}
            onClick={() => setChosen(index)}
          />
        ))}
      </Rows>
      <div className="planning-size">
        <SelectField label="Width" value={String(size.hp)} onChange={value => resize({ hp: Number(value) })}>
          {widths(hp.min, hp.max, entry.sizing.range.commonHp, size.hp).map(value => (
            <option key={value} value={value}>
              {value} HP
            </option>
          ))}
        </SelectField>
        <SelectField label="Rows" value={String(size.rows)} onChange={value => resize({ rows: Number(value) })}>
          {entry.sizing.totals.map(value => (
            <option key={value} value={value}>
              {value}
            </option>
          ))}
        </SelectField>
      </div>
      {desk.length > 0 && (
        <p className="planning-warning" role="status">
          {willLieOnDesk(desk)}
          {wider && ' A wider case has more room.'}
        </p>
      )}
      {!sheet.items.length && <p>The rack in this file is empty.</p>}
      {groups.unsure.length > 0 && (
        <Group
          title={`Is it this one? (${total(groups.unsure)})`}
          hint="Until you pick one, they stand as plain panels."
        >
          {groups.unsure.map(kind => (
            <Entry key={kind.item.kind} kind={kind}>
              <SelectField
                label="It is"
                value={choices[kind.item.kind]?.definitionId ?? ''}
                onChange={definitionId => {
                  const match = kind.item.suggestions.find(item => item.definitionId === definitionId);
                  setChoices(all => ({ ...all, [kind.item.kind]: { definitionId, variant: match?.variant } }));
                }}
              >
                <option value="">None of these: a plain panel</option>
                {kind.item.suggestions.map(match => (
                  <option key={match.definitionId} value={match.definitionId}>
                    {match.maker} {match.model} ({match.hp} HP)
                  </option>
                ))}
              </SelectField>
              <ChosenLook kind={kind} choice={choices[kind.item.kind]} />
            </Entry>
          ))}
        </Group>
      )}
      {groups.otherLook.length > 0 && (
        <Group title={`Found, but in another colour (${total(groups.otherLook)})`}>
          {groups.otherLook.map(kind => (
            <Entry key={kind.item.kind} kind={kind}>
              <small>{otherLook(kind.item.module!)}</small>
            </Entry>
          ))}
        </Group>
      )}
      {groups.missing.length > 0 && (
        <Group
          title={`Not in the library yet (${total(groups.missing)})`}
          hint="They stand as plain panels and get their real look once the library has them."
        >
          {groups.missing.map(kind => (
            <Entry key={kind.item.kind} kind={kind} />
          ))}
          <li>
            <CopyMissing modules={groups.missing.map(missingKind)} />
          </li>
        </Group>
      )}
      {groups.left.length > 0 && (
        <Group
          title={`Left out (${total(groups.left)})`}
          hint="1U modules the library doesn’t know, in rows of which it knows none."
        >
          {groups.left.map(kind => (
            <Entry key={kind.item.kind} kind={kind} />
          ))}
        </Group>
      )}
      {groups.found.length > 0 && (
        <Group title={`Found (${total(groups.found)})`} folded={total(groups.found) > UNFOLDED}>
          {groups.found.map(kind => (
            <Entry key={kind.item.kind} kind={kind} />
          ))}
        </Group>
      )}
    </form>
  );
}

const missingKind = ({ item, count }: Kind) => ({
  maker: item.module?.maker ?? item.maker,
  name: item.module?.model ?? item.name,
  hp: item.hp,
  count,
});

function Group({
  title,
  hint,
  folded,
  children,
}: {
  title: string;
  hint?: string;
  /** Closed until it is asked for. */ folded?: boolean;
  children: ReactNode;
}) {
  const list = (
    <>
      {hint && <p className="k-small">{hint}</p>}
      <ul>{children}</ul>
    </>
  );
  return (
    <section className="planning-group" aria-label={title}>
      {folded ? (
        <details>
          <summary className="k-heading">{title}</summary>
          {list}
        </details>
      ) : (
        <>
          <h3 className="k-heading">{title}</h3>
          {list}
        </>
      )}
    </section>
  );
}

/** Says so if the module that was picked does not come in the colour the file names. */
function ChosenLook({ kind, choice }: { kind: Kind; choice: Choice | undefined }) {
  const match = kind.item.suggestions.find(({ definitionId }) => definitionId === choice?.definitionId);
  return match?.askedLook ? <small>{otherLook(match)}</small> : null;
}

function Entry({ kind: { item, count }, children }: { kind: Kind; children?: ReactNode }) {
  const { module } = item;
  return (
    <li>
      <span>
        <strong>{module?.model ?? item.name}</strong>
        {count > 1 && ` × ${count}`}
      </span>
      <small>
        {module?.maker ?? (item.maker || 'No maker named')} · {item.hp} HP
      </small>
      {children}
    </li>
  );
}
