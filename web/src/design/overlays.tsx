import { useEffect, useId, useLayoutEffect, useRef, type ReactNode, type Ref, type RefObject } from 'react';
import { StillLine } from './StillLine';
import { Button, IconButton } from './controls';
import { Keys } from './keys';
import './overlays.css';

/** Hides the last buttons of a line that are wider than the place it stands in allows, so that it neither wraps nor reaches under what stands beside it. */
function useFitting(line: RefObject<HTMLElement | null>) {
  const fit = () => {
    // A size may still be told after the line has gone.
    const element = line.current;
    if (!element) return;
    const place = element.parentElement!,
      buttons = element.querySelectorAll<HTMLButtonElement>(':scope > button');
    for (const button of buttons) button.hidden = false;
    for (let last = buttons.length - 1; last >= 0 && element.offsetWidth > place.clientWidth; last--)
      buttons[last]!.hidden = true;
  };
  useLayoutEffect(fit);
  useEffect(() => {
    // The place grows and shrinks with what surrounds it, and letters get their width when the font has arrived.
    const observer = new ResizeObserver(fit);
    observer.observe(line.current!.parentElement!.parentElement!);
    void document.fonts.ready.then(() => {
      if (line.current) fit();
    });
    return () => observer.disconnect();
  }, []);
}

/** What can be done right now, at the bottom of the picture: a few keys, each with one or two words. They can be clicked too. */
export function HintLine({
  lead,
  onBack,
  hints,
}: {
  /** What is in the hand, if anything. */ lead?: ReactNode;
  /** The way out of a view that has the picture to itself. It always comes first. */ onBack?(): void;
  hints: readonly { id: string; keys?: readonly string[]; label: string; run?(): void }[];
}) {
  const line = useRef<HTMLDivElement>(null);
  useFitting(line);
  return (
    <div ref={line} className="k-hints k-bar k-ui" role="toolbar" aria-label="What you can do now">
      {onBack && (
        <button type="button" onClick={onBack}>
          <Keys names={['Esc']} />
          <span>Back</span>
        </button>
      )}
      {lead && <span className="k-hints__lead">{lead}</span>}
      {hints.map(({ id, keys, label, run }) => (
        <button key={id} type="button" disabled={!run} onClick={run}>
          {keys && <Keys names={keys} />}
          <span>{label}</span>
        </button>
      ))}
    </div>
  );
}

/** Says what just happened. It leaves by itself unless it is pointed at or holds the keyboard. */
export function NoticeLine({
  text,
  tone = 'plain',
  action,
  lasts = 6000,
  onLeave,
}: {
  text: string;
  tone?: 'plain' | 'problem';
  action?: { label: string; keys?: readonly string[]; run(): void };
  lasts?: number;
  onLeave(): void;
}) {
  const leave = useRef(onLeave),
    held = useRef(false);
  leave.current = onLeave;
  useEffect(() => {
    const go = () => {
      if (held.current) timer = window.setTimeout(go, 1000);
      else leave.current();
    };
    let timer = window.setTimeout(go, lasts);
    return () => window.clearTimeout(timer);
  }, [text, lasts]);
  const hold = (on: boolean) => () => {
    held.current = on;
  };
  return (
    <div
      className="k-notice k-notice--passing k-solid k-ui"
      data-tone={tone}
      role={tone === 'problem' ? 'alert' : 'status'}
      onPointerEnter={hold(true)}
      onPointerLeave={hold(false)}
      onFocus={hold(true)}
      onBlur={hold(false)}
    >
      <span>{text}</span>
      {action && (
        <Button keys={action.keys} onClick={action.run}>
          {action.label}
        </Button>
      )}
    </div>
  );
}

/** A matter that waits for an answer without stopping the work: a heading, what it is about, and what can be done. */
export function Ask({
  title,
  text,
  turn,
  children,
}: {
  title: string;
  text: string;
  /**
   * One question is shown at a time: what takes something away comes `first`, a reminder `later`. A reminder stands
   * below, where notices are, and leaves the picture as it is.
   */
  turn?: 'first' | 'later';
  children: ReactNode;
}) {
  return (
    <section
      className="k-ask k-solid k-ui"
      aria-label={title}
      data-turn={turn}
      data-covers={turn === 'later' ? undefined : 'top'}
    >
      <div>
        <h2 className="k-heading">{title}</h2>
        <p className="k-small">{text}</p>
      </div>
      <div className="k-ask__answers">{children}</div>
    </section>
  );
}

/** Room for longer work. `beside` is a column of words in the dark next to the rack, `side` lies over its right end, and `whole` is for work that needs everything. */
export function Sheet({
  title,
  detail,
  mayRead,
  size = 'side',
  actions,
  foot,
  onClose,
  children,
}: {
  title: string;
  detail?: string;
  /** What else the detail says while something in the sheet is pointed at, so that it keeps room for all of it. */
  mayRead?: readonly string[];
  size?: 'beside' | 'side' | 'whole';
  actions?: ReactNode;
  /** Stays at the bottom while the rest scrolls above it. */
  foot?: ReactNode;
  onClose(): void;
  children: ReactNode;
}) {
  const name = useId();
  return (
    <section
      className={`k-sheet k-sheet--${size} ${size === 'beside' ? '' : 'k-solid'} k-ui`}
      role="dialog"
      aria-labelledby={name}
    >
      <div className="k-sheet__head">
        <div>
          <h2 id={name} className="k-title">
            {title}
          </h2>
          {detail && <StillLine className="k-small" now={detail} every={mayRead} />}
        </div>
        {actions}
        <IconButton icon="close" label="Close" keys={['Esc']} side="left" onClick={onClose} />
      </div>
      {/* A sheet that fills the window may have nothing in it to focus, and has to scroll by keyboard all the same. */}
      <div className="k-sheet__body" tabIndex={size === 'whole' ? 0 : undefined}>
        {children}
      </div>
      {foot && <div className="k-sheet__foot">{foot}</div>}
    </section>
  );
}

/** Where there is nothing yet: what this place is for, and the first thing to do. */
export function Empty({ title, text, action }: { title: string; text?: string; action?: ReactNode }) {
  return (
    <div className="k-empty">
      <p className="k-heading">{title}</p>
      {text && <p className="k-small">{text}</p>}
      {action}
    </div>
  );
}

/** The name of something in the picture, standing beside it. The caller moves it through `ref`. */
export function ObjectLabel({
  ref,
  title,
  detail,
  tone = 'plain',
  keepsHover,
  children,
}: {
  ref?: Ref<HTMLDivElement>;
  title: string;
  detail?: string;
  tone?: 'plain' | 'warn' | 'refuse';
  keepsHover?: boolean;
  children?: ReactNode;
}) {
  return (
    <div ref={ref} className="k-label k-shade k-ui" data-tone={tone} data-keeps-hover={keepsHover || undefined}>
      <strong>{title}</strong>
      {detail && <span>{detail}</span>}
      {children}
    </div>
  );
}
