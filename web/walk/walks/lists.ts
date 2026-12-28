import type { Visitor } from '../visitor.ts';
import type { Walk, Walker } from '../walk.ts';

/** Undo in a text field takes back what was typed, and nothing of the desk. */
async function undoTyping(
  { check }: Walker,
  { page, words }: Visitor,
  field: ReturnType<Visitor['page']['locator']>,
  typed: string,
  where: string,
) {
  await field.pressSequentially(typed);
  await page.keyboard.press('ControlOrMeta+z');
  check((await field.inputValue()) !== typed, `Undo takes back what was typed in ${where}`);
  check(!(await words()).includes('Undone:'), `Undo in ${where} leaves the desk alone`);
}

/** What is wider or higher than the room it has. */
const cutOff = (panel: ReturnType<Visitor['page']['locator']>) =>
  panel.locator('button').evaluateAll(buttons =>
    buttons
      .filter(button => {
        const { width, right } = button.getBoundingClientRect();
        return (
          width &&
          (right > innerWidth + 1 ||
            button.scrollWidth > button.clientWidth + 2 ||
            button.scrollHeight > button.clientHeight + 2)
        );
      })
      .map(button => (button as HTMLElement).innerText.slice(0, 40)),
  );

async function racksPage({ check }: Walker, visitor: Visitor) {
  const { page } = visitor;
  await page.keyboard.press('b');
  const rows = page.getByRole('button', { name: /\d+ modules/ });
  await rows.nth(2).waitFor();
  const places = async () =>
    rows.evaluateAll(shown =>
      shown.map(row => {
        const { x, y, height } = row.getBoundingClientRect();
        return { x, y, height };
      }),
    );
  // The page slides in.
  await visitor.app.restingPlace(rows.first());
  const before = await places();
  for (const place of before) {
    await page.mouse.move(place.x + 60, place.y + place.height / 2, { steps: 3 });
    await page.waitForTimeout(500);
    const now = await places();
    check(JSON.stringify(now) === JSON.stringify(before), 'nothing in the list of racks moves under the pointer', {
      before,
      now,
    });
  }
  await visitor.keep('racks');

  const count = await rows.count();
  await rows.first().hover();
  await page.getByRole('button', { name: 'Delete', exact: true }).first().click();
  const sure = page.getByRole('button', { name: /^Delete/ }).last();
  await visitor.keep('delete');
  await sure.click();
  // The list is what answers here: the line at the bottom is covered.
  const become = async (wanted: number, what: string) => {
    await visitor.hand.until(async () => (await rows.count()) === wanted, what).catch(() => {});
    check((await rows.count()) === wanted, what);
  };
  await become(count - 1, 'a rack can be deleted');
  await page.keyboard.press('ControlOrMeta+z');
  await become(count, 'Undo brings a deleted rack back');
  await page.keyboard.press('Shift+ControlOrMeta+z');
  await become(count - 1, 'Redo deletes the rack again');
  await page.keyboard.press('ControlOrMeta+z');
  await become(count, 'Undo brings a deleted rack back');
  await page.keyboard.press('Escape');
}

export const lists: Walk = {
  about: 'Lists, search and gear',
  async walk(walker) {
    const { check, visit } = walker,
      visitor = await visit({ hash: '#example=vile-tensor' }),
      { page, app, hand } = visitor;
    await racksPage(walker, visitor);

    await page.keyboard.press('a');
    const search = page.getByTestId('module-search');
    await search.locator('input').fill('maths');
    const found = search.getByText(/maths/i).first();
    await found.waitFor();
    check(
      await found.evaluate(row => {
        const { x, y, width, height } = row.getBoundingClientRect();
        return row.contains(document.elementFromPoint(x + width / 2, y + height / 2));
      }),
      'what the module search finds takes the pointer',
    );
    await search.locator('input').fill('');
    await undoTyping(walker, visitor, search.locator('input'), 'steppy', 'the module search');
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');

    await page.keyboard.press('Shift+A');
    const choice = page.getByTestId('desk-choice'),
      name = page.getByPlaceholder('Name or maker');
    await choice.waitFor();
    check(!(await cutOff(choice)).length, 'nothing in the choice of gear is cut off', await cutOff(choice));
    await undoTyping(walker, visitor, name, 'octa', 'the search for gear');
    await name.fill('beatstep');
    await choice
      .getByRole('button', { name: /BeatStep Pro/ })
      .first()
      .click();
    await app.saved(/^Added the BeatStep Pro/);
    await hand.atRest();
    await page.keyboard.press('Shift+A');
    await choice.getByText('Recently added').waitFor();
    check(!(await cutOff(choice)).length, 'nothing in the choice of gear is cut off', await cutOff(choice));
    await visitor.keep('gear');
  },
};
