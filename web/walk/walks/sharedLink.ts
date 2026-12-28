import type { Walk } from '../walk.ts';

/** A look at somebody's link stays a look, whatever one tries there. */
export const sharedLink: Walk = {
  about: 'Looking at a shared link',
  async walk({ visit, check }) {
    const owner = await visit({ hash: '#example=vile-tensor' }),
      link = new URL(await owner.app.copyLink());
    await owner.close();
    for (const [what, key] of [
      ['the patch', 'p'],
      ['space and power', 'w'],
      ['the signal flow', 'x'],
      ['the search', 'ControlOrMeta+k'],
      ['adding a module', 'a'],
      ['sharing', 'u'],
    ] as const) {
      const guest = await visit({ hash: link.hash });
      await guest.page.keyboard.press(key);
      const refused = guest.page.getByText('Make it yours first').first();
      await refused.waitFor({ timeout: 10_000 }).catch(() => {});
      check(await refused.count(), `in a shared link ${what} asks to make it one’s own first`);
      check(!(await guest.words()).includes('Night Shift'), `in a shared link ${what} shows nothing of one’s own`);
      check(
        await guest.page.getByTestId('rack-menu').getByText('Link', { exact: true }).count(),
        `the look at a shared link stays after ${what}`,
      );
      await guest.close();
    }
  },
};
