/**
 * The one list of what can be done to a rack and its desk. It is data and types only and takes nothing of the app along,
 * so that the agent bridge can make its tools from it.
 */
import { NAME_LENGTH } from '../limits.ts';

type Described = { readonly description: string };
export type Field =
  | (Described & { readonly kind: 'boolean' })
  /** `max`: the most characters a text may have, and the most entries a list may. */
  | (Described & { readonly kind: 'string' | 'value'; readonly max: number })
  | (Described & { readonly kind: 'number' | 'integer'; readonly min?: number })
  | (Described & { readonly kind: 'enum'; readonly values: readonly string[] })
  | (Described & { readonly kind: 'optional'; readonly of: Field })
  | (Described & { readonly kind: 'list'; readonly of: Field; readonly max: number })
  | (Described & {
      readonly kind: 'object';
      readonly fields: Shape;
      /** At least one of these optional fields has to be given. */ readonly anyOf?: readonly string[];
    });
export type Shape = { readonly [name: string]: Field };

export type JsonSchema = {
  type?: 'string' | 'number' | 'integer' | 'boolean' | 'array' | 'object' | readonly string[];
  description?: string;
  enum?: readonly string[];
  minimum?: number;
  items?: JsonSchema;
  minItems?: number;
  maxItems?: number;
  maxLength?: number;
  properties?: Record<string, JsonSchema>;
  required?: readonly string[];
  anyOf?: readonly JsonSchema[];
  additionalProperties?: boolean;
};

type ValueOf<F> = F extends { kind: 'string' }
  ? string
  : F extends { kind: 'number' | 'integer' }
    ? number
    : F extends { kind: 'boolean' }
      ? boolean
      : F extends { kind: 'value' }
        ? string | number | boolean
        : F extends { kind: 'enum'; values: readonly (infer V)[] }
          ? V
          : F extends { kind: 'optional'; of: infer Of }
            ? ValueOf<Of>
            : F extends { kind: 'list'; of: infer Of }
              ? readonly ValueOf<Of>[]
              : F extends { kind: 'object'; fields: infer Fields }
                ? Fielded<Fields>
                : never;
type Fielded<S> = { [K in keyof S as S[K] extends { kind: 'optional' } ? never : K]: ValueOf<S[K]> } & {
  [K in keyof S as S[K] extends { kind: 'optional' } ? K : never]?: ValueOf<S[K]>;
};

/** Ids, and the words of a search. The longest of the library is about 50. */
const SHORT = 200;
const MANY = 500;

const string = (description: string, max = SHORT) => ({ kind: 'string', description, max }) as const;
const integer = (description: string, min?: number) => ({ kind: 'integer', description, min }) as const;
const optional = <F extends Field>(of: F) => ({ kind: 'optional', description: of.description, of }) as const;
const list = <F extends Field>(description: string, of: F) => ({ kind: 'list', description, of, max: MANY }) as const;

const jack = <D extends string>(description: D) =>
  ({
    kind: 'object',
    description,
    anyOf: ['instance', 'thing'],
    fields: {
      thing: optional(
        string(
          'Id of the thing on the desk: a device, "speakers", or another rack than the one at hand. Leave it out for a module of the rack at hand.',
        ),
      ),
      instance: optional(string('Id of the module, for a jack of a rack.')),
      jack: string('Id of the jack.'),
    },
  }) as const;

const instances = list('Ids of the modules.', string('Id of a module.'));
const cables = list('Ids of the cables.', string('Id of a cable.'));
const query = string('Words to look for.');
const limit = optional(integer('At most this many answers.', 1));
const turned = optional({ kind: 'boolean', description: 'Turn by 180 degrees.' } as const);
const color = string('Colour as #rrggbb.', 7);
const knobOn = {
  instance: optional(string('Id of the module, for a control of a rack. Give this or thing.')),
  thing: optional(string('Id of the device on the desk, for a control of gear. Give this or instance.')),
  control: string('Id of the control.'),
};

