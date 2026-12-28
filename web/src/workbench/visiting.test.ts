import assert from 'node:assert/strict';
import test from 'node:test';
import type { Desk, Project } from '../generated/contracts.ts';
import type { Action } from './api.ts';
import { rackInBar, whileVisiting } from './visiting.ts';

const rack = (name: string) => ({ name }) as Project,
  own = rack(''),
  [synths, drums] = [rack('Synths'), rack('Drums')];
const look = (at: string, project: Project) => ({
  project,
  marks: [],
  name: 'The example',
  visit: { table: { desk: {} as Desk, racks: { rack: synths, drums } }, rack: at, keep() {} },
});

test('the bar names and measures the rack in the picture, also after going to another one of that desk', () => {
  const named = { title: { mark: 'Link', text: 'The example' }, rackName: 'My own', project: own };
  for (const [at, project] of [
    ['rack', synths],
    ['drums', drums],
  ] as const) {
    const bar = rackInBar({ ...named, shown: look(at, project) });
    assert.deepEqual(bar.title, { mark: 'Link', text: project.name });
    assert.equal(bar.project, project);
  }
  assert.deepEqual(rackInBar({ ...named, title: undefined, shown: null }), { title: { text: 'My own' }, project: own });
  const coming = { mark: 'New', text: 'To come', project: drums };
  assert.equal(rackInBar({ ...named, title: coming, shown: null }).project, drums);
});

test('on a shared desk with a name, the word on the link marks the desk and not the rack', () => {
  const shown = look('rack', synths);
  shown.visit.table.desk = { name: 'Live set' } as Desk;
  const bar = rackInBar({ shown, title: { mark: 'Link', text: 'Live set' }, rackName: 'My own', project: own });
  assert.equal(bar.title.mark, undefined);
  assert.equal(bar.title.text, 'Synths');
});

test('whatever is about one’s own racks asks to make this one’s own first, and looking around goes on', () => {
  const did: string[] = [];
  const action = (id: string, more: Partial<Action> = {}): Action => ({
    id,
    title: id,
    group: 'Plan',
    detail: 'about mine',
    run: () => did.push(id),
    ...more,
  });
  const actions = [
    action('planning.rename'),
    action('planning.delete'),
    action('files.save'),
    action('signal.open'),
    action('planning.facts'),
    action('patch'),
    action('search'),
    action('view.switch'),
    action('planning.open.b'),
    action('any.key', { during: 'a sheet' }),
  ];
  const offered = whileVisiting(actions, () => did.push('keep first'));
  for (const { run } of offered) run();
  assert.deepEqual(did, [...Array(7).fill('keep first'), 'view.switch', 'planning.open.b', 'any.key']);
  assert.equal(offered[0]!.detail, undefined);
});
