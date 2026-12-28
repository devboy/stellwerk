// A named desk in a narrow window: the name gives way, never the way to more and to the menu.
import assert from 'node:assert/strict';
import type { Locator } from 'playwright-core';
import { studio } from '../app.ts';
import { startServer } from '../builtServer.ts';
import { FLAT } from '../profile.ts';
import { scenario } from '../scenario.ts';

scenario('pointer: the bar of a named desk in a narrow window', startServer, async (server, newProfile) => {
  const profile = await newProfile(FLAT),
    { page } = profile,
    app = studio(page);
  await page.goto(server.url);
  await app.see2D();
  await page.keyboard.press('Shift+A');
  await page
    .getByTestId('desk-choice')
    .getByRole('button', { name: /^Blackbox/ })
    .click();
  await app.saved(/^Added the Blackbox/);

  const bar = page.locator('header.top-left'),
    menu = bar.getByTestId('project-menu').getByRole('button'),
    plus = bar.getByRole('button', { name: 'Add gear or a rack' }),
    title = bar.getByTestId('desk-title').getByRole('button'),
    field = page.getByRole('textbox', { name: 'Name of the desk' });

  /** The pointer goes to the middle of it, so the whole of it has to be in the window, with nothing lying over it. */
  const clickInWindow = async (button: Locator) => {
    const { x, y, width, height } = (await button.boundingBox())!,
      window = page.viewportSize()!;
    assert.ok(
      x >= 0 && x + width <= window.width,
      `${await button.getAttribute('aria-label')} reaches ${x + width} px in a window ${window.width} px wide`,
    );
    await page.mouse.click(x + width / 2, y + height / 2);
  };
  const opens = async (button: Locator) => {
    await clickInWindow(button);
    await page.getByRole('menu').waitFor({ timeout: 5000 });
    const { x, width } = (await page.getByRole('menu').boundingBox())!;
    assert.ok(x >= 0 && x + width <= page.viewportSize()!.width, `its menu reaches ${x + width} px`);
    await page.keyboard.press('Escape');
    await page.getByRole('menu').waitFor({ state: 'detached' });
  };
  const atEveryWidth = async (...buttons: Locator[]) => {
    for (const width of [660, 455, 390, 320]) {
      await page.setViewportSize({ width, height: 800 });
      for (const button of buttons) await opens(button);
      await clickInWindow(plus);
      await page.getByTestId('desk-choice').waitFor({ timeout: 5000 });
      await page.keyboard.press('Escape');
      await page.getByTestId('desk-choice').waitFor({ state: 'detached' });
    }
    await page.setViewportSize({ width: 900, height: 640 });
  };

  await atEveryWidth(menu);
  for (const [command, name] of [
    ['Name this desk', 'Live set'],
    ['Rename', 'The long evening set in the back room'],
  ]) {
    if (command === 'Rename') {
      await title.click();
      await page.getByRole('menuitem', { name: command }).click();
    } else {
      await page.keyboard.press('ControlOrMeta+k');
      await page.keyboard.type(command!);
      await page.keyboard.press('Enter');
    }
    await field.fill(name!);
    await page.keyboard.press('Enter');
    await bar.locator('[data-testid=desk-title] .rack-name', { hasText: name! }).waitFor();
    await atEveryWidth(menu, title, bar.getByTestId('rack-menu').getByRole('button'));
  }
});
