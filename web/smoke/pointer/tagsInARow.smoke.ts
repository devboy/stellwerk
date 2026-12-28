// Several tags are put on a cable one after another, by keyboard and by pointer, and the field is ready for each.
import assert from 'node:assert/strict';
import { studio } from '../app.ts';
import { startServer } from '../builtServer.ts';
import { FLAT } from '../profile.ts';
import { scenario } from '../scenario.ts';

scenario('pointer: tags are typed and picked one after another', startServer, async (server, newProfile) => {
  const { page } = await newProfile(FLAT),
    { cableMenu, see2D } = studio(page),
    field = cableMenu.getByRole('combobox', { name: 'Tag' }),
    offered = cableMenu.getByRole('option'),
    has = (tag: string) => cableMenu.getByRole('button', { name: `Remove ${tag}` }).waitFor();
  /** The field waits for the next one: empty, with the keyboard, and with something to pick. */
  const ready = async () => {
    await offered.first().waitFor();
    assert.equal(await field.inputValue(), '');
    assert.ok(await field.evaluate(element => element === document.activeElement), 'the field lost the keyboard');
  };
  await page.goto(server.url);
  await see2D();
  await page.locator('.rack2d-plug[data-cable-id="desk-cable-1"][data-side="to"]').first().click();

  // A click on a tag offered beside the cable opens the field for the next one.
  const first = cableMenu.locator('[data-offered]').first(),
    clicked = await first.innerText();
  await first.click();
  await has(clicked);
  await ready();
  const height = (await cableMenu.boundingBox())!.height;

  await page.keyboard.type('Outb');
  assert.equal((await cableMenu.boundingBox())!.height, height, 'the menu changed its height while typing');
  await page.keyboard.type('ound,');
  await has('Outbound');
  await ready();

  await page.keyboard.type('dr');
  await cableMenu.getByRole('option', { name: 'Drums', selected: true }).waitFor();
  await page.keyboard.press('Tab');
  await has('Drums');
  await ready();

  await page.keyboard.press('ArrowDown');
  const second = await cableMenu.getByRole('option', { selected: true }).innerText();
  await page.keyboard.press('Enter');
  await has(second);
  await page.keyboard.press('Backspace');
  await cableMenu.getByRole('button', { name: `Remove ${second}` }).waitFor({ state: 'detached' });
  await ready();

  await page.keyboard.press('Escape');
  await field.waitFor({ state: 'detached' });
  await cableMenu.waitFor();
  await page.keyboard.press('Escape');
  await cableMenu.waitFor({ state: 'detached' });

  // On the next cable, what was used last is offered first.
  await page.locator('.rack2d-plug[data-cable-id="desk-cable-2"][data-side="to"]').first().click();
  await page.keyboard.press('s');
  await ready();
  assert.equal(await offered.first().innerText(), second);
});
