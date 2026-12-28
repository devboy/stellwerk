// A screen reader is told of a desk where no rack is in view, and of the rack where one is.
import type { Page } from 'playwright-core';
import { studio } from '../app.ts';
import { startSmallServer } from '../builtServer.ts';
import { scenario } from '../scenario.ts';

async function named(page: Page, what: { main: string; flat: string; three: string; setting: string }) {
  await page.getByRole('main', { name: what.main, exact: true }).waitFor();
  await page.keyboard.press('v');
  await page.getByRole('region', { name: what.flat, exact: true }).waitFor();
  await page.keyboard.press('v');
  await page.getByRole('region', { name: what.three, exact: true }).waitFor();
  await page.getByRole('button', { name: 'Display' }).click();
  await page.getByRole('switch', { name: what.setting, exact: true }).waitFor();
  await page.keyboard.press('Escape');
}

scenario('pointer: the picture is named after what is in it', startSmallServer, async (server, newProfile) => {
  // As little as can be drawn: the names are what counts.
  const { page } = await newProfile(
      { sharpness3D: 'lighter', cables: 'none' },
      { viewport: { width: 800, height: 600 } },
    ),
    app = studio(page);
  await page.goto(server.url);
  await app.seeIn3D();
  await named(page, {
    main: 'Rack',
    flat: 'Rack from the front',
    three: 'Rack in 3D',
    setting: 'Studio around the rack',
  });

  await page.getByTestId('project-menu').getByRole('button').click();
  await page.getByRole('menuitem', { name: 'New desk…' }).click();
  await page.getByTestId('planning-new').getByText('Without a rack').click();
  await page.getByRole('button', { name: 'Start the new desk' }).click();
  await page.locator('[data-testid=desk-name]').waitFor();
  await named(page, {
    main: 'Desk',
    flat: 'Desk from the front',
    three: 'Desk in 3D',
    setting: 'Studio around the desk',
  });
});
