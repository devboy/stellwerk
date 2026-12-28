import { useEffect, useId, useMemo, useState, type FormEvent } from 'react';
import { rowsShown, SizeField, Stepper } from '../../casing/SizeControls';
import { Button, RadioChoice, ListRow, Sheet, TextField } from '../../design';
import type { Case } from '../../generated/contracts';
import { caseName, entryOf, newCase, sizeOf } from '../../model/caseChange';
import type { CaseSize } from '../../model/caseSizes';
import { CASES } from '../../model/libraryCases';
import { useCasePictures } from './useCasePictures';
import { DeviceFaces } from '../../views/ui/DeviceFaces';

/** A case that is none of the library's is offered as it is, under the name of the rack it is in. */
const LIKE = 'like';
/** No case at all: a desk that starts with nothing on it, to put devices on. */
const BARE = 'bare';

/** The kind of case, its size and a name: all a new rack needs. A new desk may also do without a rack. */
export function NewRackSheet({
  open,
  rack,
  propose,
  forDesk,
  onLook,
  onStart,
  onImport,
  onClose,
}: {
  /** The case of the rack in view, or null without one. */ open: Case | null;
  /** The name of that rack. */ rack: string | null;
  /** The name a rack gets that wants this one. */ propose(wanted: string): string;
  /** Whether the new rack comes to stand on a desk. */ forDesk: boolean;
  /** The choice changed: the case to come looks different, or there is to be none. */ onLook(
    inCase: Case | null,
  ): void;
  /** Resolves once the rack or the desk is there, or could not be started. Without a case it is a desk. */ onStart(
    name: string,
    inCase: Case | null,
  ): Promise<unknown>;
  /** Brings a whole rack from ModularGrid instead. */ onImport(): void;
  onClose(): void;
}) {
  // What is open is taken once: while the choice is shown, the workbench holds that instead.
  const [own] = useState<Case | null>(() => (!open || entryOf(open) ? null : { ...open, placements: [] })),
    [likeName] = useState(`Like ${rack}`),
    [chosen, setChosen] = useState(() => (open ? (entryOf(open)?.name ?? LIKE) : CASES[0]!.name)),
    [sizes, setSizes] = useState<Record<string, Pick<CaseSize, 'hp' | 'rows'>>>(() =>
      Object.fromEntries(CASES.map(entry => [entry.name, entry.usual])),
    ),
    [typed, setTyped] = useState<string | null>(null),
    [busy, setBusy] = useState(false),
    id = useId();
  const offers = useMemo(
    () => [
      ...(own ? [{ value: LIKE, label: likeName, detail: 'The same case as that rack has, empty.', inCase: own }] : []),
      ...CASES.map(entry => ({
        value: entry.name,
        label: entry.name,
        detail: entry.purpose,
        inCase: newCase(entry, sizes[entry.name]),
      })),
    ],
    [own, sizes],
  );
  const pictures = useCasePictures(offers.map(offer => offer.inCase)),
    inCase = offers.find(offer => offer.value === chosen)?.inCase ?? null,
    entry = CASES.find(candidate => candidate.name === chosen),
    size = inCase && sizeOf(inCase),
    // A desk has no name of its own to give.
    name = inCase ? (typed ?? propose(caseName(inCase))) : '',
    ready = !inCase || !!name.trim();
  // A rack that comes to a desk is a rack, so only a new desk has two kinds of card to tell apart.
  const cards = [
    ...offers.map((offer, index) => ({
      ...offer,
      picture: pictures && pictures[index],
      kind: forDesk ? undefined : ('rack' as const),
    })),
    ...(forDesk
      ? []
      : [
          {
            value: BARE,
            label: 'Without a rack',
            detail: 'Only devices',
            picture: <DeviceFaces />,
            kind: 'device' as const,
          },
        ]),
  ];
  const resize = (part: Partial<Pick<CaseSize, 'hp' | 'rows'>>) =>
    setSizes(all => ({ ...all, [chosen]: { ...all[chosen]!, ...part } }));
  useEffect(() => onLook(inCase), [inCase]);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (busy || !ready) return;
    setBusy(true);
    void onStart(name.trim(), inCase).finally(() => setBusy(false));
  };
  return (
    <Sheet
      size="beside"
      // A rack that joins no desk starts one of its own.
      title={forDesk ? 'New rack' : 'New desk'}
      detail={forDesk ? undefined : 'The desk you see stays under Desks and racks.'}
      // The name is filled in, so it stays with the button: one may just press it.
      foot={
        <div className="planning-new-foot" data-bare={!inCase || undefined}>
          {inCase && (
            <TextField
              label="Name"
              type="text"
              value={name}
              maxLength={200}
              autoComplete="off"
              form={id}
              onChange={setTyped}
            />
          )}
          <Button look="main" submit form={id} disabled={busy || !ready}>
            {forDesk ? 'Put it on the desk' : 'Start the new desk'}
          </Button>
        </div>
      }
      onClose={onClose}
    >
      <form id={id} className="planning-new" data-testid="planning-new" onSubmit={submit}>
        <div className="planning-other-way">
          <ListRow
            title="From ModularGrid…"
            detail="A whole rack, from the CSV of its data sheet."
            kind="rack"
            onClick={onImport}
          />
        </div>
        <section>
          <h3 className="k-heading">Which case?</h3>
          <RadioChoice<string> look="cards" label="Which case?" value={chosen} options={cards} onChange={setChosen} />
        </section>
        {entry && size && (
          <section>
            <h3 className="k-heading">How big?</h3>
            <div className="planning-how-big">
              <SizeField
                key={entry.name}
                name="Width"
                unit="HP"
                value={size.hp}
                common={entry.sizing.range.commonHp}
                onValue={hp =>
                  resize({ hp: Math.min(entry.sizing.range.hp.max, Math.max(entry.sizing.range.hp.min, hp)) })
                }
              />
              <Stepper
                name="Rows"
                what="row"
                value={size.rows}
                range={entry.sizing.range.rows}
                step={1}
                shown={rowsShown(size)}
                onValue={rows => resize({ rows })}
              />
            </div>
          </section>
        )}
      </form>
    </Sheet>
  );
}
