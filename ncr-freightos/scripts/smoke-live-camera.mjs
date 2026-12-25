import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { chromium } from 'playwright-core';
import { createClient } from '@supabase/supabase-js';

const BASE_URL = process.env.TEST_BASE_URL || 'https://gta-gray-zeta.vercel.app';
const RUN_ID = `${Date.now().toString(36)}-${crypto.randomBytes(2).toString('hex')}`;

async function launchBrowserWithFakeCamera() {
  const args = [
    '--use-fake-device-for-media-stream',
    '--use-fake-ui-for-media-stream',
  ];
  for (const channel of ['chrome', 'msedge']) {
    try {
      return await chromium.launch({ channel, headless: true, args });
    } catch {
      // Try next browser channel
    }
  }
  return await chromium.launch({ headless: true, args });
}

async function run() {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() || '';
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() || '';
  if (!supabaseUrl || !serviceKey) {
    throw new Error('NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required.');
  }

  const sb = createClient(supabaseUrl, serviceKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  const clientId = crypto.randomUUID();
  const tripId = crypto.randomUUID();
  const finId = crypto.randomUUID();
  const driverToken = crypto.randomBytes(8).toString('hex');
  const lrNumber = `GTA/E2E/${RUN_ID.toUpperCase()}`;
  const gstinDigits = String(Math.floor(1000 + Math.random() * 9000));
  const today = new Date().toISOString().slice(0, 10);

  let browser;
  try {
    const { error: clientErr } = await sb.from('clients').insert({
      id: clientId,
      company_name: `E2E Camera Co ${RUN_ID}`,
      gstin: `09AABCC${gstinDigits}F1Z9`,
      state_code: '09',
      industrial_hub: 'Noida Sector 63',
      billing_address: 'Plot 1, Sector 63, Noida',
      dispatch_contact: 'E2E Contact',
      dispatch_whatsapp: '+919811000001',
      accounts_email: `e2e-cam-${RUN_ID}@test.invalid`,
      payment_terms: '80% Advance / 20% POD',
      credit_days: 7,
      is_rcm_applicable: true,
    });
    if (clientErr) throw new Error(`Client seed failed: ${clientErr.message}`);

    const { error: tripErr } = await sb.from('trips').insert({
      id: tripId,
      lr_number: lrNumber,
      trip_date: today,
      client_id: clientId,
      driver_name: 'E2E Camera Driver',
      driver_phone: '+919811000002',
      driver_token: driverToken,
      origin_hub: 'Noida Sector 63',
      destination_hub: 'Jaipur',
      kyc_checklist: {},
      kyc_complete: false,
      pod_status: 'Booked',
      pod_otp_code: '123456',
      pod_otp_attempts: 0,
      detention_free_hours: 24,
    });
    if (tripErr) throw new Error(`Trip seed failed: ${tripErr.message}`);

    const { error: finErr } = await sb.from('financials').insert({
      id: finId,
      trip_id: tripId,
      invoice_no: `INV/E2E/${RUN_ID.toUpperCase()}`,
      invoice_date: today,
      due_date: today,
      client_freight: 10000,
      truck_hire: 8500,
    });
    if (finErr) throw new Error(`Financials seed failed: ${finErr.message}`);

    browser = await launchBrowserWithFakeCamera();
    const context = await browser.newContext({
      viewport: { width: 390, height: 844 },
      permissions: ['camera'],
    });
    const page = await context.newPage();
    const pageErrors = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    // 1. Public & PWA sanity on production URL
    await page.goto(`${BASE_URL}/`, { waitUntil: 'networkidle' });
    await page.getByRole('heading', { level: 1 }).waitFor({ state: 'visible' });
    const swRes = await context.request.get(`${BASE_URL}/sw.js`);
    assert.equal(swRes.status(), 200);

    // 2. Driver PWA + LiveCameraModal flow
    await page.goto(
      `${BASE_URL}/driver/trip/${tripId}?token=${encodeURIComponent(driverToken)}`,
      { waitUntil: 'networkidle' }
    );
    await page.getByText(lrNumber).first().waitFor({ state: 'visible' });

    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1
    );
    assert.equal(overflow, false, 'Expected zero horizontal overflow on 390px Driver PWA');

    // Confirm no file input exists on POD steps (anti-fabrication)
    const fileInputCount = await page.locator('input[type="file"]').count();
    assert.equal(fileInputCount, 0, 'Driver PWA must NOT expose <input type="file">');

    // Switch to Photos tab and trigger LiveCameraModal on Step 1
    await page.getByRole('button', { name: /5 Photos/i }).click();
    await page.getByRole('button', { name: /1\. Empty Container/i }).click();
    const dialog = page.getByRole('dialog', { name: /Live In-App Camera/i });
    await dialog.waitFor({ state: 'visible' });

    // Wait briefly for fake video stream frames, capture live photo, then Use Photo
    const captureBtn = dialog.getByRole('button', { name: 'Capture Live Photo', exact: true });
    await captureBtn.waitFor({ state: 'visible' });
    await page.waitForFunction(() => {
      const dlg = document.querySelector('[role="dialog"]');
      const btn = dlg && [...dlg.querySelectorAll('button')].find((b) =>
        b.textContent?.trim() === 'Capture Live Photo'
      );
      return Boolean(btn && !btn.hasAttribute('disabled'));
    });
    await captureBtn.click();

    const usePhotoBtn = dialog.getByRole('button', { name: 'Use Photo', exact: true });
    await usePhotoBtn.waitFor({ state: 'visible' });
    await usePhotoBtn.click();

    await page.getByText(/PHOTO SAVED/i).first().waitFor({ state: 'visible', timeout: 20000 });
    assert.equal(pageErrors.length, 0, `Unexpected page errors: ${pageErrors.join(' | ')}`);
    console.log(`✓ Production smoke & LiveCameraModal verified on ${BASE_URL}`);
  } finally {
    if (browser) await browser.close().catch(() => {});
    const { data: files } = await sb.storage.from('pod-photos').list(`trips/${tripId}`);
    if (files?.length) {
      await sb.storage
        .from('pod-photos')
        .remove(files.map((f) => `trips/${tripId}/${f.name}`))
        .catch(() => {});
    }
    await sb.from('trips').delete().eq('id', tripId);
    await sb.from('clients').delete().eq('id', clientId);
  }
}

run().catch((err) => {
  console.error('PRODUCTION SMOKE & LIVE-CAMERA FAILED:', err);
  process.exit(1);
});
