import type { Kind } from './kindDrawings';
import { KindIcon } from './kinds';
import { rimStyle } from '../model/cableColor';
import {
  useEffect,
  useId,
  useRef,
  type KeyboardEvent,
  type ButtonHTMLAttributes,
  type InputHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
} from 'react';
import { Icon, type IconName } from './icons';
import { Keys } from './keys';
import './controls.css';

type Press = Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'type' | 'className'>;

/** `main` is the one thing to do here, `plain` everything else, `remove` takes something away. `submit` sends its form. */
export function Button({
  look = 'plain',
  icon,
  keys,
  submit,
  children,
  ...button
}: Press & { look?: 'main' | 'plain' | 'remove'; icon?: IconName; keys?: readonly string[]; submit?: boolean }) {
  return (
    <button type={submit ? 'submit' : 'button'} className={`k-button k-button--${look}`} {...button}>
      {icon && <Icon name={icon} size={18} />}
      <span>{children}</span>
      {keys && <Keys names={keys} />}
    </button>
  );
}

/** Only for signs everybody knows, and always named: the name shows with its key after a moment. */
export function IconButton({
  icon,
  label,
  keys,
  side = 'below',
  on,
  ...button
}: Omit<Press, 'aria-label'> & {
  icon: IconName;
  label: string;
  keys?: readonly string[];
  side?: TipSide;
  on?: boolean;
}) {
  return (
    <Tip text={label} keys={keys} side={side}>
      <button type="button" className="k-icon-button" aria-label={label} aria-pressed={on} {...button}>
        <Icon name={icon} />
      </button>
    </Tip>
  );
}

/**
 * `below-start` hangs from the left end of what it names, for words that are long or stand at the left edge; `above-end`
 * stands over it up to its right end, for what is at the right edge.
 */
type TipSide = 'below' | 'below-start' | 'above' | 'above-end' | 'left' | 'right';

/** Names what it holds, after a short wait and on keyboard focus. Without text it stays silent. */
export function Tip({
  text,
  keys,
  side = 'below',
  children,
}: {
  text: string | undefined;
  keys?: readonly string[];
  side?: TipSide;
  children: ReactNode;
}) {
  return (
    <span className="k-tip" data-side={side}>
      {children}
      {text && (
        <span className="k-tip__text" aria-hidden="true">
          {text}
          {keys && <Keys names={keys} />}
        </span>
      )}
    </span>
  );
}

export function Toggle({
  label,
  detail,
  on,
  onChange,
  disabled,
}: {
  label: string;
  detail?: string;
  on: boolean;
  onChange(on: boolean): void;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      className="k-toggle"
      role="switch"
      aria-checked={on}
      disabled={disabled}
      onClick={() => onChange(!on)}
    >
      <span>
        {label}
        {detail && <small>{detail}</small>}
      </span>
      <i aria-hidden="true" />
    </button>
  );
}

/** A choice between a few things that are all worth seeing at once. `titled` writes its name above it. */
export function Choice<Value extends string>({
  label,
  titled,
  value,
  options,
  onChange,
}: {
  label: string;
  titled?: boolean;
  value: Value;
  options: readonly { value: Value; label: string; icon?: IconName }[];
  onChange(value: Value): void;
}) {
  const name = useId();
  const choice = (
    <div className="k-choice" role="radiogroup" aria-label={label}>
      {options.map(option => (
        <label key={option.value}>
          <input type="radio" name={name} checked={option.value === value} onChange={() => onChange(option.value)} />
          <span>
            {option.icon && <Icon name={option.icon} size={18} />}
            {option.label}
          </span>
        </label>
      ))}
    </div>
  );
  return titled ? (
    <div className="k-titled">
      <span aria-hidden="true">{label}</span>
      {choice}
    </div>
  ) : (
    choice
  );
}

type Labelled = { label: string; hint?: string; problem?: string };

/** A label over a control of one's own, with a hint or a problem under it. */
export function Field({
  label,
  hint,
  problem,
  children,
}: Labelled & { children(ids: { id: string; describedBy?: string; invalid?: true }): ReactNode }) {
  const id = useId(),
    note = problem ?? hint;
  return (
    <div className="k-field">
      <label htmlFor={id}>{label}</label>
      {children({ id, describedBy: note ? `${id}-note` : undefined, invalid: problem ? true : undefined })}
      {note && (
        <p id={`${id}-note`} className="k-field__note" data-problem={problem ? true : undefined}>
          {note}
        </p>
      )}
    </div>
  );
}

/** Password managers put their icon into any field they take for a login; these are the ways to tell them not to. */
const NO_PASSWORD_MANAGER = {
  'data-1p-ignore': true,
  'data-lpignore': 'true',
  'data-bwignore': true,
  'data-form-type': 'other',
};

export function TextField({
  label,
  hint,
  problem,
  onChange,
  ...input
}: Labelled & Omit<InputHTMLAttributes<HTMLInputElement>, 'onChange'> & { onChange(value: string): void }) {
  return (
    <Field label={label} hint={hint} problem={problem}>
      {({ id, describedBy, invalid }) => (
        <input
          {...(input.autoComplete === 'off' && NO_PASSWORD_MANAGER)}
          {...input}
          id={id}
          aria-describedby={describedBy}
          aria-invalid={invalid}
          onChange={event => onChange(event.target.value)}
        />
      )}
    </Field>
  );
}

