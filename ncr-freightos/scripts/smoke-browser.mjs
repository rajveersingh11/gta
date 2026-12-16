import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';

const BASE_URL = process.env.TEST_BASE_URL || 'http://127.0.0.1:3000';

async function launchBrowser() {
  const failures = [];
  for (const channel of ['chrome', 'msedge']) {
    try {
      return await chromium.launch({ channel, headless: true });
    } catch (error) {
      failures.push(
        `${channel}: ${error instanceof Error ? error.message : String(error)}`
      );
    }
  }
  try {
    return await chromium.launch({ headless: true });
  } catch (error) {
    failures.push(
      `Playwright Chromium: ${error instanceof Error ? error.message : String(error)}`
    );
  }
  throw new Error(`No supported browser is available. ${failures.join(' | ')}`);
}

async function run() {
  const browser = await launchBrowser();
  try {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const page = await context.newPage();

    await page.goto(`${BASE_URL}/`, { waitUntil: 'networkidle' });
    await assert.doesNotReject(() => page.getByRole('heading', { level: 1 }).waitFor());

    await page.goto(`${BASE_URL}/track`, { waitUntil: 'networkidle' });
    await page.getByPlaceholder(/GTA\/26-27/i).fill('GTA/26-27/0001');
    await page.getByRole('button', { name: /Track Consignment/i }).click();
    await page.getByText('GTA/26-27/0001').waitFor({ state: 'visible' });

    await page.goto(`${BASE_URL}/admin/dispatch`, { waitUntil: 'networkidle' });
    await page.getByRole('heading', { name: 'Portal Login' }).waitFor({ state: 'visible' });

    const unauthorized = await context.request.get(`${BASE_URL}/api/trips`);
    assert.equal(unauthorized.status(), 401);

    console.log('NCR FreightOS browser smoke checks passed.');
  } finally {
    await browser.close();
  }
}

run().catch((error) => {
  console.error(error);
  process.exit(1);
});
