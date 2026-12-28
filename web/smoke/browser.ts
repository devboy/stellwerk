// The browsers a check runs in.
import { chromium, firefox, webkit } from 'playwright-core';

/**
 * In software 3D is drawn the same way everywhere, so that a computer with a graphics chip goes the same way as a runner.
 * On Linux with an X server (`xvfb-run`) Mesa does it, more than twice as fast as Chrome's own SwiftShader, which is the way
 * elsewhere.
 */
const onX = process.platform === 'linux' && !!process.env.DISPLAY;
const SOFTWARE = onX ? ['--use-angle=gl'] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'];
/** GitHub's Macs have a graphics chip; its other runners have none. */
export const HAS_CHIP = process.platform === 'darwin';
const CHIP = HAS_CHIP ? ['--use-angle=metal', '--enable-gpu'] : SOFTWARE;

/** `chip` draws with the graphics chip where there is one; `only chip` runs nowhere else, as it takes minutes in software. */
export type Graphics = 'software' | 'chip' | 'only chip';

export const openChrome = (graphics: Graphics, ...more: string[]) =>
  chromium.launch({
    channel: 'chrome',
    executablePath: process.env.CHROME,
    headless: !onX,
    args: [...(graphics === 'software' ? SOFTWARE : CHIP), '--ignore-gpu-blocklist', ...more],
  });

/** The engines of Firefox and Safari, as Playwright builds them: `npx playwright-core install firefox webkit`. */
export const OTHERS = { firefox, webkit };
export type Other = keyof typeof OTHERS;
