import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import type { Project } from '../generated/contracts.ts';
import {
  caseWithoutRow,
  caseWithRow,
  caseWords,
  entryOf,
  lockedOut,
  makersFacts,
  makersWord,
  otherCase,
  newCase,
  recase,
  sizedCase,
  sizeOf,
} from './caseChange.ts';
import { DEFAULT_SHALLOW } from './rowFormat.ts';
import { uprightRows } from './caseSizes.ts';
import { caseFor } from '../planning/model/rackSheet.ts';
import { CASES, DOEPFER_CASE, FOLD_CASE, LAKE_BUILT, LAKE_CASE, OWN_CASE, SKIFF_CASE } from './libraryCases.ts';
import { TRAVEL_LIMITS } from '../generated/contracts.ts';
import { travelSize, travelSizing } from './travelCase.ts';
import { cable, patched } from './testProject.ts';

/** The fixed case full of modules of several widths, patched and set. */
function rack(): Project {
  const base = patched(cable('one', 'a.out1', 'b.in1'), cable('two', 'c.out1', 'd.in1'));
  const widths = [4, 8, 14, 22, 42];
  const definitions = widths.map(hp => ({ ...base.definitions[0]!, id: `hp-${hp}`, hp }));
  const instances: Project['instances'] = [
    ...base.instances.map(item => ({ ...item, definitionId: 'hp-8', values: { level: 3 } })),
  ];
  const placements: Project['case']['placements'] = [];
  LAKE_BUILT.rows.forEach((row, index) => {
    let xHp = 0;
    for (let n = index; xHp + widths[n % widths.length]! <= row.capacityHp; n += 1) {
      const id = placements.length < 4 ? ['a', 'b', 'c', 'd'][placements.length]! : `m-${placements.length}`;
      if (placements.length >= 4)
        instances.push({
          id,
          definitionId: `hp-${widths[n % widths.length]}`,
          status: 'owned',
          values: {},
          settings: { note: id },
        });
      placements.push({ instanceId: id, rowId: row.id, xHp });
      xHp += placements.length <= 4 ? 8 : widths[n % widths.length]!;
    }
  });
  return { ...base, definitions, instances, case: { ...LAKE_BUILT, placements } };
}

/** Nothing of the modules and cables is gone or altered; each one is either where it was or on the desk. */
function nothingLost(before: Project, after: Project) {
  assert.equal(after.patch, before.patch);
  assert.equal(after.definitions, before.definitions);
  assert.equal(after.instances.length, before.instances.length);
  const now = new Map(after.instances.map(item => [item.id, item])),
    places = new Map(after.case.placements.map(item => [item.instanceId, item]));
  for (const { status, ...rest } of before.instances) {
    const { status: then, ...same } = now.get(rest.id)!;
    assert.deepEqual(same, rest);
    assert.equal(then, places.has(rest.id) ? status : 'off-rack');
  }
  for (const place of after.case.placements) {
    assert.ok(before.case.placements.includes(place), 'a module was moved');
    const row = after.case.rows.find(({ id }) => id === place.rowId)!;
    const definition = after.definitions.find(({ id }) => id === now.get(place.instanceId)!.definitionId)!;
    assert.ok(place.xHp + definition.hp <= row.capacityHp);
  }
  assert.equal(new Set(after.case.rows.map(({ id }) => id)).size, after.case.rows.length);
}

/** The server has the last word on what a project may look like. */
function validInGo(projects: readonly Project[]) {
  const folder = mkdtempSync(join(tmpdir(), 'stellwerk-cases-')),
    file = join(folder, 'projects.json');
  writeFileSync(file, JSON.stringify(projects));
  try {
    execFileSync('go', ['test', '-count=1', '-run', 'TestGivenProjects', './internal/project'], {
      cwd: new URL('../../..', import.meta.url),
      env: { ...process.env, STELLWERK_PROJECTS: file },
      stdio: 'pipe',
    });
  } finally {
    rmSync(folder, { recursive: true });
  }
}

