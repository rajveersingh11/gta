import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { chromium } from 'playwright-core';

const BASE_URL = process.env.TEST_BASE_URL || 'http://127.0.0.1:3099';

async function launchBrowser() {
  const failures = [];
  for (const channel of ['chrome', 'msedge']) {
    try {
      return await chromium.launch({ channel, headless: true });
    } catch (err) {
      failures.push(`${channel}: ${err instanceof Error ? err.message : String(err)}`);
    }
  }
  try {
    return await chromium.launch({ headless: true });
  } catch (err) {
    failures.push(`Playwright Chromium: ${err instanceof Error ? err.message : String(err)}`);
  }
  throw new Error(`No supported browser is available. ${failures.join(' | ')}`);
}

function createSyntheticMp4(outPath) {
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  const res = spawnSync(
    'ffmpeg',
    [
      '-y',
      '-f',
      'lavfi',
      '-i',
      'color=c=0x24211f:s=640x360:d=1',
      '-pix_fmt',
      'yuv420p',
      '-movflags',
      '+faststart',
      outPath,
    ],
    { encoding: 'utf8' }
  );
  if (res.status !== 0 || !fs.existsSync(outPath)) {
    throw new Error(`ffmpeg synthetic MP4 creation failed: ${res.stderr}`);
  }
}