export const EDITS = [
  {
    name: 'read_desk',
    title: 'Read the desk',
    description:
      'Everything on the desk that is shown: racks with rows and power, modules with jacks and knobs, devices, cables and tags.',
    reads: true,
    params: {},
  },
  {
    name: 'find_modules',
    title: 'Find modules',
    description:
      'Searches the library and the modules on the desk. Words may name a width, as in "8hp" or "<=12hp", or "fits".',
    reads: true,
    params: { text: query, limit },
  },
  {
    name: 'find_gear',
    title: 'Find gear',
    description: 'Searches the devices that can stand on a desk.',
    reads: true,
    params: { text: query, limit },
  },
  {
    name: 'add_module',
    title: 'Add a module',
    description: 'Puts a module into a rack. Without row and hp it takes the first place that fits.',
    reads: false,
    params: {
      module: string('Id of the module in the library.'),
      rack: optional(string('Id of the rack; the one at hand if left out.')),
      row: optional(string('Id of the row.')),
      hp: optional(integer('Where its left edge goes, in HP from the left of the row.', 0)),
      variant: optional(string('Id of the faceplate.')),
      turned,
    },
  },
  {
    name: 'remove_module',
    title: 'Remove modules',
    description: 'Removes modules together with their cables.',
    reads: false,
    params: { instances },
  },
  {
    name: 'move_module',
    title: 'Move modules',
    description:
      'Moves modules of one rack. The first one lands at row and hp; the others keep their places relative to it.',
    reads: false,
    params: {
      instances,
      row: string('Id of the row.'),
      hp: integer('Where the left edge of the first goes, in HP from the left of the row.', 0),
      turned,
    },
  },
  {
    name: 'add_device',
    title: 'Put a device on the desk',
    description: 'Puts a device on the next free place of the desk.',
    reads: false,
    params: { gear: string('Id of the gear.') },
  },
  {
    name: 'remove_device',
    title: 'Take a device off the desk',
    description: 'Takes a device off the desk together with its cables. A rack stays.',
    reads: false,
    params: { thing: string('Id of the device on the desk.') },
  },
  {
    name: 'rename_desk',
    title: 'Name the desk',
    description: 'Gives the desk a name of its own. An empty name takes it back.',
    reads: false,
    params: { name: string('What the desk is to be called.', NAME_LENGTH) },
  },
  {
    name: 'plug_cable',
    title: 'Plug in a cable',
    description:
      'Plugs a new cable between two jacks. Between two pins (jacks marked pin) it is a clip lead; up to 4 share a pin.',
    reads: false,
    params: { from: jack('One jack.'), to: jack('The other jack.'), color: optional(color) },
  },
  {
    name: 'replug_cable',
    title: 'Replug a cable',
    description: 'Gives a cable these two ends. It keeps its note and its tags.',
    reads: false,
    params: {
      cable: string('Id of the cable.'),
      from: jack('One jack.'),
      to: jack('The other jack.'),
      color: optional(color),
    },
  },
  {
    name: 'unplug_cable',
    title: 'Remove cables',
    description: 'Removes cables.',
    reads: false,
    params: { cables },
  },
  {
    name: 'color_cable',
    title: 'Colour cables',
    description: 'Gives cables a colour.',
    reads: false,
    params: { cables, color },
  },
  {
    name: 'tag_cable',
    title: 'Tag cables',
    description: 'Puts tags on cables, of a rack or between things; a tag there is none of yet is made.',
    reads: false,
    params: { cables, tags: list('Names of the tags.', string('Name of a tag.', NAME_LENGTH)) },
  },
  {
    name: 'untag_cable',
    title: 'Take a tag off cables',
    description: 'Takes a tag off cables, of a rack or between things.',
    reads: false,
    params: { cables, tag: string('Id or name of the tag.') },
  },
  {
    name: 'set_knob',
    title: 'Set a control',
    description: 'Notes where a knob, fader or switch stands, on a module or a device.',
    reads: false,
    params: {
      ...knobOn,
      value: {
        kind: 'value',
        description: 'A number on the range of the control, one of its options, or on/off.',
        max: SHORT,
      },
    },
    exactlyOne: ['instance', 'thing'],
  },
  {
    name: 'forget_knob',
    title: 'Forget a control',
    description: 'Takes back where a control stands, so that it is not noted.',
    reads: false,
    params: knobOn,
    exactlyOne: ['instance', 'thing'],
  },
] as const satisfies readonly {
  name: string;
  title: string;
  description: string;
  reads: boolean;
  params: Shape;
  /** Exactly one of these optional params has to be given. */ exactlyOne?: readonly string[];
}[];

type Declared = (typeof EDITS)[number];
export type EditName = Declared['name'];
export type ParamsOf<N extends EditName> = Fielded<Extract<Declared, { name: N }>['params']>;
export type Edit = { [N in EditName]: { name: N; params: ParamsOf<N> } }[EditName];

export type Why = 'may-not' | 'rack-locked' | 'module-locked' | 'rule' | 'unchanged' | 'failed';
export type Refusal = { refused: string; why?: Why };
export type Outcome<V = unknown> =
  { done: true; said: string; value?: V } | { done: false; refused: string; why?: Why };

