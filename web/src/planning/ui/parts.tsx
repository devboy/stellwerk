import { useEffect, useLayoutEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { Button, TextField } from '../../design';
import { isTyping } from '../../workbench/keys';

const STOPS = 'input[type=text], textarea, .k-row';

/**
 * Rows the arrow keys walk through. The one that is on, or else the first, has the keyboard from the start, unless
 * something asks to be typed into. Of several that are on it is the last, which lies within the others: the keys, the
 * one to delete among them, are then about the open rack and not about the desk it stands on.
 */
export function Rows({ label, children }: { label: string; children: ReactNode }) {
  const root = useRef<HTMLDivElement>(null);
  const on = () => [...(root.current?.querySelectorAll<HTMLElement>('.k-row[aria-pressed=true]') ?? [])].at(-1);
  useEffect(() => {
    if (!isTyping(document.activeElement))
      (on() ?? root.current?.querySelector<HTMLElement>('.k-row'))?.focus({ preventScroll: true });
  }, []);
  // A change of the list may move the row that has the keyboard, or take it away. Which one had it is looked at before
  // the change is made: one that moved keeps it, and for one that went the keys go back to the row that is on, or else
  // to the one that stands where it stood.
  const stops = () => [...(root.current?.querySelectorAll<HTMLElement>(STOPS) ?? [])];
  const held = root.current?.contains(document.activeElement) ? (document.activeElement as HTMLElement) : null,
    at = held ? stops().indexOf(held.closest('.planning-row')?.querySelector<HTMLElement>(STOPS) ?? held) : -1;
  useLayoutEffect(() => {
    if (!held || document.activeElement !== document.body) return;
    const left = stops();
    (held.isConnected ? held : (on() ?? left[Math.min(at, left.length - 1)]))?.focus({ preventScroll: true });
  });
  return (
    <div
      ref={root}
      className="planning-rows"
      role="group"
      aria-label={label}
      onKeyDown={event => {
        const by = event.key === 'ArrowDown' ? 1 : event.key === 'ArrowUp' ? -1 : 0;
        if (!by || event.target instanceof HTMLTextAreaElement) return;
        const stops = [...root.current!.querySelectorAll<HTMLElement>(STOPS)],
          here =
            (event.target as HTMLElement).closest('.planning-row')?.querySelector<HTMLElement>(STOPS) ??
            (event.target as HTMLElement);
        stops[Math.max(0, Math.min(stops.length - 1, stops.indexOf(here) + by))]?.focus();
        event.preventDefault();
        event.stopPropagation();
      }}
    >
      {children}
    </div>
  );
}

/** One row and what else can be done with it. `onHere` tells that the keyboard or a click has come to it. `inset` sets it under the one before. */
export function RowWithTools({
  children,
  tools,
  below,
  inset,
  onHere,
}: {
  children: ReactNode;
  tools?: ReactNode;
  below?: ReactNode;
  inset?: boolean;
  onHere?(): void;
}) {
  return (
    <div className="planning-row" data-inset={inset || undefined} onFocus={onHere}>
      <div className="planning-row__line">
        {children}
        {tools && <span className="planning-row__tools">{tools}</span>}
      </div>
      {below}
    </div>
  );
}

/** Asks for a name with a proposal that can be typed over at once. */
export function NameForm({
  label,
  proposal,
  fallback,
  action,
  onName,
  onClose,
}: {
  label: string;
  proposal: string;
  /** What it is called without a name; then the field may be left empty. */
  fallback?: string;
  action: string;
  /** Resolves once the name is used, or could not be. */ onName(name: string): Promise<unknown>;
  onClose(): void;
}) {
  const [name, setName] = useState(proposal),
    [busy, setBusy] = useState(false),
    form = useRef<HTMLFormElement>(null);
  useEffect(() => {
    const cameFrom = document.activeElement as HTMLElement | null;
    const input = form.current?.querySelector('input');
    input?.focus({ preventScroll: true });
    input?.select();
    return () => cameFrom?.focus({ preventScroll: true });
  }, []);
  const named = fallback !== undefined || !!name.trim();
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (busy || !named) return;
    setBusy(true);
    void onName(name.trim()).finally(() => setBusy(false));
  };
  return (
    <form
      ref={form}
      className="planning-name"
      onSubmit={submit}
      onKeyDown={event => {
        if (event.key === 'Escape') {
          event.preventDefault();
          event.stopPropagation();
          onClose();
        }
      }}
    >
      <TextField
        label={label}
        type="text"
        value={name}
        placeholder={fallback}
        maxLength={200}
        autoComplete="off"
        onChange={setName}
      />
      <Button look="main" onClick={() => form.current?.requestSubmit()} disabled={busy || !named}>
        {action}
      </Button>
    </form>
  );
}

const DATE = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
export const when = (time: string) => (time ? DATE.format(new Date(time)) : '');