test('a fixed case becomes a travel case of the same size without losing a module', () => {
  const own = rack(),
    travel = recase(own, otherCase(own.case, DOEPFER_CASE));
  assert.deepEqual(travelSize(travel.project.case), { hp: 126, rows: 3, base: true });
  assert.deepEqual(travel.toDesk, []);
  assert.deepEqual(travel.project.case.placements, own.case.placements);
  assert.deepEqual(recase(travel.project, otherCase(travel.project.case, LAKE_CASE)).project.case, own.case);
});

test('the notes about a case come back from a travel case', () => {
  const own = { ...rack().case, sourceNotes: ['what was ordered'] };
  assert.deepEqual(otherCase(otherCase(own, DOEPFER_CASE), LAKE_CASE).sourceNotes, own.sourceNotes);
});

test('a removed row takes its modules to the desk and leaves the others in theirs', () => {
  const own = rack(),
    travel = recase(own, otherCase(own.case, DOEPFER_CASE)).project,
    middle = travel.case.rows[1]!;
  const { project, toDesk } = recase(travel, caseWithoutRow(travel.case, middle.id));
  assert.deepEqual(
    toDesk,
    travel.case.placements.filter(({ rowId }) => rowId === middle.id).map(({ instanceId }) => instanceId),
  );
  assert.deepEqual(
    project.case.rows.map(({ id }) => id),
    travel.case.rows.filter(row => row !== middle).map(({ id }) => id),
  );
  nothingLost(travel, project);
});

test('the last upright row and rows of the base stay', () => {
  const own = rack(),
    one = sizedCase(otherCase(own.case, DOEPFER_CASE), { hp: 84, rows: 1, base: true });
  for (const row of one.rows) assert.equal(caseWithoutRow(one, row.id), one);
});

test('every size of the table takes the rack and keeps all of it', () => {
  const own = rack(),
    travel = recase(own, otherCase(own.case, DOEPFER_CASE)).project,
    results: Project[] = [travel];
  for (const hp of [TRAVEL_LIMITS.hp.min, 43, 84, 104, 126, 168, TRAVEL_LIMITS.hp.max])
    for (let rows = 1; rows <= TRAVEL_LIMITS.rows.max; rows += 1)
      for (const base of [false, true]) {
        const { project } = recase(travel, sizedCase(travel.case, { hp, rows, base }));
        nothingLost(travel, project);
        results.push(project);
      }
  validInGo(results);
});

test('random series of changes lose nothing and keep the ids of the rows that stay', () => {
  let seed = 7;
  const random = (limit: number) => (seed = (seed * 48271) % 2147483647) % limit;
  const results: Project[] = [];
  for (let series = 0; series < 60; series += 1) {
    let project = rack();
    for (let step = 0; step < 25; step += 1) {
      const current = project.case,
        size = travelSizing.like(current);
      const next = [
        () => otherCase(current, current.body === 'travel' ? LAKE_CASE : DOEPFER_CASE),
        () => (current.body === 'travel' ? sizedCase(current, { ...size, hp: 42 + random(167) }) : current),
        () => (current.body === 'travel' ? sizedCase(current, { ...size, rows: 1 + random(6) }) : current),
        () => (current.body === 'travel' ? sizedCase(current, { ...size, base: !size.base }) : current),
        () => caseWithoutRow(current, current.rows[random(current.rows.length)]!.id),
      ][random(5)]!();
      const after = recase(project, next).project;
      nothingLost(project, after);
      if (next.body === 'travel' && current.body === 'travel') {
        const stayed = after.case.rows.filter(row => current.rows.some(({ id }) => id === row.id));
        assert.ok(stayed.length >= Math.min(1, after.case.rows.length));
        for (const row of stayed) assert.equal(row.bankId, current.rows.find(({ id }) => id === row.id)!.bankId);
      }
      project = after;
      results.push(after);
    }
  }
  validInGo(results);
});

