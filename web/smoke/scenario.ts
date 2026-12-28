// Runs one scenario in Chrome. What went wrong on any page fails it, and a failure leaves a picture and the console of each.
import { mkdir, writeFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
import { join, resolve } from 'node:path';
import test from 'node:test';
import { chromium, type BrowserContextOptions } from 'playwright-core';
import { openProfile, type Profile } from './profile.ts';

/**
 * 3D is drawn in software everywhere, so that a computer with a graphics chip goes the same way as a runner. On Linux
 * with an X server (`xvfb-run`) Mesa does it, more than twice as fast as Chrome's own SwiftShader, which is the way elsewhere.
 */
const onX = process.platform === 'linux' && !!process.env.DISPLAY;
const SOFTWARE_3D = onX ? ['--use-angle=gl'] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'];

export const ROOT = resolve(import.meta.dirname, '../..');
const ARTIFACTS = join(ROOT, 'build/smoke');

export type Served = { url: string; close(): Promise<void> };

export function scenario<Site extends Served>(
  name: string,
  serve: () => Promise<Site>,
  run: (
    site: Site,
    newProfile: (preferences?: Record<string, unknown>, device?: BrowserContextOptions) => Promise<Profile>,
  ) => Promise<void>,
  /** `chip` draws with the computer's graphics chip, for what takes too long in software; a runner has none. */
  graphics: 'software' | 'chip' = 'software',
) {
  // Only against a hang: every wait inside has its own end.
  test(name, { timeout: 900_000 }, async () => {
    const site = await serve(),
      profiles: Profile[] = [];
    const browser = await chromium.launch({
      channel: 'chrome',
      executablePath: process.env.CHROME,
      headless: !onX,
      args: [...(graphics === 'chip' ? ['--enable-gpu'] : SOFTWARE_3D), '--ignore-gpu-blocklist'],
    });
    try {
      await run(site, async (preferences, device) => {
        const profile = await openProfile(browser, new URL(site.url).origin, preferences, device);
        profiles.push(profile);
        return profile;
      });
      assert.deepEqual(
        profiles.flatMap(({ problems }) => problems),
        [],
      );
    } catch (error) {
      await keepEvidence(name, profiles);
      throw error;
    } finally {
      await browser.close();
      await site.close();
    }
  });
}

/** The files bear the name of the scenario, without what GitHub refuses in the name of a file it keeps. */
async function keepEvidence(name: string, profiles: readonly Profile[]) {
  await mkdir(ARTIFACTS, { recursive: true });
  await Promise.all(
    profiles.map(async ({ page, console, problems }, index) => {
      const file = join(ARTIFACTS, `${name.replaceAll(/[^\p{L}\p{N}]+/gu, '-')}-${index + 1}`);
      await writeFile(`${file}.log`, [...console, ...problems].join('\n'));
      // A page that hangs must not hide the failure that led here.
      await page.screenshot({ path: `${file}.png`, timeout: 30_000 }).catch(() => {});
    }),
  );
}
