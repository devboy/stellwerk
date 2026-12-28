import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { checked, EDITS, jsonSchemaOf, type EditName, type JsonSchema, type ParamsOf } from './list.ts';
import { isRefusal, plan } from './plan.ts';
import { snapshot } from './testSnapshot.ts';

const refusal = (name: string, params: unknown) => {
  const result = checked(name, params);
  return isRefusal(result) ? result.refused : null;
};
const from = { instance: 'a', jack: 'out1' };

test('input from outside is refused in plain words', () => {
  assert.equal(refusal('explode', {}), 'There is nothing called explode');
  assert.equal(refusal('read_desk', null), 'read_desk takes an object');
  assert.equal(refusal('read_desk', []), 'read_desk takes an object');
  assert.equal(refusal('add_device', {}), 'gear is missing');
  assert.equal(refusal('add_device', { gear: 'x', colour: 'red' }), 'colour is not something this takes');
  assert.equal(refusal('add_device', { gear: 7 }), 'gear has to be text');
  assert.equal(refusal('add_module', { module: 'm', hp: 1.5 }), 'hp has to be a whole number');
  assert.equal(refusal('add_module', { module: 'm', hp: -1 }), 'hp has to be at least 0');
  assert.equal(refusal('add_module', { module: 'm', turned: 'yes' }), 'turned has to be true or false');
  assert.equal(refusal('find_gear', { text: '', limit: 0 }), 'limit has to be at least 1');
  assert.equal(refusal('unplug_cable', { cables: [] }), 'cables must not be empty');
  assert.equal(refusal('unplug_cable', { cables: 'c' }), 'cables has to be a list');
  assert.equal(refusal('unplug_cable', { cables: ['c', 1] }), 'cables[1] has to be text');
  assert.equal(refusal('plug_cable', { from, to: 'b.in1' }), 'to has to be an object');
  assert.equal(refusal('plug_cable', { from, to: { instance: 'b' } }), 'to.jack is missing');
  assert.equal(refusal('plug_cable', { from, to: { jack: 'in1' } }), 'to needs instance or thing');
  assert.equal(
    refusal('set_knob', { instance: 'a', control: 'level', value: null }),
    'value has to be text, a number, or true or false',
  );
});

test('a text or a list longer than its bound is refused, and the schema says the bound', () => {
  assert.equal(refusal('add_device', { gear: 'x'.repeat(201) }), 'gear has at most 200 characters');
  assert.equal(refusal('add_device', { gear: 'x'.repeat(200) }), null);
  assert.equal(refusal('unplug_cable', { cables: Array(501).fill('c') }), 'cables has at most 500 entries');
  assert.equal(refusal('tag_cable', { cables: ['c'], tags: ['x'.repeat(101)] }), 'tags[0] has at most 100 characters');
  assert.equal(
    refusal('set_knob', { instance: 'a', control: 'level', value: 'x'.repeat(201) }),
    'value has at most 200 characters',
  );
  const unbounded = (schema: JsonSchema, at: string): string[] => {
    const types = [schema.type].flat();
    const own =
      (types.includes('string') && !schema.enum && !schema.maxLength) || (schema.type === 'array' && !schema.maxItems);
    return [
      ...(own ? [at] : []),
      ...(schema.items ? unbounded(schema.items, `${at}[]`) : []),
      ...Object.entries(schema.properties ?? {}).flatMap(([name, inner]) => unbounded(inner, `${at}.${name}`)),
    ];
  };
  assert.deepEqual(
    EDITS.flatMap(({ name, params }) => unbounded(jsonSchemaOf(params), name)),
    [],
  );
});

test('a control is on a module or on a device, never both and never neither', () => {
  const words = 'Give exactly one of instance or thing';
  assert.equal(refusal('forget_knob', { control: 'level' }), words);
  assert.equal(refusal('set_knob', { instance: 'a', thing: 'box-1', control: 'level', value: 1 }), words);
  assert.equal(refusal('set_knob', { instance: 'a', control: 'level', value: false }), null);
});

test('the schema says what is required and what a list and a jack are', () => {
  const schema = (name: EditName) => jsonSchemaOf(EDITS.find(edit => edit.name === name)!.params);
  const move = schema('move_module');
  assert.deepEqual(move.required, ['instances', 'row', 'hp']);
  assert.equal(move.additionalProperties, false);
  assert.equal(move.properties!.instances!.minItems, 1);
  assert.equal(move.properties!.instances!.items!.type, 'string');
  assert.deepEqual([move.properties!.hp!.type, move.properties!.hp!.minimum], ['integer', 0]);
  const jack = schema('plug_cable').properties!.from!;
  assert.deepEqual(jack.required, ['jack']);
  assert.deepEqual(jack.anyOf, [{ required: ['instance'] }, { required: ['thing'] }]);
  assert.deepEqual(schema('set_knob').properties!.value!.type, ['string', 'number', 'boolean']);
});

// By type: an edit without an entry here, or with other params, does not compile.
const SAMPLES: { [N in EditName]: ParamsOf<N> } = {
  read_desk: {},
  find_modules: { text: '' },
  find_gear: { text: '' },
  add_module: { module: 'def-a' },
  remove_module: { instances: ['a'] },
  move_module: { instances: ['a'], row: 'r', hp: 40 },
  add_device: { gear: 'maker/box' },
  remove_device: { thing: 'box-1' },
  rename_desk: { name: 'Live set' },
  plug_cable: { from, to: { instance: 'b', jack: 'in1' } },
  replug_cable: { cable: 'x', from, to: { instance: 'b', jack: 'in1' } },
  unplug_cable: { cables: ['x'] },
  color_cable: { cables: ['x'], color: '#000000' },
  tag_cable: { cables: ['x'], tags: ['t'] },
  untag_cable: { cables: ['x'], tag: 't' },
  set_knob: { instance: 'a', control: 'level', value: 1 },
  forget_knob: { thing: 'box-1', control: 'volume' },
};

test('every edit of the list is taken and has a planner', () => {
  assert.deepEqual(
    Object.keys(SAMPLES),
    EDITS.map(({ name }) => name),
  );
  for (const { name } of EDITS) {
    const edit = checked(name, SAMPLES[name]);
    assert.ok(!isRefusal(edit), name);
    assert.equal(typeof plan(edit, snapshot()), 'object', name);
  }
});

test('the list takes nothing of the app along', () => {
  const source = readFileSync(new URL('list.ts', import.meta.url), 'utf8');
  assert.deepEqual(source.match(/^import.*$|\bimport\(|^export .* from .*$/gm), [
    "import { NAME_LENGTH } from '../limits.ts';",
  ]);
  assert.doesNotMatch(readFileSync(new URL('../limits.ts', import.meta.url), 'utf8'), /^import|\bimport\(/m);
});
