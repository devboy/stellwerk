import type { Page } from 'playwright-core';

/** One picture of the page as it is now, as a PNG. */
type Grab = () => Promise<Buffer>;

/** The whole page as the browser puts it together, in the pixels of its screen. */
export async function screenshotGrab(page: Page): Promise<Grab> {
  const session = await page.context().newCDPSession(page);
  // A session of the protocol answers in the pixels of the layout unless it has been told the screen's itself.
  await session.send('Emulation.setDeviceMetricsOverride', {
    ...page.viewportSize()!,
    deviceScaleFactor: await page.evaluate(() => window.devicePixelRatio),
    mobile: false,
  });
  return async () => {
    const { data } = await session.send('Page.captureScreenshot', { format: 'png', optimizeForSpeed: true });
    return Buffer.from(data, 'base64');
  };
}
