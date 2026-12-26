import { useEffect, useRef, useState, type FormEvent } from 'react';
import type { Case } from '../../generated/contracts';
import { Button, ListRow, Sheet, TextField } from '../../design';
import { asBuilt, entryOf, heightWords, otherCase, sizeOf } from '../../model/caseChange';
import { rowsWords } from '../../model/caseSizes';
import { counted } from '../../model/counted';
import { CASES } from '../../model/libraryCases';
import { WHERE_FROM } from '../import/ImportRackSheet';
import { Rows } from './parts';

const inWords = (value: Case) => {
  const size = sizeOf(value);
  if (!size) return counted(value.rows.length, 'row');
  return `${size.hp} HP, ${value.rows.some(row => row.format) ? heightWords(value) : rowsWords(size)}`;
};

/** The cases of the library and, if the open rack has one of its own, that one; each empty and sized like the open one. */
function choicesFor(open: Case): { chosen: number; cases: Case[] } {
  const entry = entryOf(open),
    // Only the open rack's own kind keeps what its maker doesn't build.
    cases = CASES.map(item => {
      const other = otherCase(open, item);
      return item === entry || item.builds1U ? other : asBuilt(other);
    });
  if (!entry) cases.unshift(open);
  return {
    chosen: entry ? CASES.indexOf(entry) : 0,
    cases: cases.map(value => ({ ...value, placements: [] })),
  };
}

/** A name and a case is all a new rack needs. */
export function NewRackSheet({
  open,
  proposal,
  onStart,
  onImport,
  onClose,
}: {
  /** The case of the open rack. */ open: Case;
  proposal: string;
  /** Resolves once the rack is there, or could not be started. */ onStart(
    name: string,
    inCase: Case,
  ): Promise<unknown>;
  /** Brings a whole rack from ModularGrid instead. */ onImport(): void;
  onClose(): void;
}) {
  const [{ cases, chosen: first }] = useState(() => choicesFor(open)),
    [chosen, setChosen] = useState(first),
    [name, setName] = useState(proposal),
    [busy, setBusy] = useState(false),
    form = useRef<HTMLFormElement>(null);
  useEffect(() => {
    const input = form.current?.querySelector('input');
    input?.focus({ preventScroll: true });
    input?.select();
  }, []);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (busy || !name.trim()) return;
    setBusy(true);
    void onStart(name.trim(), cases[chosen]!).finally(() => setBusy(false));
  };
  return (
    <Sheet size="beside" title="New rack" onClose={onClose}>
      <form ref={form} className="planning-new" data-testid="planning-new" onSubmit={submit}>
        <TextField label="Name" type="text" value={name} maxLength={200} autoComplete="off" onChange={setName} />
        <Rows label="Case">
          {cases.map((value, index) => (
            <ListRow
              key={index}
              title={value.name}
              detail={inWords(value)}
              icon="rack"
              on={index === chosen}
              onClick={() => setChosen(index)}
            />
          ))}
        </Rows>
        <Button look="main" submit disabled={busy || !name.trim()}>
          Start
        </Button>
        <section>
          <Button onClick={onImport}>Import a rack from ModularGrid…</Button>
          <p className="k-small">{WHERE_FROM}</p>
        </section>
      </form>
    </Sheet>
  );
}