test('a module that is locked in place is named before it would have to leave', () => {
  const own = rack(),
    locked = { ...own, instances: own.instances.map(item => (item.id === 'd' ? { ...item, locked: true } : item)) };
  const travel = otherCase(locked.case, DOEPFER_CASE);
  assert.deepEqual(lockedOut(locked, travel), []);
  assert.deepEqual(lockedOut(locked, sizedCase(travel, { hp: 42, rows: 3, base: true })), []);
  assert.deepEqual(lockedOut(locked, caseWithoutRow(travel, travel.rows[0]!.id)), ['A']);
});

test('a size that is tried and taken back leaves every module where it was', () => {
  const own = rack(),
    travel = recase(own, otherCase(own.case, DOEPFER_CASE)).project.case;
  for (const size of [
    { hp: 126, rows: 3, base: false },
    { hp: 126, rows: 1, base: true },
  ]) {
    const back = sizedCase(sizedCase(travel, size, travel), travelSizing.like(travel), travel);
    assert.deepEqual(back.rows, travel.rows);
  }
  const [, middle] = travel.rows,
    without = caseWithoutRow(travel, middle!.id);
  const added = sizedCase(without, travelSizing.like(travel), travel);
  assert.ok(!added.rows.some(row => row.id === middle!.id), 'a removed row does not come back as a new one');
});

test('each kind of case keeps its own supplies and depths on the way there and back', () => {
  const own = { ...rack().case, limits: { supplyMa: { plus12Ma: 6000 }, moduleDepthMm: 70 } };
  const travel = otherCase(own, DOEPFER_CASE);
  assert.equal(travel.limits, undefined);
  const back = otherCase({ ...travel, limits: { moduleDepthMm: 50 } }, LAKE_CASE);
  assert.deepEqual(back.limits, own.limits);
  assert.deepEqual(otherCase(back, DOEPFER_CASE).limits, { moduleDepthMm: 50 });
});

test('the Case From Lake keeps the user’s name and finish at any size, and shows 126 HP figures only there', () => {
  // A rack saved before the entry said which body it has, named and coloured by its owner.
  const { body: _, ...built } = LAKE_BUILT;
  const own = { ...built, name: 'Mine', specification: { ...built.specification!, finish: 'grey' } };
  const narrow = sizedCase(own, { hp: 84, rows: 5 });
  assert.equal(entryOf(narrow), LAKE_CASE);
  assert.ok(narrow.rows.every(row => row.capacityHp === 84));
  assert.equal(narrow.name, 'Mine');
  assert.deepEqual(makersWord(narrow), { manufacturer: 'Case From Lake', finish: 'grey' });
  assert.deepEqual(narrow.limits, { moduleDepthMm: 80, depthAboveSupplyMm: 40 });
  // Also once the narrow one has been saved.
  const back = sizedCase(narrow, { hp: 126, rows: 5 });
  assert.deepEqual([back.name, back.limits, makersWord(back)?.build], [own.name, own.limits, own.specification]);
});

test('rows of the Case From Lake come and go in its upright part, which grows from its lower edge', () => {
  const taller = sizedCase(LAKE_BUILT, { hp: 126, rows: 6 });
  assert.deepEqual(
    uprightRows(taller).map(({ offsetMm }) => offsetMm),
    [0, 133.35, 266.7],
  );
  assert.equal(taller.banks[0]!.yMm, 533.4);
  assert.deepEqual(sizedCase(taller, { hp: 126, rows: 5 }, LAKE_BUILT).rows, LAKE_BUILT.rows);
  const [top, lower] = uprightRows(LAKE_BUILT),
    without = caseWithoutRow(LAKE_BUILT, lower!.id);
  assert.deepEqual(
    uprightRows(without).map(({ id }) => id),
    [top!.id],
  );
  assert.equal(without.rows.length, 4);
});

test('a Doepfer case has the maker’s figures at a size Doepfer builds, and keeps those the user gave', () => {
  const free = otherCase(LAKE_BUILT, DOEPFER_CASE);
  assert.equal(free.limits, undefined);
  const monster = sizedCase(free, { hp: 168, rows: 4, base: false });
  assert.equal(monster.limits?.supplyMa?.plus12Ma, 8000);
  assert.equal(sizedCase(monster, { hp: 104, rows: 4, base: false }).limits, undefined);
  const own = { ...free, limits: { moduleDepthMm: 50 } };
  assert.deepEqual(sizedCase(own, { hp: 168, rows: 4, base: false }).limits, own.limits);
});

