// What the capture knows about the app it films: how it names a jack, where its things are and which of its controls a
// shot's set-up works.
import type { Locator, Page } from 'playwright-core';
import { scoped } from '../../../src/model/desk/ends.ts';
import type { JackName } from '../shot.ts';

/** How the app names a jack: its module and the jack, with nothing readable between them. */
export function jackKey(name: JackName) {
  const [, thing, instance, port] = /^(?:([^/]+)\/)?([^.]+)\.(.+)$/.exec(name)!;
  return `${thing ? scoped(thing, instance!) : instance}\u0000${port}`;
}

/** A jack of the 3D picture: in pixels of the page, null while out of it, and in the millimetres of the room. */
export const jackOf = (page: Page, name: JackName) =>
  page.evaluate(key => {
    const found = window
      .__stellwerkTest!.studio()
      .jacks()
      .find(jack => jack.key === key);
    return found && { at: found.at, world: found.world };
  }, jackKey(name));

export const moduleAt = (page: Page, instance: string) =>
  page.evaluate(id => window.__stellwerkTest!.studio().place('module', id), instance);

const CONTROLS = {
  menu: page => page.locator('[aria-label="Menu"]'),
  'new desk': page => page.getByText('New desk…'),
  skiff: page => page.getByText('Skiff', { exact: true }),
  '84 HP': page => page.getByRole('button', { name: '84 HP' }),
  'one row more': page => page.locator('[aria-label="One row more"]'),
  Doepfer: page => page.getByText('Doepfer', { exact: true }),
} satisfies Record<string, (page: Page) => Locator>;

export type Control = keyof typeof CONTROLS;

export const controlIn = (page: Page, control: Control) => CONTROLS[control](page);