export function TextArea({
  label,
  hint,
  problem,
  onChange,
  ...input
}: Labelled & Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, 'onChange'> & { onChange(value: string): void }) {
  return (
    <Field label={label} hint={hint} problem={problem}>
      {({ id, describedBy, invalid }) => (
        <textarea
          {...input}
          id={id}
          aria-describedby={describedBy}
          aria-invalid={invalid}
          onChange={event => onChange(event.target.value)}
        />
      )}
    </Field>
  );
}

export function SelectField({
  label,
  hint,
  problem,
  onChange,
  children,
  ...select
}: Labelled & Omit<SelectHTMLAttributes<HTMLSelectElement>, 'onChange'> & { onChange(value: string): void }) {
  return (
    <Field label={label} hint={hint} problem={problem}>
      {({ id, describedBy, invalid }) => (
        <select
          {...select}
          id={id}
          aria-describedby={describedBy}
          aria-invalid={invalid}
          onChange={event => onChange(event.target.value)}
        >
          {children}
        </select>
      )}
    </Field>
  );
}

/** A value on a line. The words for it stand at its end, in place of a bare number where that says more. */
export function Slider({
  label,
  value,
  min,
  max,
  step,
  shown,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  shown?: string;
  onChange(value: number): void;
}) {
  return (
    <label className="k-slider">
      <span>{label}</span>
      <output>{shown ?? value}</output>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        style={{ '--part': (value - min) / (max - min || 1) } as object}
        onChange={event => onChange(Number(event.target.value))}
      />
    </label>
  );
}

/** A cable colour. */
export function Swatch({ color, name, on, onClick }: { color: string; name: string; on?: boolean; onClick?(): void }) {
  return onClick ? (
    <button
      type="button"
      className="k-swatch"
      style={{ background: color, ...rimStyle(color) }}
      aria-label={name}
      title={name}
      aria-pressed={on}
      onClick={onClick}
    />
  ) : (
    <i className="k-swatch" style={{ background: color, ...rimStyle(color) }} title={name} />
  );
}

/** How many there are, quiet after the word for them. What it stands in names both, as in "Gear, 3 devices". */
export function Count({ children }: { children: number }) {
  return <span className="k-count">{children}</span>;
}

/** A short fact beside a name, such as a width or a signal. */
export function Chip({
  color,
  children,
  tone,
  removeLabel = 'Remove',
  onRemove,
}: {
  color?: string;
  children: ReactNode;
  /** A chip with a body: `on` belongs to what is in view, `partly` only to some of it. */ tone?: 'on' | 'partly';
  removeLabel?: string;
  onRemove?(): void;
}) {
  return (
    <span className="k-chip" data-tone={tone}>
      {color && <Swatch color={color} name="" />}
      {children}
      {onRemove && (
        <button type="button" aria-label={removeLabel} onClick={onRemove}>
          <Icon name="close" size={14} />
        </button>
      )}
    </span>
  );
}

export type RadioOption<Value> = {
  value: Value;
  label: string;
  detail: string;
  /**
   * For cards: the address of a picture, or a picture that draws itself. Missing while it is still being drawn, null if
   * only a reload brings it.
   */
  picture?: ReactNode;
  /** On a card: whether it offers a desk, a rack or a device. */ kind?: Kind;
};

/**
 * Exactly one of a few things that each need a line to say what they are: rows marked by a dot, or cards with a picture
 * for what is told apart by its look. The arrow keys move the choice, Enter goes on with the form.
 */
export function RadioChoice<Value extends string | number>({
  label,
  look,
  value,
  options,
  onChange,
}: {
  label: string;
  look: 'rows' | 'cards';
  value: Value;
  options: readonly RadioOption<Value>[];
  onChange(value: Value): void;
}) {
  const name = useId(),
    group = useRef<HTMLDivElement>(null),
    cards = look === 'cards';
  // The chosen one has the keyboard from the start, unless something asks to be typed into.
  useEffect(() => {
    if (!(document.activeElement instanceof HTMLInputElement))
      group.current!.querySelector<HTMLElement>('input:checked')?.focus({ preventScroll: true });
  }, []);
  // Radios move by themselves; the keys only must not act on the rack as well.
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      (event.target as HTMLInputElement).form?.requestSubmit();
    } else if (!event.key.startsWith('Arrow')) return;
    event.stopPropagation();
  };
  return (
    <div
      ref={group}
      className={`k-radios k-radios--${look}`}
      role="radiogroup"
      aria-label={label}
      onKeyDown={onKeyDown}
    >
      {options.map((option, index) => (
        <label key={option.value} className={cards ? undefined : 'k-row'}>
          <input
            type="radio"
            name={name}
            checked={option.value === value}
            aria-label={option.label}
            aria-describedby={`${name}-${index}`}
            onChange={() => onChange(option.value)}
          />
          {cards ? (
            <span className="k-card">
              {typeof option.picture === 'string' ? (
                <img src={option.picture} alt="" />
              ) : option.picture ? (
                <span className="k-card__art">{option.picture}</span>
              ) : option.picture === null ? (
                <i>Reload to see this</i>
              ) : (
                <i aria-hidden="true" />
              )}
              <strong>
                {option.kind && <KindIcon kind={option.kind} size={18} />}
                {option.label}
              </strong>
              <small id={`${name}-${index}`}>{option.detail}</small>
            </span>
          ) : (
            <>
              <span className="k-radio" aria-hidden="true" />
              <span className="k-row__text">
                <span>{option.label}</span>
                <small id={`${name}-${index}`}>{option.detail}</small>
              </span>
            </>
          )}
        </label>
      ))}
    </div>
  );
}
