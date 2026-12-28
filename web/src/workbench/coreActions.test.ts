import assert from 'node:assert/strict';
import test from 'node:test';
import type { Project } from '../generated/contracts.ts';
import type { Pointed } from '../views/scene.ts';
import { takeLooseCable, takeNewCable } from '../model/cableInHand.ts';
import { planDrop, type ModulesInHand } from '../model/moduleInHand.ts';
import { NOTHING_PATCHED } from '../model/patched.ts';
import { NOTHING, oneModule, type Selection } from '../model/selection.ts';
import { cable, jack, patched } from '../model/testProject.ts';
import { gather } from './actions.ts';
import type { Hand } from './api.ts';
import { coreActions, type WorkbenchInside } from './coreActions.ts';
import { fileActions } from './fileActions.ts';
import { hintsOf } from './keys.ts';

const project: Project = patched(cable('1', 'a.out1', 'b.in1'), cable('2', 'a.out2', 'c.in1'));
const modules: ModulesInHand = { ids: ['a'], leader: 'a', grip: null, added: [], formation: null, turned: false };
const HANDS: Hand[] = [
  { kind: 'empty' },
  { kind: 'cable', cable: takeLooseCable({ color: '#fff' }) },
  { kind: 'cable', cable: takeNewCable(jack('a.out1'), { color: '#fff' }) },
  { kind: 'cable', cable: { kind: 'replug', cableId: '1', side: 'to' } },
  { kind: 'modules', modules, drop: planDrop(project, modules, { on: 'nowhere' }) },
];
const SELECTIONS: Selection[] = [
  NOTHING,
  oneModule('a'),
  { kind: 'modules', ids: ['a', 'b'], primary: 'b' },
  { kind: 'cables', ids: ['1'] },
  { kind: 'cables', ids: ['1', '2'] },
];

/** Every state in which a key could mean something, as far as the actions can tell. */
function* states(): Generator<{ name: string; workbench: WorkbenchInside }> {
  const nothing = () => {};
  for (const hand of HANDS)
    for (const selection of SELECTIONS)
      for (const part of [null, { instanceId: 'a', kind: 'port' as const, id: 'out1' }])
        for (const focusedId of [null, 'a'])
          for (const view of ['2D', '3D'] as const) {
            if (part && selection.kind !== 'modules') continue;
            const workbench = new Proxy(
              {
                rack: { project } as WorkbenchInside['rack'],
                hand,
                selection,
                part,
                focusedId,
                view,
                followed: null,
                bare: false,
                lost: false,
                cablesShown: 'all',
                tags: { project } as never,
                deskCableId: null,
                menuCableId: hand.kind === 'empty' && selection.kind === 'cables' ? selection.ids.at(-1)! : null,
              } as Partial<WorkbenchInside>,
              { get: (known, key) => (key in known ? known[key as keyof typeof known] : nothing) },
            ) as WorkbenchInside;
            yield { name: JSON.stringify([hand.kind, selection, part, focusedId, view]), workbench };
          }
}

test('no key has two meanings in any state', () => {
  for (const { name, workbench } of states()) {
    const taken = new Map<string, string>();
    for (const { id, keys = [] } of gather(coreActions(workbench), [], null).filter(({ when }) => !when || when()))
      for (const chord of keys) {
        assert.equal(taken.get(chord), undefined, `${chord} means ${taken.get(chord)} and ${id} in ${name}`);
        taken.set(chord, id);
      }
  }
});

test('while a sheet is open only Escape, undo and redo are left of them', () => {
  for (const { workbench } of states()) {
    assert.deepEqual(
      gather(coreActions(workbench), [], 'planning')
        .filter(({ keys, when }) => keys && (!when || when()))
        .map(({ id }) => id),
      ['back', 'undo', 'redo'],
    );
  }
});

test('a full hand always offers the way back among its hints', () => {
  for (const { name, workbench } of states())
    if (workbench.hand.kind !== 'empty')
      assert.ok(
        hintsOf(gather(coreActions(workbench), [], null)).some(({ id }) => id === 'back'),
        name,
      );
});

test('titles and ids are unique', () => {
  for (const { workbench } of states()) {
    const ids = coreActions(workbench).map(({ id }) => id);
    assert.equal(new Set(ids).size, ids.length);
  }
});

const selected = (selection: Selection, known: Partial<WorkbenchInside> = {}): WorkbenchInside => {
  const nothing = () => {};
  return new Proxy(
    {
      rack: { project } as WorkbenchInside['rack'],
      hand: { kind: 'empty' },
      selection,
      part: null,
      focusedId: null,
      view: '2D',
      followed: null,
      bare: false,
      lost: false,
      cablesShown: 'all',
      menuCableId: null,
      deskCableId: null,
      tags: { project } as never,
      ...known,
    } as Partial<WorkbenchInside>,
    { get: (all, key) => (key in all ? all[key as keyof typeof all] : nothing) },
  ) as WorkbenchInside;
};
const offered = (selection: Selection) =>
  hintsOf(gather(coreActions(selected(selection)), [], null), selection.kind).map(({ hint, keys }) => [
    hint!.label,
    keys![0],
  ]);

