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

  /** A computer found too slow for 3D after it was asked for goes back to 2D, with the offer to go on all the same. */
  async function changeTo3D() {
    const picture = page.locator('.rack3d-layer--shown [data-testid="rack3d-canvas"]'),
      anyway = page.getByRole('button', { name: 'Try 3D anyway' });
    await page.keyboard.press('v');
    await picture.or(anyway).first().waitFor();
    if (await anyway.isVisible()) await anyway.click();
    await seeIn3D();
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
    await saved(/^Moved /);
    return { from, to: await placeOf(id) };
  }

  /** The line at the bottom appears once a change is saved, and says what was done. */
  const saved = (text: RegExp) => notice.getByText(text).first().waitFor();

  /**
   * The hand is empty again. The line at the bottom says that something is saved a moment earlier, and until then a key
   * such as Undo is about what is in the hand.
   */
  const handEmptied = () => page.getByText('Put back', { exact: true }).waitFor({ state: 'hidden' });

  async function undo() {
    await handEmptied();
    await page.keyboard.press('ControlOrMeta+z');
    await saved(/^Undone:/);
  }

  async function redo() {
    await handEmptied();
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
    await saved(/^Added /);
    await handEmptied();
    await modulesOfModel(model).nth(before).waitFor();
  }

  /** Where it is seen once it stays there: the view may still be making room for something. */
  async function restingPlace(thing: Locator) {
    await thing.waitFor();
    for (let last = await thing.boundingBox(); ;) {
      await page.waitForTimeout(250);
      const now = await thing.boundingBox();
      if (now && last && Math.hypot(now.x - last.x, now.y - last.y) < 0.5)
        return { x: now.x + now.width / 2, y: now.y + now.height / 2 };
      last = now;
    }
  }

  /** Clicks a thing by its place: a ring that takes the cable never stands still, and a cable may lie over a plug. */
  async function press(thing: Locator) {
    const { x, y } = await restingPlace(thing);
    await page.mouse.move(x, y, { steps: 5 });
    await page.mouse.click(x, y);
  }
  const clickPort = (module: string, port: string) => press(flat.getByTestId(`rack-port-${module}-${port}`).first());

  /**
   * Puts the cable in hand into two jacks. The page says what is in the hand, and only then does a click mean the cable.
   */
  async function patch(from: [module: string, port: string], to: [module: string, port: string]) {
    const putBack = page.getByText('Put back', { exact: true });
    await putBack.waitFor();
    await clickPort(...from);
    await page.getByText('Click the other jack').waitFor();
    await clickPort(...to);
    await putBack.waitFor({ state: 'hidden' });
  }

  /** The uppermost plug in a jack of a module. */
  const plugAt = (module: string, port: string) =>
    flat.locator(`.rack2d-plug[data-jack-instance="${module}"][data-jack-port="${port}"]`).last();

  /** Of the flat view: the 3D view beside it, once loaded, has the same one. */
  const cableMenu = flat.getByTestId('cable-menu');

  /** Gives the cable whose menu is open a tag, by the key its menu names. The menu stays open. */
  async function tagChosenCable(tag: string) {
    await cableMenu.waitFor();
    await page.keyboard.press('s');
    await cableMenu.getByRole('combobox', { name: 'Tag' }).fill(tag);
    await page.keyboard.press('Enter');
    await cableMenu.getByRole('button', { name: `Remove ${tag}` }).waitFor();
    // The field stays open for another one.
    await page.keyboard.press('Escape');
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
    changeTo3D,
    modulesShown,
    placeOf,
    standsAt,
    moveElsewhere,
    handEmptied,
    undo,
    redo,
    addModule,
    restingPlace,
    press,
    patch,
    plugAt,
    cableMenu,
    tagChosenCable,
    gearOnDesk,
    putOnDesk,
    copyLink,
    saved,
    rack,
  };
}

export type Studio = ReturnType<typeof studio>;
