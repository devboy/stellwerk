// What a shot's set-up works the app with before the first picture: real input, the app's time and the camera. Points
// are in pixels of the page.
import type { Page } from 'playwright-core';
import type { Point } from '../hand/path.ts';
import type { CameraKey } from '../shot.ts';
import { controlIn, moduleAt, type Control } from './app.ts';
import { stopsOf, takeCamera } from './camera.ts';

export function driverOf(page: Page, rest: (ms: number) => Promise<void>) {
  const { mouse, keyboard } = page;
  return {
    size: page.viewportSize()!,
    /** Lets the app's time pass, so that what was started can come to rest. */
    rest,

    move: ({ x, y }: Point) => mouse.move(x, y),
    click: ({ x, y }: Point) => mouse.click(x, y),
    /** A click at the pace of a hand, so that the app sees where it is before and after. */
    async press({ x, y }: Point) {
      await mouse.move(x, y);
      await rest(100);
      await mouse.down();
      await rest(80);
      await mouse.up();
      await rest(150);
    },
    wheel: (dx: number, dy: number) => mouse.wheel(dx, dy),
    key: (key: string) => keyboard.press(key),

    /** Clicks a control of the app. */
    choose: (control: Control) => controlIn(page, control).click(),

    async module(instance: string): Promise<Point> {
      const at = await moduleAt(page, instance);
      if (!at) throw new Error(`the module ${instance} is not in the picture`);
      return at;
    },

    /** Puts the camera where this key has it. */
    async look(key: CameraKey) {
      const [stop] = await stopsOf(page, [key]);
      await takeCamera(page, stop!.pose);
    },
  };
}

export type Driver = ReturnType<typeof driverOf>;
