// Runs one scenario in Chrome. What went wrong on any page fails it, and a failure leaves a picture and the console of each.
import { mkdir, writeFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
import { join, resolve } from 'node:path';
import test from 'node:test';
import type { BrowserContextOptions } from 'playwright-core';
import { type Graphics, HAS_CHIP, openChrome } from './browser.ts';
import { openProfile, type Profile } from './profile.ts';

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
  graphics: Graphics = 'software',
) {
  // Only against a hang: every wait inside has its own end.
  const skip = graphics === 'only chip' && !HAS_CHIP && 'it takes minutes without a graphics chip';
  test(name, { timeout: 900_000, skip }, async () => {
    const site = await serve(),
      profiles: Profile[] = [];
    const browser = await openChrome(graphics);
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
