/**
 * The position of a control is how it stands. It is kept in `Instance.values`: a number on the control's own range for a
 * knob or slider (without a stated range 0 is fully left or down and 10 fully right or up), one of the options where the
 * control has them, and true (up) or false (down) for a switch without. Anything else is no position.
 */
import { MAX_NOTE_BYTES, type Control, type Instance, type Project } from '../generated/contracts.ts';
import { isRound, rotarySelectorDetentCount, takesSlot } from '../hardware/controlPhysicalType.ts';
import { rangeOf, sweepOf, wayTo } from '../hardware/controlPose.ts';
import { controlDisplayLabel } from './libraryDraft.ts';
import { indexProject } from './projectIndex.ts';

export type Position = Instance['values'][string];

/** How a control can be turned: smoothly over a range, or from one marked position to the next. */
export type Positioning =
  { kind: 'range'; low: number; high: number; notch: number } | { kind: 'steps'; values: readonly Position[] };

/** From one end to the other of a knob or slider; on a knob, one notch is half an hour of the clock. */
const NOTCHES = 20;

/** Null for what has no position: an endless encoder, a knob without a pointer, a touch pad, a button without states, a stick. */
export function positioningOf(control: Control): Positioning | null {
  const { kind, mark, options, min, step } = control;
  if (kind === 'joystick' || mark === 'none') return null;
  if (options?.length) return { kind: 'steps', values: options };
  const detents = rotarySelectorDetentCount(control);
  if (detents !== null) return { kind: 'steps', values: Array.from({ length: detents }, (_, i) => min! + i * step!) };
  if (kind === 'switch') return { kind: 'steps', values: [false, true] };
  const range = kind === 'knob' || kind === 'fader' ? rangeOf(control) : null;
  return range && { kind: 'range', low: range.low, high: range.high, notch: (range.high - range.low) / NOTCHES };
}

/** Where a control that nobody has turned is taken to stand, which is how it is drawn. */
function restingAt(control: Control, positioning: Positioning): Position {
  if (positioning.kind === 'steps') return positioning.values[0]!;
  const { low, high } = positioning;
  if (!takesSlot(control)) return (low + high) / 2;
  const way = wayTo(control, control.default) ?? 0;
  return low + way * (high - low);
}

const tidy = (value: number) => Math.round(value * 1e6) / 1e6;
const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));

/** The position so many notches up (or down) from this one. It stops at the ends. */
export function movedBy(control: Control, from: Position | undefined, notches: number): Position | undefined {
  const positioning = positioningOf(control);
  if (!positioning) return from;
  const start = (from === undefined ? undefined : readPosition(control, from)) ?? restingAt(control, positioning);
  if (positioning.kind === 'steps') {
    const { values } = positioning;
    return values[clamp(values.indexOf(start) + notches, 0, values.length - 1)];
  }
  const { low, high, notch } = positioning;
  return tidy(clamp(low + (Math.round((Number(start) - low) / notch) + notches) * notch, low, high));
}

/** The next of the marked positions, and after the last the first. */
export function clickedOn(control: Control, from: Position | undefined): Position | undefined {
  const positioning = positioningOf(control);
  if (positioning?.kind !== 'steps') return from;
  const { values } = positioning,
    at = values.indexOf((from === undefined ? undefined : readPosition(control, from)) ?? values[0]!);
  return values[(at + 1) % values.length];
}

const runsAcross = ({ axis, angleDeg = 0 }: Control) => axis === 'horizontal' || Math.abs(angleDeg % 180) === 90;

/** Where a pointer at this clock angle stands, said as on a clock face: "2 o'clock", "half past 9". */
function clockWords(degrees: number): string {
  const halves = ((Math.round(degrees / 15) % 24) + 24) % 24,
    hour = Math.floor(halves / 2) || 12;
  return halves % 2 ? `half past ${hour}` : `${hour} o'clock`;
}

/** A drag of so many pixels per notch: fine on a knob or slider, a clear step between the positions of a switch. */
const DRAG_PX = { range: 8, steps: 28 };

/** So far past the middle between two notches the pointer goes before the next one counts, so that no value flickers. */
const HELD = 0.25;

/**
 * How many notches a drag is, up and to the right being more, when it stood at `before`. A slider or switch on a module
 * that is turned upside down runs the other way.
 */
export function notchesFor(control: Control, turned: boolean, dx: number, dy: number, before = 0): number {
  const positioning = positioningOf(control);
  if (!positioning) return 0;
  const against = turned && (takesSlot(control) || !isRound(control)),
    exact = ((against ? -1 : 1) * (dx - dy)) / DRAG_PX[positioning.kind];
  return Math.abs(exact - before) > 0.5 + HELD ? Math.round(exact) : before;
}