test('a folding case has as many rows in each half, and a rack goes there and back without losing a module', () => {
  const own = rack(),
    folded = recase(own, otherCase(own.case, FOLD_CASE));
  // Five rows make three in each half; the last one stays empty.
  assert.deepEqual(sizeOf(folded.project.case), { hp: 126, rows: 3, angle: 80 });
  assert.deepEqual(folded.toDesk, []);
  assert.deepEqual(folded.project.case.placements, own.case.placements);
  nothingLost(own, recase(folded.project, otherCase(folded.project.case, DOEPFER_CASE)).project);
  const two = sizedCase(folded.project.case, { hp: 126, rows: 2, angle: 60 });
  assert.deepEqual(
    two.banks.map(({ tiltDeg }) => tiltDeg),
    [30, 90],
  );
  const without = caseWithoutRow(two, two.rows[0]!.id);
  assert.deepEqual(sizeOf(without), { hp: 126, rows: 1, angle: 60 });
  assert.equal(without.rows[0]!.id, two.rows[1]!.id);
});

test('a skiff says its rows, depth and tilt, keeps them when it grows, and takes 1U rows', () => {
  const own = rack(),
    skiff = recase(own, otherCase(own.case, SKIFF_CASE));
  assert.deepEqual(sizeOf(skiff.project.case), { hp: 126, rows: 2, depth: 60, tilt: 0 });
  nothingLost(own, skiff.project);
  const deep = sizedCase(skiff.project.case, { hp: 84, rows: 1, depth: 45, tilt: 15 });
  assert.deepEqual(sizeOf(deep), { hp: 84, rows: 1, depth: 45, tilt: 15 });
  assert.deepEqual(uprightRows(deep).length, 1);
  const shallow = caseWithRow(deep, 0, DEFAULT_SHALLOW);
  assert.deepEqual(
    uprightRows(shallow).map(row => row.format),
    [DEFAULT_SHALLOW, undefined],
  );
  assert.deepEqual(sizeOf(shallow), { hp: 84, rows: 1, depth: 45, tilt: 15 });
  assert.equal(caseWords(shallow), 'Skiff, 84 HP, 4U, 45 mm deep, 15°');
});

test('a 1U row added and taken away again leaves a case its owner’s name and finish, and one’s own says no maker', () => {
  const walnut = { ...LAKE_BUILT.specification!, finish: 'walnut' },
    own = { ...LAKE_BUILT, name: 'Studio wall', specification: walnut };
  const shallow = caseWithRow(own, 0, DEFAULT_SHALLOW);
  assert.deepEqual([shallow.name, shallow.specification], ['Studio wall', walnut]);
  assert.deepEqual([makersWord(shallow), makersFacts(shallow)], [undefined, {}]);
  const back = caseWithoutRow(shallow, uprightRows(shallow)[0]!.id);
  assert.deepEqual([back.name, back.specification], ['Studio wall', walnut]);
  // Under the kind's own name it is the user's own while it has the row, and that name again without it.
  const unnamed = caseWithRow(LAKE_BUILT, 0, DEFAULT_SHALLOW);
  assert.equal(unnamed.name, OWN_CASE);
  assert.equal(caseWithoutRow(unnamed, uprightRows(unnamed)[0]!.id).name, LAKE_BUILT.name);
});

test('a kind is never offered under the name of somebody’s own case, and starts in the size asked for', () => {
  const theirs = { ...LAKE_BUILT, name: 'Ada’s wall' };
  for (const entry of CASES) {
    const offered = newCase(entry, { hp: 104, rows: entry.usual.rows });
    assert.equal(offered.name, entry.name);
    assert.deepEqual(offered.placements, []);
    assert.equal(sizeOf(offered)!.hp, 104);
    assert.equal(sizeOf(newCase(entry))!.rows, entry.usual.rows);
    assert.equal(caseFor(theirs, entry, entry.usual, []).name, entry.name);
  }
});
