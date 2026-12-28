/** What is looked at. Each scene starts from a freshly opened page, so that none depends on the one before. */
import type { Desk, Studio } from './studio.ts';

export type Scene = {
  name: string;
  desk: Desk;
  /** One of the few that every change is held against, in software; the others every night, on a Mac. */
  quick?: true;
  welcome?: true;
  size?: { width: number; height: number };
  go?(studio: Studio): Promise<void>;
};

const UHD = { width: 3840, height: 2160 };
const keys =
  (...list: string[]) =>
  (studio: Studio) =>
    studio.press(...list);
const rack = (name: string) => async (studio: Studio) => {
  await studio.page.getByRole('button', { name }).first().click();
  await studio.page.mouse.move(2, 2);
};
/** Turns the view by a drag on the floor, so that what stands near fades. */
const orbit = async ({ page }: Studio) => {
  const { width, height } = page.viewportSize()!;
  await page.mouse.move(width * 0.1, height * 0.92);
  await page.mouse.down();
  await page.mouse.move(width * 0.45, height * 0.92, { steps: 12 });
  await page.mouse.up();
  await page.mouse.move(2, 2);
};
/** A module is chosen by the keys and looked at closely. */
const focus = keys('Enter', 'f');

export const SCENES: readonly Scene[] = [
  { name: '3d-first', desk: 'first', quick: true },
  { name: '2d-first', desk: 'first', quick: true, go: keys('v') },
  { name: 'welcome', desk: 'first', welcome: true },
  { name: 'orbit-first', desk: 'first', go: orbit },
  { name: 'vile-3d', desk: 'vile', quick: true },
  { name: 'vile-3d-uhd', desk: 'vile', size: UHD },
  { name: 'vile-synths', desk: 'vile', go: rack('Vile Tensor Synths') },
  { name: 'vile-drums', desk: 'vile', go: rack('Vile Tensor Drums') },
  { name: 'vile-2d', desk: 'vile', go: keys('v') },
  { name: 'vile-orbit', desk: 'vile', go: orbit },
  { name: 'vile-focus', desk: 'vile', quick: true, go: focus },
  // Not for every change: drawn in software, the desk never comes to rest with a cable in the hand.
  { name: 'vile-cable', desk: 'vile', go: keys('c') },
  { name: 'signal-first', desk: 'first', go: keys('x') },
  { name: 'vile-signal', desk: 'vile', quick: true, go: keys('x') },
  { name: 'guide', desk: 'first', go: keys('t') },
  { name: 'patch', desk: 'first', go: keys('p') },
  { name: 'space-power', desk: 'first', go: keys('w') },
  // In the flat view: the 3D row of found modules comes to rest in one of two ways, from one visit to the next.
  { name: 'add-module', desk: 'first', go: keys('v', 'a') },
  { name: 'racks', desk: 'vile', go: keys('b') },
];