async function run() {
  console.log(`Running Playwright Media UI verification against ${BASE_URL}...`);
  const tmpDir = path.join(process.cwd(), '.data', 'tmp-media');
  const tmpMp4 = path.join(tmpDir, 'hero-test.mp4');
  const heroTarget = path.join(process.cwd(), 'public', 'videos', 'hero-dispatch-loop.mp4');
  const heroBackup = fs.existsSync(heroTarget) ? fs.readFileSync(heroTarget) : null;

  const browser = await launchBrowser();
  const pageErrors = [];

  try {
    const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const page = await context.newPage();
    page.on('pageerror', (err) => pageErrors.push(err.message));

    // 1. Unauthenticated Admin API guard check
    const unauthMedia = await context.request.get(`${BASE_URL}/api/admin/media`);
    assert.equal(unauthMedia.status(), 401, 'Expected 401 for unauthenticated /api/admin/media');
    console.log('✓ Admin Media API unauthenticated guard (401) verified');

    // 2. Public pages fallback + modal check
    await page.goto(`${BASE_URL}/`, { waitUntil: 'networkidle' });
    await page.waitForTimeout(400);
    const heroImgVisible = await page
      .locator('img[alt="2–4 Hr NCR Factory Dock Placement"]')
      .isVisible()
      .catch(() => false);
    const heroVideoVisible = await page
      .locator('video[aria-label="2–4 Hr NCR Factory Dock Placement"]')
      .isVisible()
      .catch(() => false);
    assert.ok(heroImgVisible || heroVideoVisible, 'Expected hero visual (poster or video) on /');

    await page.getByRole('button', { name: /Watch Gate SOP Demo/i }).click();
    await page.getByRole('button', { name: 'Close video modal' }).waitFor({ state: 'visible' });
    await page.getByRole('button', { name: 'Close video modal' }).click();
    console.log('✓ Homepage hero visual & SopVideoModal open/close verified');

    for (const r of ['/services', '/compliance']) {
      await page.goto(`${BASE_URL}${r}`, { waitUntil: 'networkidle' });
      const title = await page.locator('h1').textContent();
      assert.ok(title && title.length > 5, `Expected heading on ${r}`);
    }
    console.log('✓ /services and /compliance video sections rendered cleanly');

    // 3. Driver POD page bandwidth-safe collapsed <details> check
    await page.goto(
      `${BASE_URL}/driver/trip/33333333-3333-4333-8333-333333333302?token=drv-token-0002`,
      { waitUntil: 'networkidle' }
    );
    await page.getByRole('button', { name: /Capture Photos/i }).click();
    const guideDetails = page.locator('details');
    await guideDetails.waitFor({ state: 'visible' });
    const isOpenInitially = await guideDetails.evaluate((el) => el.hasAttribute('open'));
    assert.equal(isOpenInitially, false, 'Driver video guide should be collapsed initially');
    await guideDetails.locator('summary').click();
    const videoPreload = await guideDetails.locator('video').getAttribute('preload');
    assert.equal(videoPreload, 'none', 'Driver video guide must use preload="none"');
    console.log('✓ Driver POD 15s guide lazy collapsed + preload="none" verified');

    // 4. Admin login -> /admin/media upload & live playback + reduced-motion check
    const loginResp = await context.request.post(`${BASE_URL}/api/auth/login`, {
      headers: { Origin: BASE_URL },
      data: {
        email: 'admin@ncrfreightos.in',
        password: 'Admin@123',
        portalRole: 'admin',
      },
    });
    assert.equal(loginResp.status(), 200, `Admin login failed (${loginResp.status()})`);

    // Reject non-MP4 payload
    const badUpload = await context.request.post(`${BASE_URL}/api/admin/media`, {
      headers: { Origin: BASE_URL },
      multipart: {
        assetId: 'hero-dispatch',
        file: {
          name: 'bad.mp4',
          mimeType: 'video/mp4',
          buffer: Buffer.from('NOT_AN_MP4_FILE'),
        },
      },
    });
    assert.equal(badUpload.status(), 400, 'Expected 400 for invalid MP4 header');

    await page.goto(`${BASE_URL}/admin/media`, { waitUntil: 'networkidle' });
    await page.getByRole('heading', { name: /Flow Media Studio/i }).waitFor({ state: 'visible' });

    createSyntheticMp4(tmpMp4);
    const firstFileInput = page.locator('input[type="file"][accept="video/mp4"]').first();
    await firstFileInput.setInputFiles(tmpMp4);
    await page.getByText(/VIDEO READY/i).first().waitFor({ state: 'visible', timeout: 10000 });
    console.log('✓ /admin/media MP4 upload, ftyp validation & VIDEO READY status verified');

    // Verify live playback on /
    await page.goto(`${BASE_URL}/`, { waitUntil: 'networkidle' });
    const heroVideo = page.locator('video[aria-label="2–4 Hr NCR Factory Dock Placement"]');
    await heroVideo.waitFor({ state: 'visible' });
    const readyState = await heroVideo.evaluate(async (el) => {
      if (el.readyState >= 2) return el.readyState;
      await new Promise((resolve) => {
        el.addEventListener('loadeddata', resolve, { once: true });
        setTimeout(resolve, 3000);
      });
      return el.readyState;
    });
    assert.ok(readyState >= 2, `Expected video readyState >= 2, got ${readyState}`);
    console.log(`✓ Live <video> playback verified on / (readyState=${readyState})`);

    // Verify prefers-reduced-motion falls back to poster image
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.locator('img[alt="2–4 Hr NCR Factory Dock Placement"]').waitFor({ state: 'visible' });
    console.log('✓ prefers-reduced-motion poster fallback verified');
    await page.emulateMedia({ reducedMotion: 'no-preference' });

    // Revert via Studio UI button
    await page.goto(`${BASE_URL}/admin/media`, { waitUntil: 'networkidle' });
    await page.getByRole('button', { name: /Revert to Poster/i }).first().click();
    await page.waitForTimeout(400);
    assert.equal(fs.existsSync(heroTarget), false, 'Expected uploaded test MP4 to be deleted');
    console.log('✓ Revert to Poster cleanup verified');

    assert.equal(pageErrors.length, 0, `Uncaught page errors detected: ${pageErrors.join('; ')}`);
    console.log('\nALL PLAYWRIGHT MEDIA STUDIO & VIDEO UI CHECKS PASSED!');
  } finally {
    await browser.close();
    if (fs.existsSync(tmpDir)) fs.rmSync(tmpDir, { recursive: true, force: true });
    if (heroBackup !== null) {
      fs.writeFileSync(heroTarget, heroBackup);
    } else if (fs.existsSync(heroTarget)) {
      fs.unlinkSync(heroTarget);
    }
  }
}

run().catch((err) => {
  console.error('Playwright media UI verification failed:', err);
  process.exit(1);
});
