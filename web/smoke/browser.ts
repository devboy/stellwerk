// The browsers a check runs in.
import { chromium, firefox, webkit } from 'playwright-core';

/** GitHub's Macs have a graphics chip; its other runners have none. */
export const HAS_CHIP = process.platform === 'darwin';
/**
 * With a chip a test in 3D takes seconds instead of minutes. `SOFTWARE=1` draws as a runner does all the same, where the
 * app finds the computer slow. On Linux with an X server (`xvfb-run`) Mesa does it, more than twice as fast as Chrome's
 * own SwiftShader, which is the way elsewhere.
 */
const onX = process.platform === 'linux' && !!process.env.DISPLAY;
const SOFTWARE = onX ? ['--use-angle=gl'] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'];
const DRAWN_BY = HAS_CHIP && !process.env.SOFTWARE ? ['--use-angle=metal', '--enable-gpu'] : SOFTWARE;

/** `only chip` runs nowhere else, as it takes minutes in software. */
export type Graphics = 'any' | 'only chip';

export const openChrome = (...more: string[]) =>
  chromium.launch({
    channel: 'chrome',
    executablePath: process.env.CHROME,
    headless: !onX,
    args: [...DRAWN_BY, '--ignore-gpu-blocklist', ...more],
  });

/** The engines of Firefox and Safari, as Playwright builds them: `npx playwright-core install firefox webkit`. */
export const OTHERS = { firefox, webkit };
export type Other = keyof typeof OTHERS;
