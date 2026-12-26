import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Button, ListRow, SelectField, Sheet as Panel, TextField } from '../../design';
import type { Case, Choice, Sheet } from '../../generated/contracts';
import { counted } from '../../model/counted';
import { CASES } from '../../model/libraryCases';
import { caseFor, kinds, onDesk, proposedSize, rowChoices, type Kind } from '../model/rackSheet';
import { Rows } from '../ui/parts';

export const WHERE_FROM = 'In ModularGrid, open the rack’s data sheet and export it as CSV.';

export type Picked = { name: string; inCase: Case; choices: Record<string, Choice> };

type Props = {
  /** The case of the open rack. */ open: Case;
  /** Null until a file is chosen. */ sheet: Sheet | null;
  proposal: string;
  /** Why the file cannot be read. */ problem: string;
  onFile(file: File): void;
  onStart(picked: Picked): Promise<unknown>;
  onClose(): void;
};

export function ImportRackSheet(props: Props) {
  const { sheet, problem, onFile, onClose } = props;
  return (
    <Panel size="beside" title="Rack from ModularGrid" onClose={onClose}>
      <div className="planning-new" data-testid="planning-import">
        <label className="k-field">
          <span>{sheet ? 'Another file' : 'CSV file'}</span>
          <input
            type="file"
            accept=".csv,text/csv"
            onChange={event => {
              const file = event.currentTarget.files?.[0];
              if (file) onFile(file);
              event.currentTarget.value = '';
            }}
          />
        </label>
        {problem && (
          <p className="planning-warning" role="alert">
            {problem}
          </p>
        )}
        {sheet ? (
          <Review key={props.proposal} {...props} sheet={sheet} />
        ) : (
          <p className="k-small">{WHERE_FROM} You can also drop the file anywhere on the page.</p>
        )}
      </div>
    </Panel>
  );
}

const widths = (min: number, max: number, usual: readonly number[], also: number) =>
  [...new Set([...usual, also, max])].filter(hp => hp >= min && hp <= max).sort((a, b) => a - b);

function Review({ open, sheet, proposal, onStart }: Props & { sheet: Sheet }) {
  const [name, setName] = useState(proposal),
    [chosen, setChosen] = useState(0),
    [sizes, setSizes] = useState(() => CASES.map(entry => proposedSize(entry, sheet))),
    [choices, setChoices] = useState<Record<string, Choice>>({}),
    [busy, setBusy] = useState(false),
    form = useRef<HTMLFormElement>(null);
  useEffect(() => {
    const input = form.current?.querySelector('input');
    input?.focus({ preventScroll: true });
    input?.select();
  }, []);
  const entry = CASES[chosen]!,
    size = sizes[chosen]!,
    inCase = useMemo(() => caseFor(open, entry, size), [open, entry, size]);
  const resize = (part: Partial<typeof size>) =>
    setSizes(all => all.map((value, index) => (index === chosen ? { ...value, ...part } : value)));
  const groups = useMemo(() => {
    const all = kinds(sheet.items);
    return {
      found: all.filter(({ item }) => item.status === 'found'),
      plain: all.filter(({ item }) => item.status === 'unsure' || item.status === 'missing'),
      left: all.filter(({ item }) => item.status === 'left-out'),
    };
  }, [sheet]);
  const total = (list: readonly Kind[]) => list.reduce((sum, { count }) => sum + count, 0);
  const desk = onDesk(sheet, inCase);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (busy || !name.trim()) return;
    setBusy(true);
    void onStart({ name: name.trim(), inCase, choices }).finally(() => setBusy(false));
  };
  const { hp } = entry.sizing.range;
  return (
    <form ref={form} className="planning-new" onSubmit={submit}>
      <TextField label="Name" type="text" value={name} maxLength={200} autoComplete="off" onChange={setName} />
      <Rows label="Case">
        {CASES.map((value, index) => (
          <ListRow
            key={value.name}
            title={value.name}
            detail={`${sizes[index]!.hp} HP, ${counted(sizes[index]!.rows, 'row')}`}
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
          {rowChoices(entry).map(value => (
            <option key={value} value={value}>
              {value}
            </option>
          ))}
        </SelectField>
      </div>
      {desk > 0 && (
        <p className="planning-warning" role="status">
          {counted(desk, 'module')} {desk === 1 ? 'does' : 'do'} not fit this case as in the file and will lie on the
          desk.
        </p>
      )}
      {!sheet.items.length && <p>The rack in this file is empty.</p>}
      {groups.found.length > 0 && (
        <Group title={`Found (${total(groups.found)})`}>
          {groups.found.map(kind => (
            <Entry key={kind.item.kind} kind={kind} />
          ))}
        </Group>
      )}
      {groups.plain.length > 0 && (
        <Group
          title={`Not in the library yet (${total(groups.plain)})`}
          hint="They stand as plain panels and get their real look once the library has them."
        >
          {groups.plain.map(kind => (
            <Entry key={kind.item.kind} kind={kind}>
              {kind.item.suggestions.length > 0 && (
                <SelectField
                  label="Is it one of these?"
                  value={choices[kind.item.kind]?.definitionId ?? ''}
                  onChange={definitionId => {
                    const match = kind.item.suggestions.find(item => item.definitionId === definitionId);
                    setChoices(all => ({ ...all, [kind.item.kind]: { definitionId, variant: match?.variant } }));
                  }}
                >
                  <option value="">No, a plain panel</option>
                  {kind.item.suggestions.map(match => (
                    <option key={match.definitionId} value={match.definitionId}>
                      {match.maker} {match.model} ({match.hp} HP)
                    </option>
                  ))}
                </SelectField>
              )}
            </Entry>
          ))}
        </Group>
      )}
      {groups.left.length > 0 && (
        <Group title={`Left out (${total(groups.left)})`} hint="These are 1U modules. The cases here hold 3U only.">
          {groups.left.map(kind => (
            <Entry key={kind.item.kind} kind={kind} />
          ))}
        </Group>
      )}
      <div className="planning-start">
        <Button look="main" submit disabled={busy || !name.trim()}>
          Start
        </Button>
      </div>
    </form>
  );
}

function Group({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) {
  return (
    <section className="planning-group" aria-label={title}>
      <h3 className="k-heading">{title}</h3>
      {hint && <p className="k-small">{hint}</p>}
      <ul>{children}</ul>
    </section>
  );
}

function Entry({ kind: { item, count }, children }: { kind: Kind; children?: React.ReactNode }) {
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
