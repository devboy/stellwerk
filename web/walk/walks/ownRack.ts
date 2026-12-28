import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { cableCount, freeJacks } from '../standing.ts';
import type { Visitor } from '../visitor.ts';
import type { Walk, Walker } from '../walk.ts';

/** A ModularGrid sheet with one module of the library and two nobody has. */
const SHEET = [
  'ModulesRack.row,ModulesRack.col,Module.name,Module.te,Module.current5v,Module.current_plus,Module.current_min,Module.depth,Module.is_passive,Module.vendor_id,Module.id,Module.Vendor.name',
  '1,1,Maths,20,0,60,50,24,0,1,1,Make Noise',
  '1,21,Zorblat Nine,8,0,40,10,25,0,2,2,Nobody Labs',
  '1,29,Quux Folder,10,0,40,10,25,0,2,3,Nobody Labs',
  '',
].join('\n');

const modules = async ({ hand }: Visitor) =>
  new Set((await hand.jacks()).map(({ thing }) => thing).filter(thing => thing !== 'speakers'));

async function openFile({ page }: Visitor, file: string) {
  await page.getByRole('button', { name: 'Menu', exact: true }).click();
  await page.getByRole('menuitem', { name: /^Open/ }).click();
  const choosing = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Choose a file' }).click();
  await (await choosing).setFiles(file);
}

/** The patch guide goes on and closes on a rack with nothing beside it. */
async function followGuide({ check }: Walker, { page, words }: Visitor) {
  const guide = page.getByTestId('planning-guide');
  await page.keyboard.press('t');
  await guide.getByText(/^1 of 2/).waitFor();
  await page.keyboard.press('ArrowRight');
  await guide.getByText(/^2 of 2/).waitFor();
  check(!(await words()).includes('Something went wrong'), 'the patch guide leads through a rack that stands alone');
  await page.keyboard.press('Escape');
  await guide.waitFor({ state: 'detached' });
}

async function buildARack(walker: Walker, visitor: Visitor) {
  const { page, hand, stepBack } = visitor;
  await page.getByRole('button', { name: 'Menu', exact: true }).click();
  await page.getByRole('menuitem', { name: /New desk/ }).click();
  await page.getByRole('button', { name: 'Start the new desk' }).click();
  await hand.until(async () => !(await modules(visitor)).size, 'the new desk is not there');
  for (const model of ['Maths', 'Steppy', 'Pamela']) {
    const before = (await modules(visitor)).size;
    await page.keyboard.press('a');
    const search = page.getByTestId('module-search');
    await search.locator('input').fill(model);
    await search.getByText(new RegExp(model, 'i')).first().waitFor();
    await page.keyboard.press('Enter');
    await hand.until(async () => (await visitor.state()).hand.kind === 'modules', `${model} is not in hand`);
    await page.keyboard.press('Enter');
    await hand.until(async () => (await modules(visitor)).size > before, `${model} is not in the rack`);
    await hand.atRest();
  }
  await stepBack();
  for (const cable of [1, 2]) {
    const [output] = await freeJacks(visitor, ({ port }) => /out/i.test(port));
    await hand.takeCable();
    await hand.click(output!.at);
    await hand.until(async () => (await visitor.state()).hand.cable?.from, 'the output takes no cable');
    const [input] = await freeJacks(
      visitor,
      ({ thing, port }) => thing !== output!.thing && thing !== 'speakers' && !/out/i.test(port),
    );
    await hand.click(input!.at);
    await hand.emptied();
    await hand.until(async () => (await cableCount(visitor)) === cable, 'the cable is not in the rack');
    await stepBack();
  }
  await visitor.keep('built');
  await followGuide(walker, visitor);
}

async function saveAndOpen({ check, visit, out }: Walker, { page, reload }: Visitor) {
  await reload();
  await page.getByTestId('rack-menu').getByRole('button').first().click();
  await page.getByRole('menuitem', { name: /Save a file/ }).click();
  const saving = page.waitForEvent('download');
  await page
    .getByRole('button', { name: /^(Save|Download)/ })
    .first()
    .click();
  const file = join(out, 'rack.stellwerk');
  await (await saving).saveAs(file);

  const other = await visit();
  await openFile(other, file);
  await other.page.getByRole('button', { name: 'Open it' }).click();
  await other.hand
    .until(
      async () => (await modules(other)).size === 3 && (await cableCount(other)) === 2,
      'three modules and two cables',
    )
    .catch(() => {});
  check(
    (await modules(other)).size === 3 && (await cableCount(other)) === 2,
    'a saved rack opens with its modules and cables',
    {
      modules: [...(await modules(other))],
      cables: await cableCount(other),
    },
  );
  await other.keep('opened');
  await other.close();
}

async function bringASheet({ check, out }: Walker, visitor: Visitor) {
  const { page, hand, app } = visitor,
    file = join(out, 'modulargrid.csv');
  await writeFile(file, SHEET);
  await openFile(visitor, file);
  await page.getByRole('button', { name: 'Set up the rack' }).click();
  await page.getByRole('button', { name: 'Copy the list' }).click();
  await page.getByText('Copied').first().waitFor();
  const copied = await page.evaluate(() => navigator.clipboard.readText());
  check(/Zorblat/.test(copied) && /Quux/.test(copied), 'the list of missing modules is copied', copied);
  await visitor.keep('sheet');
  await page.getByRole('button', { name: /^Start/ }).click();
  await hand.until(async () => (await modules(visitor)).size === 1, 'the rack of the sheet is not there');

  await visitor.stepBack();
  await app.changeTo2D();
  await hand.atRest();
  await hand.takeCable();
  await page.getByText('Put back', { exact: true }).waitFor();
  await app.press(page.locator('.rack2d-module[aria-label*="Zorblat"]'));
  const why = page.getByText('has no jacks to plug into').first();
  await why.waitFor({ timeout: 10_000 }).catch(() => {});
  await visitor.keep('plain-panel');
  check(await why.count(), 'a plain panel says why it takes no plug');
  check((await hand.report()).holding, 'a cable a plain panel refuses stays in hand');
}

export const ownRack: Walk = {
  about: 'A rack of one’s own, files and import',
  async walk(walker) {
    const visitor = await walker.visit();
    await buildARack(walker, visitor);
    await saveAndOpen(walker, visitor);
    await bringASheet(walker, visitor);
  },
};
