// What a user does with the app, and what of it can be seen on the page.
import type { Locator, Page } from 'playwright-core';

export type Place = { rowId: string; xHp: number };
/** Every module with where it stands, and how many cables join them: what makes two racks the same. */
export type Rack = { modules: string[]; cables: number };

export function studio(page: Page) {
  const flat = page.getByTestId('rack2d');
  const module = (id: string) => flat.locator(`.rack2d-module[data-instance-id="${id}"]`);
  const notice = page.locator('.notice-place');

  /** The start screen gives way with the first picture. It also does when 3D fails, so the picture has to be there too. */
  async function seeIn3D() {
    await page.locator('#start').waitFor({ state: 'detached' });
    await page.locator('.rack3d-layer--shown [data-testid="rack3d-canvas"]').waitFor();
  }

  const see2D = () => flat.locator('.rack2d-module').first().waitFor();

  /**
   * What the page fetches by itself once it is there has come: the 3D view with its workers, and the parts fetched
   * ahead. A reload before that would break a download off.
   */
  async function seeAllLoaded() {
    await page.locator('.rack3d-layer[data-ready]').waitFor({ state: 'attached' });
    await page.locator('html[data-parts-at-hand]').waitFor({ state: 'attached' });
  }

  /** The rack a link carries replaces one's own a moment after the page is there, and says so before its name. */
  async function seeLinkedRack() {
    await page.getByTestId('rack-menu').getByText('Link', { exact: true }).waitFor();
    await see2D();
  }

  async function changeTo2D() {
    await page.keyboard.press('v');
    await see2D();
  }

  const modulesShown = async () =>
    (
      await flat
        .locator('.rack2d-module')
        .evaluateAll(shown => shown.map(element => element.getAttribute('data-instance-id')!))
    ).sort();

  async function placeOf(id: string): Promise<Place> {
    const shown = module(id);
    return { rowId: (await shown.getAttribute('data-row-id'))!, xHp: Number(await shown.getAttribute('data-x-hp')) };
  }

  const standsAt = (id: string, { rowId, xHp }: Place) =>
    flat.locator(`.rack2d-module[data-instance-id="${id}"][data-row-id="${rowId}"][data-x-hp="${xHp}"]`).waitFor();

  /** Picks the module up by its grip and puts it down, with the pointer, in the free stretch furthest from where it was. */
  async function moveElsewhere(id: string) {
    const from = await placeOf(id),
      start = (await module(id).boundingBox())!;
    await module(id).locator('.rack2d-title-strip').click();
    await flat.getByRole('button', { name: 'Pick up' }).click();
    const stretches = flat.locator('.rack2d-frame[data-kind="fitting"]');
    await stretches.first().waitFor();
    const boxes = await Promise.all((await stretches.all()).map(async stretch => (await stretch.boundingBox())!));
    const away = (box: typeof start) => Math.hypot(box.x - start.x, box.y - start.y);
    const target = boxes.reduce((far, box) => (away(box) > away(far) ? box : far));
    const x = target.x + target.width / 2,
      y = target.y + target.height / 2;
    await page.mouse.move(x, y, { steps: 5 });
    await page.mouse.click(x, y);
    await saved(/./);
    return { from, to: await placeOf(id) };
  }

  /** The line at the bottom appears once a change is saved, and says what was done. */
  const saved = (text: RegExp) => notice.getByText(text).first().waitFor();

  async function undo() {
    await page.keyboard.press('ControlOrMeta+z');
    await saved(/^Undone:/);
  }

  async function redo() {
    await page.keyboard.press('Shift+ControlOrMeta+z');
    await saved(/^Redone:/);
  }

  const modulesOfModel = (model: string) =>
    flat.locator(`.rack2d-module[data-location="rack"][aria-label*="${model}"]`);

  /** Searches the library for it, takes it in hand and puts it where the rack offers room. */
  async function addModule(model: string) {
    const before = await modulesOfModel(model).count();
    await page.keyboard.press('a');
    await page.getByTestId('module-search').locator('input').fill(model);
    await page.keyboard.press('Enter');
    await flat.locator('.rack2d-module[data-held]').waitFor();
    await page.keyboard.press('Enter');
    await saved(/./);
    await modulesOfModel(model).nth(before).waitFor();
  }

  const gearOnDesk = () => flat.locator('[data-thing-kind="gear"]');

  /** Puts a device on the next free place of the desk. */
  async function putOnDesk(model: string) {
    await page.keyboard.press('Shift+A');
    await page.getByTestId('desk-choice').getByRole('button', { name: model }).click();
    await saved(new RegExp(`^Added the ${model}`));
    await gearOnDesk().waitFor();
  }

  async function copyLink() {
    await page.keyboard.press('u');
    await page.getByRole('button', { name: 'Copy link' }).click();
    await page.getByRole('button', { name: 'Copied' }).waitFor();
    const link = await page.evaluate(() => navigator.clipboard.readText());
    await page.keyboard.press('Escape');
    return link;
  }

  async function rack(): Promise<Rack> {
    const places = (modules: Locator) =>
      modules.evaluateAll(shown =>
        shown.map(
          element =>
            `${element.getAttribute('aria-label')!.split(',')[0]} ${element.getAttribute('data-row-id')} ${element.getAttribute('data-x-hp')}`,
        ),
      );
    return {
      modules: (await places(flat.locator('.rack2d-module'))).sort(),
      cables: await flat.locator('.rack2d-cable').count(),
    };
  }

  return {
    seeIn3D,
    see2D,
    seeAllLoaded,
    seeLinkedRack,
    changeTo2D,
    modulesShown,
    placeOf,
    standsAt,
    moveElsewhere,
    undo,
    redo,
    addModule,
    gearOnDesk,
    putOnDesk,
    copyLink,
    saved,
    rack,
  };
}

export type Studio = ReturnType<typeof studio>;
