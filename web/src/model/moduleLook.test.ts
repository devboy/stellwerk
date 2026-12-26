import assert from 'node:assert/strict';
import test from 'node:test';
import type { Definition, Instance, Project } from '../generated/contracts.ts';
import { choosePanel } from './commands.ts';
import { describeChange } from './changeSummary.ts';
import { sameBuild } from '../planning/model/build.ts';
import { withPanel } from './moduleLook.ts';
import { indexProject } from './projectIndex.ts';
import { patched } from './testProject.ts';

/** Modules `a` and `b` of one kind that comes in silver and black. */
function twoPanels(): { project: Project; ids: string[] } {
  const base = patched();
  const [first, ...others] = base.definitions;
  const definition: Definition = {
    ...first!,
    finish: 'silver',
    defaultVariant: 'silver',
    variants: [
      { id: 'silver', name: 'Silver' },
      { id: 'black', name: 'Black', finish: 'black', ports: { in1: { xMm: 7, color: '#eeeeee' } } },
    ],
  };
  const instances = base.instances.map((instance): Instance =>
    instance.id === 'b' ? { ...instance, definitionId: definition.id } : instance,
  );
  return { ids: ['a', 'b'], project: { ...base, definitions: [definition, ...others], instances } };
}

test('a module is looked up with the faceplate it has', () => {
  const {
    project,
    ids: [id],
  } = twoPanels();
  const plain = indexProject(project).definitionOf(id!)!;
  assert.equal(plain.variant, 'Silver');
  const jack = (definition: Definition) => definition.ports.find(({ id }) => id === 'in1')!;
  assert.equal(jack(plain).xMm, 0);
  const black = indexProject(choosePanel(project, [id!], 'black')).definitionOf(id!)!;
  assert.deepEqual(
    [black.variant, black.finish, jack(black).xMm, jack(black).yMm, jack(black).color],
    ['Black', 'black', 7, 0, '#eeeeee'],
  );
  // Views hold on to what they were given.
  assert.equal(indexProject(choosePanel(project, [id!], 'black')).definitionOf(id!), black);
  // One the module no longer has is the default.
  const gone = { ...project, instances: project.instances.map(instance => ({ ...instance, variant: 'gold' })) };
  assert.equal(indexProject(gone).definitionOf(id!)!.variant, 'Silver');
});

test('a faceplate recolours a skirt and keeps its shape', () => {
  const definition = {
    defaultVariant: 'dark',
    variants: [{ id: 'dark', name: 'Dark', controls: { c: { skirt: { color: '#101010' } } } }],
    ports: [],
    controls: [{ id: 'c', skirt: { color: '#dfe0e1', knob: 0.8 } }],
  } as unknown as Definition;
  assert.deepEqual(withPanel(definition, 'dark').controls[0]!.skirt, { color: '#101010', knob: 0.8 });
});

test('choosing a panel keeps everything else, is one named change, and is a change of the build', () => {
  const { project, ids } = twoPanels();
  const one = choosePanel(project, [ids[0]!], 'black');
  assert.deepEqual(one.case, project.case);
  assert.deepEqual(one.patch, project.patch);
  assert.deepEqual({ ...one.instances[0], variant: undefined }, { ...project.instances[0], variant: undefined });
  const model = project.definitions[0]!.model;
  assert.equal(describeChange(project, one), `Changed the panel of ${model} to Black`);
  assert.equal(describeChange(project, choosePanel(project, ids, 'black')), 'Changed the panel of 2 modules to Black');
  assert.equal(sameBuild(project, one), false);
  assert.equal(choosePanel(project, ids, 'silver'), project);
  // Back to the default leaves nothing behind.
  assert.equal(choosePanel(one, ids, 'silver').instances[0]!.variant, undefined);
  assert.ok(sameBuild(project, choosePanel(one, ids, 'silver')));
});
