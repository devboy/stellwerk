// What somebody finds who opens the published page, and the guide through it.
import type { Page } from 'playwright-core';

export const idsOf = (rack: { instances: { id: string }[] }) => rack.instances.map(({ id }) => id).sort();
export const devicesOn = ({ things }: { things: { gear?: string }[] }) => things.filter(({ gear }) => gear).length;

/** The patch guide opens and goes on: once it took the whole app down on a rack with nothing beside it. */
export async function followGuide(page: Page) {
  const guide = page.getByTestId('planning-guide');
  await page.keyboard.press('t');
  await guide.getByText(/^1 of /).waitFor();
  await page.keyboard.press('ArrowRight');
  await guide.getByText(/^2 of /).waitFor();
  await page.keyboard.press('Escape');
  await guide.waitFor({ state: 'detached' });
}