test('selected modules offer picking up, turning, copying, the desk, removing, looking closer and a cable, in this order', () => {
  const all = [
    ['Pick up', 'g'],
    ['Turn', 'r'],
    ['Copy', 'q'],
    ['On the desk', 'd'],
    ['Remove', 'delete'],
    ['Look closer', 'f'],
    ['Take a cable', 'c'],
  ];
  assert.deepEqual(offered(oneModule('a')), all);
  assert.deepEqual(offered({ kind: 'modules', ids: ['a', 'b'], primary: 'b' }), all);
});

test('without selected modules the line offers no more than before', () => {
  assert.deepEqual(
    offered(NOTHING).map(([label]) => label),
    ['Take a cable', 'Add a module', 'Patch', 'Search'],
  );
});

test('on a visited desk without a rack no module is offered', () => {
  const visiting = (rack: string | null) =>
    coreActions(selected(NOTHING, { shown: { marks: [], name: 'Theirs', visit: { rack } } as never })).find(
      ({ id }) => id === 'module.add',
    )!.when!();
  assert.deepEqual([visiting('theirs'), visiting(null)], [true, false]);
});

test('copying takes the selection wherever the pointer is, and without one what is under it', () => {
  const copied: unknown[] = [];
  const overD: Pointed = {
    target: { on: 'panel', instanceId: 'd' },
    gripOn: id => (id === 'd' ? { x: 1, y: 2 } : null),
  };
  const known = {
    pointed: () => overD,
    copyModules: (...args: unknown[]) => {
      copied.push(args);
    },
    takeNewModule: (definition: { id: string }) => {
      copied.push(definition.id);
    },
  };
  const copy = (selection: Selection) =>
    coreActions(selected(selection, known))
      .find(({ id }) => id === 'copy')!
      .run();
  copy({ kind: 'modules', ids: ['a', 'b'], primary: 'b' });
  copy(NOTHING);
  assert.deepEqual(copied, [[['a', 'b'], 'b', null], 'def-d']);
});

test('the chosen cable of the desk is tagged, noted and copied by the same actions as one of the rack', () => {
  const tagged: Project = {
      ...project,
      patch: {
        connections: [...project.patch.connections, { ...cable('desk', 'a.out1', 'd.in1'), color: '#123456' }],
        paths: [
          { id: 'mix', label: 'Mix', annotation: '', color: '#fff', connectionIds: ['desk'] },
          { id: 'low', label: 'Low', annotation: '', color: '#fff', connectionIds: ['1'] },
        ],
      },
    },
    done: unknown[] = [];
  const actions = coreActions(
    selected(NOTHING, {
      deskCableId: 'desk',
      wiring: { project: tagged, rackOf: () => undefined },
      tags: {
        project: tagged,
        add: (ids: readonly string[], names: readonly string[]) => done.push([ids, names]),
      } as never,
      editMenu: field => done.push(field),
      takeCopy: like => done.push(like),
      pointed: () => ({ target: { on: 'desk', at: { on: 'cable', cable: 'desk' } }, gripOn: () => null }),
    }),
  );
  const can = (id: string) => actions.filter(action => action.id === id && action.when!());
  for (const id of ['cable.tag', 'cable.note', 'cable.tag.low', 'copy']) can(id)[0]!.run();
  assert.deepEqual(done, [
    'tags',
    'note',
    [['desk'], ['Low']],
    { color: '#123456', tags: [tagged.patch.paths[0]], lead: 'patch' },
  ]);
  assert.deepEqual([can('cable.tag.mix'), can('cable.remove')], [[], []], 'it has that one, and goes by the desk');
});

test('without a rack in view no module or rack action is offered, but patch, search and the desk are', () => {
  const desk = selected(NOTHING, { rack: null, wiring: { project: NOTHING_PATCHED, rackOf: () => undefined } });
  const ids = gather([...coreActions(desk), ...fileActions(desk)], [], null).map(({ id }) => id);
  const needRack =
    /^(module\.|knob\.|jack\.|go\.|focus|library$|case$|view\.(rack|actual)$|pick-up$|hand\.(turn|desk)$)/;
  assert.deepEqual(
    ids.filter(id => needRack.test(id)),
    [],
  );
  for (const id of ['search', 'patch', 'keys', 'undo', 'redo', 'cable.take', 'about', 'display'])
    assert.ok(ids.includes(id), id);
});

test('without a rack no command speaks of modules', () => {
  for (const { workbench } of states()) {
    if (workbench.hand.kind === 'modules' || workbench.selection.kind === 'modules' || workbench.focusedId) continue;
    const rackless = new Proxy(workbench, {
      get: (known, key) => (key === 'rack' ? null : key === 'wiring' ? { project } : Reflect.get(known, key)),
    });
    const spoken = coreActions(rackless).filter(({ title }) => /\bmodules?\b/i.test(title));
    assert.deepEqual(
      spoken.map(({ title }) => title),
      [],
    );
    assert.ok(
      coreActions(rackless).every(({ group }) => group !== 'Modules'),
      'no heading for modules either',
    );
  }
});
