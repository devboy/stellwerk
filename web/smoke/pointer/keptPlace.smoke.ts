// A deleted rack keeps its place on the desk: no device is added or moved there, so that nothing overlaps once it is back.
import assert from 'node:assert/strict';
import type { Locator, Page } from 'playwright-core';
import { studio } from '../app.ts';
import { startServer } from '../builtServer.ts';
import { FLAT } from '../profile.ts';
import { scenario } from '../scenario.ts';

type Box = { x: number; y: number; width: number; height: number };
const middle = ({ x, y, width, height }: Box) => ({ x: x + width / 2, y: y + height / 2 });
const overlap = (a: Box, b: Box) =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

function around(boxes: Box[]): Box {
  const x = Math.min(...boxes.map(box => box.x)),
    y = Math.min(...boxes.map(box => box.y));
  return {
    x,
    y,
    width: Math.max(...boxes.map(box => box.x + box.width)) - x,
    height: Math.max(...boxes.map(box => box.y + box.height)) - y,
  };
}

/** What the rows of the one rack take of the picture. */
async function rackBox(page: Page): Promise<Box> {
  const rows = page.locator('[data-testid=rack2d] [data-testid^="rack-row-"]');
  // The view may still be making room for what has come.
  await studio(page).restingPlace(rows.first());
  return around(await Promise.all((await rows.all()).map(async row => (await row.boundingBox())!)));
}

scenario('pointer: a deleted rack keeps its place on the desk', startServer, async (server, newProfile) => {
  const { page } = await newProfile(FLAT),
    app = studio(page),
    gear = app.gearOnDesk();
  const add = async (choice: RegExp) => {
    await page.locator('header').getByRole('button', { name: 'Add gear or a rack' }).click();
    await page.getByTestId('desk-choice').getByRole('button', { name: choice }).first().click();
  };
  const boxOf = async (thing: Locator) => {
    await app.restingPlace(thing);
    return (await thing.boundingBox())!;
  };
  const deleteRack = async () => {
    await page.getByTestId('rack-menu').getByRole('button').click();
    await page.getByRole('menuitem', { name: 'Delete…' }).click();
    await page.getByRole('button', { name: 'Delete', exact: true }).filter({ hasText: 'Delete' }).click();
    await app.saved(/Its desk stays/);
  };
  const bringBack = async () => {
    await page.keyboard.press('b');
    const sheet = page.getByTestId('planning-racks');
    await sheet.getByText('1 deleted, can be brought back').click();
    await sheet.getByRole('button', { name: /Bring back/ }).click();
    await sheet.getByText('1 deleted, can be brought back').waitFor({ state: 'detached' });
    await page.keyboard.press('Escape');
  };
  /** All boxes are taken in one frame, so that a view still moving cannot make two things meet that never do. */
  const overlapping = async () => {
    await rackBox(page);
    for (const device of await gear.all()) await app.restingPlace(device);
    const { rows, devices } = await page.getByTestId('rack2d').evaluate(flat => {
      const boxes = (selector: string) =>
        [...flat.querySelectorAll(selector)].map(element => element.getBoundingClientRect().toJSON() as Box);
      return { rows: boxes('[data-testid^="rack-row-"]'), devices: boxes('[data-thing-kind="gear"]') };
    });
    const rack = around(rows);
    return devices.filter(device => overlap(rack, device)).length;
  };

  await page.goto(server.url);
  await app.see2D();
  await page.getByTestId('project-menu').getByRole('button').click();
  await page.getByRole('menuitem', { name: 'New desk…' }).click();
  await page.getByTestId('planning-new').getByText('Without a rack').click();
  await page.getByRole('button', { name: 'Start the new desk' }).click();
  await page.locator('[data-testid=desk-name]').waitFor();
  await add(/^Blackbox/);
  await app.saved(/^Added the Blackbox/);
  // The rack lands to the right of the device, which is where the next device would go.
  await add(/^New rack/);
  await page.getByRole('button', { name: 'Put it on the desk' }).click();
  await page.locator('[data-testid=rack-menu] .rack-name').waitFor();

  await deleteRack();
  await add(/^TR-1000/);
  await app.saved(/^Added the TR-1000/);
  await bringBack();
  assert.equal(await overlapping(), 0, 'an added device stands where the rack is');

  // Where the rack stands, as seen from the first device, is where the other one is dragged once the rack is gone.
  const first = gear.first(),
    other = gear.nth(1),
    base = await boxOf(first),
    rack = middle(await rackBox(page)),
    offset = { x: (rack.x - middle(base).x) / base.width, y: (rack.y - middle(base).y) / base.width };
  await deleteRack();
  await page.keyboard.press('Escape');
  const at = middle(await boxOf(other));
  await page.mouse.click(at.x, at.y);
  const grip = await app.restingPlace(page.getByTestId('rack2d').getByRole('button', { name: 'Move', exact: true })),
    now = await boxOf(first),
    stands = middle(await boxOf(other)),
    wanted = { x: middle(now).x + offset.x * now.width, y: middle(now).y + offset.y * now.width };
  await page.mouse.move(grip.x, grip.y);
  await page.mouse.down();
  await page.mouse.move(grip.x + wanted.x - stands.x, grip.y + wanted.y - stands.y, { steps: 6 });
  await page.mouse.up();
  await page
    .getByText(/^That place is kept for .+, which is deleted/)
    .first()
    .waitFor();
  await page.keyboard.press('Escape');
  await bringBack();
  assert.equal(await overlapping(), 0, 'a moved device stands where the rack is');
});
