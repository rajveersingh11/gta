import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const BASE_URL = process.env.TEST_BASE_URL || 'http://127.0.0.1:3099';

async function fetchText(url, opts) {
  const res = await fetch(`${BASE_URL}${url}`, opts);
  const text = await res.text();
  return { res, text };
}

function extractCookie(res) {
  const raw = res.headers.get('set-cookie') || '';
  return raw.split(';')[0];
}

async function run() {
  console.log(`Verifying NCR FreightOS against ${BASE_URL}...`);

  const sandboxFile = path.join(process.cwd(), '.data', 'sandbox-db.json');
  const hadSandbox = fs.existsSync(sandboxFile);
  const backup = hadSandbox ? fs.readFileSync(sandboxFile, 'utf8') : null;
  if (hadSandbox) fs.unlinkSync(sandboxFile);

  try {
    // 1. Public pages + compiled Tailwind CSS check
    for (const r of ['/', '/services', '/compliance', '/track', '/contact', '/login', '/signup']) {
      const { res, text } = await fetchText(r);
      assert.equal(res.status, 200, `Expected 200 for ${r}, got ${res.status}`);
      if (r === '/') {
        const cssMatches = [
          ...text.matchAll(/href="(\/_next\/static\/[^"]+\.css[^"]*)"/g),
        ];
        assert.ok(cssMatches.length > 0, 'Expected compiled CSS link on /');
        let combinedCss = '';
        for (const m of cssMatches) {
          const cssResp = await fetchText(m[1]);
          assert.equal(cssResp.res.status, 200);
          combinedCss += cssResp.text;
        }
        assert.ok(combinedCss.length > 10000, 'Expected Tailwind CSS > 10 KB');
        assert.ok(!combinedCss.includes('@theme inline'), 'Uncompiled @theme found');
        console.log(`✓ Public website + compiled CSS verified (${combinedCss.length} bytes)`);
      }
    }

    // 2. Unauthenticated portal guards (must redirect 307 to /login)
    for (const guarded of ['/admin/dispatch', '/client/book', '/partner/loads']) {
      const res = await fetch(`${BASE_URL}${guarded}`, { redirect: 'manual' });
      assert.equal(res.status, 307, `Expected 307 redirect for ${guarded}, got ${res.status}`);
      assert.ok(
        (res.headers.get('location') || '').includes('/login'),
        `Expected redirect to /login for ${guarded}`
      );
    }
    const unauthApi = await fetchText('/api/payouts/advance', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ tripId: '33333333-3333-4333-8333-333333333302' }),
    });
    assert.equal(unauthApi.res.status, 401);
    console.log('✓ Auth Guards: Unauthenticated portals redirect to /login and APIs return 401');

    // 3. Signup as new Factory Client + access /client/book
    const clientSignup = await fetchText('/api/auth/signup', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        role: 'client',
        displayName: 'Neha Kapoor',
        email: 'neha@testfactory.in',
        phone: '+919810998877',
        password: 'Password123',
        companyName: 'Test Packaging Industries Pvt Ltd',
        gstin: '09AABCT1234F1Z9',
        industrialHub: 'Noida Sector 63',
        billingAddress: 'Plot 99, Sector 63, Noida, UP',
      }),
    });
    assert.equal(clientSignup.res.status, 201, `Client signup failed: ${clientSignup.text}`);
    const clientCookie = extractCookie(clientSignup.res);
    const clientPage = await fetchText('/client/book', {
      headers: { cookie: clientCookie },
    });
    assert.equal(clientPage.res.status, 200);
    // Client cannot access /admin/dispatch
    const crossPortal = await fetch(`${BASE_URL}/admin/dispatch`, {
      headers: { cookie: clientCookie },
      redirect: 'manual',
    });
    assert.equal(crossPortal.status, 307);
    console.log('✓ Client Signup + Role Isolation verified');

    // 4. Signup as new Truck Owner (Partner) + Add Driver + Assign to Trip
    const partnerSignup = await fetchText('/api/auth/signup', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        role: 'partner',
        displayName: 'Mahesh Transport',
        email: 'mahesh@fleet.in',
        phone: '+919871112233',
        password: 'Password123',
        ownerPan: 'ABCPM1234K',
        vehicleNumber: 'UP16ZZ9988',
        vehicleType: '20ft Closed',
        bankAccountNo: '123456789012',
        bankIfsc: 'HDFC0000123',
      }),
    });
    assert.equal(partnerSignup.res.status, 201, `Partner signup failed: ${partnerSignup.text}`);
    const partnerCookie = extractCookie(partnerSignup.res);
    for (const pRoute of ['/partner/loads', '/partner/trips', '/partner/fleet', '/partner/khata']) {
      const pPage = await fetchText(pRoute, { headers: { cookie: partnerCookie } });
      assert.equal(pPage.res.status, 200, `Expected 200 for ${pRoute}`);
    }

    // Add a driver via POST /api/drivers as Sharma Fleet Partner
    const sharmaLogin = await fetchText('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'partner@sharmafleet.in',
        password: 'Partner@123',
        portalRole: 'partner',
      }),
    });
    assert.equal(sharmaLogin.res.status, 200);
    const sharmaCookie = extractCookie(sharmaLogin.res);

    const addDriver = await fetchText('/api/drivers', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', cookie: sharmaCookie },
      body: JSON.stringify({
        driver_name: 'Suresh Pal',
        driver_phone: '+919900112233',
        driver_dl_no: 'HR5520210099887',
        dl_verified_sarathi: true,
        aadhaar_last4: '7741',
      }),
    });
    assert.equal(addDriver.res.status, 201, `Add driver failed: ${addDriver.text}`);

    const assignRes = await fetchText('/api/trips/33333333-3333-4333-8333-333333333301', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', cookie: sharmaCookie },
      body: JSON.stringify({
        action: 'assign_driver',
        driver_name: 'Suresh Pal',
        driver_phone: '+919900112233',
        driver_dl_no: 'HR5520210099887',
      }),
    });
    assert.equal(assignRes.res.status, 200, `Assign driver failed: ${assignRes.text}`);

    const drvLookup = await fetchText('/api/driver/lookup', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        lrNumber: 'GTA/26-27/0001',
        driverPhone: '9900112233',
      }),
    });
    assert.equal(drvLookup.res.status, 200);
    const lookupJson = JSON.parse(drvLookup.text);
    assert.ok(lookupJson.url.includes('/driver/trip/33333333-3333-4333-8333-333333333301'));
    console.log('✓ Truck Owner Signup + Add Driver + Assign to Trip + Driver Lookup verified');

    // 5. Login as Admin + verify Admin pages & 80/20 Guardrails
    const adminLogin = await fetchText('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'admin@ncrfreightos.in',
        password: 'Admin@123',
        portalRole: 'admin',
      }),
    });
    assert.equal(adminLogin.res.status, 200, `Admin login failed: ${adminLogin.text}`);
    const adminCookie = extractCookie(adminLogin.res);

    for (const r of [
      '/admin/dispatch',
      '/admin/billing',
      '/admin/rates',
      '/admin/masters',
      '/admin/kyc/33333333-3333-4333-8333-333333333302',
    ]) {
      const { res } = await fetchText(r, { headers: { cookie: adminCookie } });
      assert.equal(res.status, 200, `Expected 200 for ${r}`);
    }

    const blockedKyc = await fetchText('/api/payouts/advance', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', cookie: adminCookie },
      body: JSON.stringify({ tripId: '33333333-3333-4333-8333-333333333303' }),
    });
    assert.equal(blockedKyc.res.status, 400);

    const dupPay = await fetchText('/api/payouts/advance', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', cookie: adminCookie },
      body: JSON.stringify({ tripId: '33333333-3333-4333-8333-333333333301' }),
    });
    assert.equal(dupPay.res.status, 409);

    const payOk = await fetchText('/api/payouts/advance', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', cookie: adminCookie },
      body: JSON.stringify({ tripId: '33333333-3333-4333-8333-333333333302' }),
    });
    assert.equal(payOk.res.status, 200);

    const csvRes = await fetchText('/api/reports/gstr1?month=all', {
      headers: { cookie: adminCookie },
    });
    assert.equal(csvRes.res.status, 200);
    assert.ok(csvRes.text.includes('996511'));
    console.log('✓ Admin Login + 80/20 Payout Guardrails + GSTR-1 CSV verified');

    // 6. Driver PWA zero-rate isolation + Signed Storage upload
    const driverPage = await fetchText(
      '/driver/trip/33333333-3333-4333-8333-333333333302'
    );
    assert.equal(driverPage.res.status, 200);
    for (const forbidden of ['client_freight', 'truck_hire', 'gross_profit', '14200', '12400']) {
      assert.ok(!driverPage.text.includes(forbidden), `Leaked ${forbidden}`);
    }

    const photoForm = new FormData();
    photoForm.append('file', new Blob([Buffer.from('fake-jpeg-bytes')], { type: 'image/jpeg' }), 'seal.jpg');
    photoForm.append('bucket', 'pod-photos');
    photoForm.append('key', 'seal');
    photoForm.append('tripId', '33333333-3333-4333-8333-333333333302');
    const photoUpload = await fetch(`${BASE_URL}/api/storage/upload`, {
      method: 'POST',
      headers: { cookie: adminCookie },
      body: photoForm,
    });
    assert.equal(photoUpload.status, 200, 'Expected 200 for pod-photos upload');
    const photoJson = await photoUpload.json();
    assert.ok(photoJson.signedUrl.includes('/api/storage/file?bucket=pod-photos'));
    const signedFetch = await fetch(`${BASE_URL}${photoJson.signedUrl}`, {
      headers: { cookie: adminCookie },
    });
    assert.equal(signedFetch.status, 200);
    console.log('✓ Private Storage Signed URLs (pod-photos) verified');

    // 7. Static Firm Doc upload (kyc-docs)
    const docForm = new FormData();
    docForm.append('file', new Blob([Buffer.from('%PDF-1.4 test')], { type: 'application/pdf' }), 'gst.pdf');
    docForm.append('bucket', 'kyc-docs');
    docForm.append('key', 'doc_gst_reg06_url');
    const docUpload = await fetch(`${BASE_URL}/api/storage/upload`, {
      method: 'POST',
      headers: { cookie: adminCookie },
      body: docForm,
    });
    assert.equal(docUpload.status, 200);
    const docJson = await docUpload.json();
    const saveDoc = await fetchText('/api/firm-settings', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', cookie: adminCookie },
      body: JSON.stringify({ doc_gst_reg06_url: docJson.storageRef }),
    });
    assert.equal(saveDoc.res.status, 200);
    const saveDocJson = JSON.parse(saveDoc.text);
    assert.ok(saveDocJson.settings.doc_gst_reg06_url.includes('/api/storage/file?bucket=kyc-docs'));
    console.log('✓ 4 Static Firm Document Upload & Signed URL verified');

    // 8. Partner Halting Claim + Admin Approval
    const haltPost = await fetchText('/api/halting-claims', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', cookie: sharmaCookie },
      body: JSON.stringify({
        tripId: '33333333-3333-4333-8333-333333333301',
        days: 1,
        reason: 'Factory gate detention > 24h',
      }),
    });
    assert.equal(haltPost.res.status, 201, `Halting claim failed: ${haltPost.text}`);
    const haltClaim = JSON.parse(haltPost.text).claim;
    assert.equal(haltClaim.amount, 1200);

    const haltApprove = await fetchText('/api/halting-claims', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', cookie: adminCookie },
      body: JSON.stringify({ claimId: haltClaim.id, decision: 'APPROVED' }),
    });
    assert.equal(haltApprove.res.status, 200);
    const approvedJson = JSON.parse(haltApprove.text);
    assert.equal(approvedJson.bundle.financials.truck_halting, 1200);
    console.log('✓ Partner Halting Claim + Admin Approval ledger update verified');

    // 9. Sandbox Phone OTP Login
    const otpLogin = await fetchText('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        phone: '+919811002233',
        sandboxOtp: '123456',
        portalRole: 'partner',
      }),
    });
    assert.equal(otpLogin.res.status, 200, `Phone OTP login failed: ${otpLogin.text}`);
    console.log('✓ Phone OTP Login flow verified');

    // 10. Public Quote Leads API & Public LR Tracking API (no financial leakage)
    const leadPost = await fetchText('/api/leads', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contact_name: 'Sandeep Verma',
        company_name: 'Bhiwadi Auto Gears Pvt Ltd',
        phone_whatsapp: '+919810445566',
        origin_hub: 'Manesar IMT, HR',
        destination_hub: 'Pune Chakan, MH',
        vehicle_type: '32ft MXL Container',
        request_type: 'SPOT_QUOTE',
        notes: 'Need daily FTL contract rate',
      }),
    });
    assert.equal(leadPost.res.status, 201, `POST /api/leads failed: ${leadPost.text}`);
    const createdLead = JSON.parse(leadPost.text).lead;
    assert.equal(createdLead.status, 'NEW');

    const leadListUnauth = await fetchText('/api/leads');
    assert.equal(leadListUnauth.res.status, 401);

    const leadListAdmin = await fetchText('/api/leads', {
      headers: { cookie: adminCookie },
    });
    assert.equal(leadListAdmin.res.status, 200);
    const leadsJson = JSON.parse(leadListAdmin.text).leads;
    assert.ok(leadsJson.some((l) => l.id === createdLead.id));

    const leadPatch = await fetchText('/api/leads', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', cookie: adminCookie },
      body: JSON.stringify({ id: createdLead.id, status: 'QUOTED' }),
    });
    assert.equal(leadPatch.res.status, 200);
    assert.equal(JSON.parse(leadPatch.text).lead.status, 'QUOTED');

    const trackResp = await fetchText('/api/track?lr=GTA/26-27/0001');
    assert.equal(trackResp.res.status, 200, `GET /api/track failed: ${trackResp.text}`);
    const trackJson = JSON.parse(trackResp.text).tracking;
    assert.equal(trackJson.lr_number, 'GTA/26-27/0001');
    assert.ok(typeof trackJson.pod_status === 'string' && trackJson.pod_status.length > 0);
    assert.ok(typeof trackJson.origin_hub === 'string' && trackJson.origin_hub.length > 0);
    assert.equal(trackJson.client_freight, undefined);
    assert.equal(trackJson.truck_hire, undefined);
    assert.equal(trackJson.financials, undefined);
    assert.equal(trackJson.total_client_bill, undefined);
    console.log('✓ Public Website Leads CRUD & LR Tracking Privacy verified');

    // 11. Driver Duty Check-In & Token Guard (Zero-Rate Privacy)
    const drvDutyLookup = await fetchText('/api/driver/lookup', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        lrNumber: 'GTA/26-27/0002',
        driverPhone: '+919911445566',
      }),
    });
    assert.equal(drvDutyLookup.res.status, 200, `Driver lookup failed: ${drvDutyLookup.text}`);
    const drvDutyUrl = JSON.parse(drvDutyLookup.text).url;
    assert.ok(drvDutyUrl.includes('token=drv-token-0002'));

    const badTokenCheckin = await fetchText('/api/trips/33333333-3333-4333-8333-333333333302', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'driver_checkin',
        checkinType: 'confirm_seal',
        bolt_seal_number: 'SEAL-WRONG',
        driverToken: 'wrong-token',
      }),
    });
    assert.equal(badTokenCheckin.res.status, 401);

    const sealCheckin = await fetchText('/api/trips/33333333-3333-4333-8333-333333333302', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'driver_checkin',
        checkinType: 'confirm_seal',
        bolt_seal_number: 'SEAL-99112',
        driverToken: 'drv-token-0002',
      }),
    });
    assert.equal(sealCheckin.res.status, 200, `Seal checkin failed: ${sealCheckin.text}`);
    const sealDrvJson = JSON.parse(sealCheckin.text).driverTrip;
    assert.equal(sealDrvJson.bolt_seal_number, 'SEAL-99112');
    assert.equal(sealDrvJson.client_freight, undefined);
    assert.equal(sealDrvJson.truck_hire, undefined);
    console.log('✓ Driver Duty Check-In, Token Guard & Zero-Rate Projection verified');

    console.log('\nALL AUTH, STORAGE, HALTING, WEBSITE, AND PORTAL CHECKS PASSED!');
  } finally {
    const storageDir = path.join(process.cwd(), '.data', 'storage');
    if (fs.existsSync(storageDir)) fs.rmSync(storageDir, { recursive: true, force: true });
    if (fs.existsSync(sandboxFile)) fs.unlinkSync(sandboxFile);
    if (backup !== null) {
      fs.mkdirSync(path.dirname(sandboxFile), { recursive: true });
      fs.writeFileSync(sandboxFile, backup, 'utf8');
    }
  }
}

run().catch((err) => {
  console.error('Verification failed:', err);
  process.exit(1);
});