export function jsonSchemaOf(shape: Shape): JsonSchema {
  const fields = Object.entries(shape);
  return {
    type: 'object',
    properties: Object.fromEntries(fields.map(([name, field]) => [name, fieldSchema(field)])),
    required: fields.filter(([, field]) => field.kind !== 'optional').map(([name]) => name),
    additionalProperties: false,
  };
}

function fieldSchema(field: Field): JsonSchema {
  const { kind, description } = field;
  switch (kind) {
    case 'optional':
      return fieldSchema(field.of);
    case 'list':
      return { type: 'array', description, items: fieldSchema(field.of), minItems: 1, maxItems: field.max };
    case 'object':
      return {
        ...jsonSchemaOf(field.fields),
        description,
        ...(field.anyOf && { anyOf: field.anyOf.map(name => ({ required: [name] })) }),
      };
    case 'enum':
      return { type: 'string', description, enum: field.values };
    case 'value':
      return { type: ['string', 'number', 'boolean'], description, maxLength: field.max };
    case 'number':
    case 'integer':
      return { type: kind, description, ...(field.min !== undefined && { minimum: field.min }) };
    case 'string':
      return { type: kind, description, maxLength: field.max };
    default:
      return { type: kind, description };
  }
}

const isRecord = (given: unknown): given is Record<string, unknown> =>
  typeof given === 'object' && given !== null && !Array.isArray(given);

const tooLong = (text: string, max: number, at: string) =>
  text.length > max ? `${at} has at most ${max} characters` : null;

/** What is wrong with a value for a field, or null. */
function fault(field: Field, given: unknown, at: string): string | null {
  switch (field.kind) {
    case 'optional':
      return fault(field.of, given, at);
    case 'string':
      return typeof given === 'string' ? tooLong(given, field.max, at) : `${at} has to be text`;
    case 'boolean':
      return typeof given === 'boolean' ? null : `${at} has to be true or false`;
    case 'number':
    case 'integer': {
      const whole = field.kind === 'integer';
      if (typeof given !== 'number' || !(whole ? Number.isInteger(given) : Number.isFinite(given)))
        return `${at} has to be ${whole ? 'a whole number' : 'a number'}`;
      return field.min !== undefined && given < field.min ? `${at} has to be at least ${field.min}` : null;
    }
    case 'value':
      if (typeof given === 'string') return tooLong(given, field.max, at);
      return typeof given === 'boolean' || Number.isFinite(given)
        ? null
        : `${at} has to be text, a number, or true or false`;
    case 'enum':
      return field.values.includes(given as string) ? null : `${at} has to be one of ${field.values.join(', ')}`;
    case 'list': {
      if (!Array.isArray(given)) return `${at} has to be a list`;
      if (!given.length) return `${at} must not be empty`;
      if (given.length > field.max) return `${at} has at most ${field.max} entries`;
      for (const [index, item] of given.entries()) {
        const wrong = fault(field.of, item, `${at}[${index}]`);
        if (wrong) return wrong;
      }
      return null;
    }
    case 'object': {
      if (!isRecord(given)) return `${at} has to be an object`;
      const wrong = fieldsFault(field.fields, given, `${at}.`);
      if (wrong) return wrong;
      return field.anyOf && !field.anyOf.some(name => given[name] !== undefined)
        ? `${at} needs ${field.anyOf.join(' or ')}`
        : null;
    }
  }
}

function fieldsFault(shape: Shape, given: Record<string, unknown>, prefix: string): string | null {
  const unknown = Object.keys(given).find(name => !Object.hasOwn(shape, name));
  if (unknown !== undefined) return `${prefix}${unknown} is not something this takes`;
  for (const [name, field] of Object.entries(shape)) {
    if (given[name] === undefined) {
      if (field.kind !== 'optional') return `${prefix}${name} is missing`;
      continue;
    }
    const wrong = fault(field, given[name], prefix + name);
    if (wrong) return wrong;
  }
  return null;
}

/** An edit as it comes from outside, looked over: the edit, or in plain words what is wrong with it. */
export function checked(name: string, params: unknown): Edit | Refusal {
  const declared: { params: Shape; exactlyOne?: readonly string[] } | undefined = EDITS.find(
    edit => edit.name === name,
  );
  if (!declared) return { refused: `There is nothing called ${name}`, why: 'rule' };
  if (!isRecord(params)) return { refused: `${name} takes an object`, why: 'rule' };
  const wrong = fieldsFault(declared.params, params, '');
  if (wrong) return { refused: wrong, why: 'rule' };
  const { exactlyOne } = declared;
  if (exactlyOne && exactlyOne.filter(field => params[field] !== undefined).length !== 1)
    return { refused: `Give exactly one of ${exactlyOne.join(' or ')}`, why: 'rule' };
  return { name, params } as Edit;
}
