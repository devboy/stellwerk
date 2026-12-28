import { endsAt } from '../../smoke/hand.ts';
import type { Walk } from '../walk.ts';

/** Every way out of the welcome but the one the main paths take. */
export const firstVisit: Walk = {
  about: 'First visit',
  async walk({ visit, check }) {
    const visitor = await visit({ greeted: false }),
      { page, hand, reload } = visitor,
      card = page.getByRole('complementary', { name: 'Welcome' });
    await card.waitFor();
    await visitor.keep('landed');
    check(
      (await page.getByTestId('rack-menu').innerText()).startsWith('Night Shift'),
      'a new visitor finds Night Shift',
    );

    const { lines } = await hand.report(),
      jacks = await hand.jacks(),
      device = jacks.filter(({ thing }) => thing === 'tr-1000');
    check(
      lines.filter(line => device.some(({ world }) => endsAt(line, world))).length === 2,
      'two cables lead to the TR-1000',
    );
    const box = (await card.boundingBox())!;
    const under = jacks.filter(
      ({ thing, at }) =>
        at &&
        thing !== 'speakers' &&
        at.x > box.x &&
        at.x < box.x + box.width &&
        at.y > box.y &&
        at.y < box.y + box.height,
    );
    check(!under.length, 'the welcome covers no jack', under);

    await page.keyboard.press('Escape');
    await card.waitFor({ state: 'detached' });
    await reload();
    check(!(await card.count()), 'an answered welcome stays away');

    for (const [name, leads] of [
      ['Start your own rack', 'Start the new desk'],
      ['Bring your ModularGrid rack', /CSV/],
    ] as const) {
      const other = await visit({ greeted: false });
      await other.page.getByRole('button', { name }).click();
      const there = other.page.getByText(leads).first();
      await there.waitFor({ timeout: 20_000 }).catch(() => {});
      check(await there.count(), `the choice “${name}” leads there`);
      await other.keep(name.replaceAll(' ', '-'));
      await other.close();
    }
  },
};
