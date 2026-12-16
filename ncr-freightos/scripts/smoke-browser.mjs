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

async function assertNoHorizontalOverflow(page, label) {
  const { scrollWidth, clientWidth } = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth,
  }));
  assert.ok(
    scrollWidth <= clientWidth + 1,
    `Horizontal overflow on ${label}: scrollWidth=${scrollWidth} clientWidth=${clientWidth}`
  );
}

async function run() {
  const browser = await launchBrowser();
  const pageErrors = [];
  try {
    // 1. Mobile unauthenticated public, tracking & redirect checks
    const mobileCtx = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const mobilePage = await mobileCtx.newPage();
    mobilePage.on('pageerror', (err) => pageErrors.push(err.message));

    await mobilePage.goto(`${BASE_URL}/`, { waitUntil: 'networkidle' });
    await assert.doesNotReject(() => mobilePage.getByRole('heading', { level: 1 }).waitFor());
    await assertNoHorizontalOverflow(mobilePage, '390px /');
    await mobilePage.getByRole('button', { name: /Open navigation menu/i }).click();
    await mobilePage.getByRole('button', { name: /Close navigation menu/i }).click();

    await mobilePage.setViewportSize({ width: 320, height: 568 });
    await assertNoHorizontalOverflow(mobilePage, '320px /');
    await mobilePage.setViewportSize({ width: 390, height: 844 });

    await mobilePage.goto(`${BASE_URL}/track`, { waitUntil: 'networkidle' });
    await assertNoHorizontalOverflow(mobilePage, '390px /track');
    await mobilePage.getByPlaceholder(/GTA\/26-27/i).fill('GTA/26-27/0001');
    await mobilePage.getByRole('button', { name: /Track Consignment/i }).click();
    await mobilePage.getByText('GTA/26-27/0001').waitFor({ state: 'visible' });

    await mobilePage.goto(`${BASE_URL}/admin/dispatch`, { waitUntil: 'networkidle' });
    await mobilePage.getByRole('heading', { name: 'Portal Login' }).waitFor({ state: 'visible' });

    const unauthorized = await mobileCtx.request.get(`${BASE_URL}/api/trips`);
    assert.equal(unauthorized.status(), 401);

    const healthRes = await mobileCtx.request.get(`${BASE_URL}/api/health`);
    assert.equal(healthRes.status(), 200, 'Expected 200 for /api/health');
    const healthJson = await healthRes.json();
    assert.equal(healthJson.ok, true);

    // PWA manifest, service worker & PNG icons
    for (const asset of [
      '/manifest.json',
      '/sw.js',
      '/icons/icon-192.png',
      '/icons/icon-512.png',
      '/icons/icon-512-maskable.png',
    ]) {
      const assetRes = await mobileCtx.request.get(`${BASE_URL}${asset}`);
      assert.equal(assetRes.status(), 200, `Expected 200 for PWA asset ${asset}`);
      if (asset === '/sw.js') {
        assert.ok(
          (assetRes.headers()['cache-control'] || '').includes('no-cache'),
          'Expected no-cache header on /sw.js'
        );
      }
    }

    // Driver POD mobile link rendering
    await mobilePage.goto(
      `${BASE_URL}/driver/trip/33333333-3333-4333-8333-333333333302?token=drv-token-0002`,
      { waitUntil: 'networkidle' }
    );
    await mobilePage.getByText('GTA/26-27/0002').first().waitFor({ state: 'visible' });
    await assertNoHorizontalOverflow(mobilePage, '390px /driver/trip');
    await mobileCtx.close();

    // 1b. Client mobile overflow check at 320px/390px
    const clientMobileCtx = await browser.newContext({ viewport: { width: 320, height: 568 } });
    const clientMobilePage = await clientMobileCtx.newPage();
    clientMobilePage.on('pageerror', (err) => pageErrors.push(err.message));
    const clientMobileLogin = await clientMobileCtx.request.post(`${BASE_URL}/api/auth/login`, {
      headers: { Origin: BASE_URL },
      data: { email: 'client@apexauto.in', password: 'Client@123', portalRole: 'client' },
    });
    assert.equal(clientMobileLogin.status(), 200);
    for (const route of ['/client/shipments', '/client/invoices', '/client/recurring']) {
      await clientMobilePage.goto(`${BASE_URL}${route}`, { waitUntil: 'networkidle' });
      await assertNoHorizontalOverflow(clientMobilePage, `320px ${route}`);
    }
    await clientMobileCtx.close();

    // 2. Desktop Client login, booking/invoices & admin boundary check
    const clientCtx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const clientPage = await clientCtx.newPage();
    clientPage.on('pageerror', (err) => pageErrors.push(err.message));
    const clientLogin = await clientCtx.request.post(`${BASE_URL}/api/auth/login`, {
      headers: { Origin: BASE_URL },
      data: {
        email: 'client@apexauto.in',
        password: 'Client@123',
        portalRole: 'client',
      },
    });
    assert.equal(clientLogin.status(), 200, 'Client login failed in browser smoke');
    await clientPage.goto(`${BASE_URL}/client/book`, { waitUntil: 'networkidle' });
    await clientPage.getByRole('heading', { level: 1 }).waitFor({ state: 'visible' });
    await clientPage.goto(`${BASE_URL}/client/recurring`, { waitUntil: 'networkidle' });
    await clientPage.getByRole('heading', { level: 1 }).waitFor({ state: 'visible' });
    await clientPage.goto(`${BASE_URL}/client/shipments`, { waitUntil: 'networkidle' });
    await clientPage.getByRole('heading', { level: 1 }).waitFor({ state: 'visible' });
    await clientPage.goto(`${BASE_URL}/client/account`, { waitUntil: 'networkidle' });
    await clientPage.getByRole('heading', { name: /Saved Pickup Locations/i }).waitFor({ state: 'visible' });
    await clientPage.goto(`${BASE_URL}/client/invoices`, { waitUntil: 'networkidle' });
    await clientPage.getByRole('heading', { level: 1 }).waitFor({ state: 'visible' });
    await clientPage.goto(`${BASE_URL}/admin/dispatch`, { waitUntil: 'networkidle' });
    await clientPage.getByRole('heading', { name: 'Portal Login' }).waitFor({ state: 'visible' });
    await clientCtx.close();

    // 3. Desktop Admin login, dispatch, users, audit & notifications smoke
    const adminCtx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const adminPage = await adminCtx.newPage();
    adminPage.on('pageerror', (err) => pageErrors.push(err.message));
    const adminLogin = await adminCtx.request.post(`${BASE_URL}/api/auth/login`, {
      headers: { Origin: BASE_URL },
      data: {
        email: 'admin@ncrfreightos.in',
        password: 'Admin@123',
        portalRole: 'admin',
      },
    });
    assert.equal(adminLogin.status(), 200, 'Admin login failed in browser smoke');
    for (const route of ['/admin/dispatch', '/admin/users', '/admin/audit', '/admin/notifications']) {
      await adminPage.goto(`${BASE_URL}${route}`, { waitUntil: 'networkidle' });
      await adminPage.getByRole('heading', { level: 1 }).waitFor({ state: 'visible' });
    }
    await adminCtx.close();

    assert.equal(pageErrors.length, 0, `Uncaught page errors: ${pageErrors.join('; ')}`);
    console.log('NCR FreightOS browser smoke checks passed.');
  } finally {
    await browser.close();
  }
}

run().catch((error) => {
  console.error(error);
  process.exit(1);
});