/** What a musician calls this position, or null for what is none. */
export function positionWords(control: Control, value: Position | undefined): string | null {
  const positioning = positioningOf(control);
  if (value === undefined || value === null) return null;
  // A button that was noted as lit keeps saying so.
  if (typeof value === 'boolean' && control.kind === 'button') return value ? 'on' : 'off';
  const read = positioning ? readPosition(control, value) : undefined;
  if (!positioning || read === undefined) return null;
  if (typeof read === 'boolean') {
    if (runsAcross(control)) return read ? 'right' : 'left';
    return read ? 'up' : 'down';
  }
  if (positioning.kind === 'steps') return control.options?.length ? String(read) : `position ${read}`;
  const way = wayTo(control, read)!;
  if (!takesSlot(control)) {
    const { startDeg, endDeg } = sweepOf(control);
    return clockWords(startDeg + way * (endDeg - startDeg));
  }
  const [low, high] = runsAcross(control) ? ['left', 'right'] : ['down', 'up'];
  if (way === 0) return `all the way ${low}`;
  if (way === 1) return `all the way ${high}`;
  return way === 0.5 ? 'halfway' : `${Math.round(way * 100) / 10} of 10`;
}

const CLOCK = /^(half past )?(1[0-2]|[1-9])(?: ?o'?clock)?$/i;
const SWITCHED: Record<string, boolean> = { on: true, up: true, off: false, down: false };

function readClock(control: Control, text: string, { low, high }: { low: number; high: number }): number | undefined {
  const found = CLOCK.exec(text);
  if (!found || (!found[1] && !/clock/i.test(text))) return undefined;
  const degrees = (Number(found[2]) % 12) * 30 + (found[1] ? 15 : 0),
    { startDeg, endDeg } = sweepOf(control);
  const way = ((degrees > 180 ? degrees - 360 : degrees) - startDeg) / (endDeg - startDeg);
  return way >= 0 && way <= 1 ? tidy(low + way * (high - low)) : undefined;
}

/** The position that something saved earlier means, or undefined where it names none. */
export function readPosition(control: Control, stored: Position): Position | undefined {
  const positioning = positioningOf(control);
  if (!positioning) return control.kind === 'button' && typeof stored === 'boolean' ? stored : undefined;
  const text = String(stored).trim();
  if (positioning.kind === 'range') {
    const { low, high } = positioning;
    if (typeof stored === 'number') return stored >= low && stored <= high ? stored : undefined;
    if (typeof stored !== 'string') return undefined;
    const number = text ? Number(text) : NaN;
    if (Number.isFinite(number)) return number >= low && number <= high ? number : undefined;
    return takesSlot(control) ? undefined : readClock(control, text, positioning);
  }
  const { values } = positioning;
  if (values.includes(stored)) return stored;
  const word = text.toLowerCase();
  const named = values.find(value => String(value).toLowerCase() === word);
  if (named !== undefined) return named;
  if (values[0] === false) return SWITCHED[word] ?? (stored === 0 ? false : stored === 1 ? true : undefined);
  if (typeof stored === 'boolean') return values.find(value => SWITCHED[String(value).toLowerCase()] === stored);
  return undefined;
}

export type NotedPosition = { control: Control; label: string; words: string };

/** The positions noted on a module, in the order of its panel. */
export function notedPositions(values: Instance['values'], controls: readonly Control[]): NotedPosition[] {
  return controls.flatMap(control => {
    const words = positionWords(control, values[control.id]);
    return words === null ? [] : [{ control, label: controlDisplayLabel(controls, control), words }];
  });
}

/** A module whose saved values are all positions; what was written that is none stands in its note. */
function readInstance(instance: Instance, controls: readonly Control[]): Instance {
  const values = { ...instance.values },
    said: string[] = [];
  let changed = false;
  for (const control of controls) {
    const stored = values[control.id];
    if (stored === undefined) continue;
    const read = readPosition(control, stored);
    if (read === stored) continue;
    changed = true;
    if (read !== undefined) values[control.id] = read;
    else {
      delete values[control.id];
      said.push(`${controlDisplayLabel(controls, control)}: ${stored}`);
    }
  }
  if (!changed) return instance;
  const lines = (instance.notes ?? '').split('\n'),
    added = said.filter(line => !lines.includes(line)),
    notes = [instance.notes, ...added].filter(Boolean).join('\n');
  // Where the note has no room, the values stay as they were.
  if (new TextEncoder().encode(notes).length > MAX_NOTE_BYTES) return instance;
  return { ...instance, values, ...(notes && { notes }) };
}

/** A project as saved, with the values of earlier versions read as positions. The same object if there were none. */
export function withPositionsRead(project: Project): Project {
  const { definitionOf } = indexProject(project);
  const instances = project.instances.map(instance => {
    const definition = definitionOf(instance.id);
    // A stand-in keeps the values for when the real module is there again.
    return definition && !definition.standIn ? readInstance(instance, definition.controls) : instance;
  });
  return instances.every((instance, index) => instance === project.instances[index])
    ? project
    : { ...project, instances };
}
