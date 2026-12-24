import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const BASE_URL = process.env.TEST_BASE_URL || 'http://127.0.0.1:3099';
const TEST_CLIENT_IP = `198.51.100.${Math.floor(Math.random() * 254) + 1}`;
const TEST_SUFFIX = String(Math.floor(Math.random() * 1_000_000)).padStart(6, '0');
const TEST_DIGITS = String(Math.floor(Math.random() * 10_000)).padStart(4, '0');

async function fetchText(url, opts) {
  const options = { ...opts };
  if (
    url.startsWith('/api/') &&
    ['POST', 'PUT', 'PATCH', 'DELETE'].includes((options.method || 'GET').toUpperCase())
  ) {
    options.headers = new Headers(options.headers || {});
    options.headers.set('origin', BASE_URL);
    options.headers.set('x-real-ip', TEST_CLIENT_IP);
  }
  const res = await fetch(`${BASE_URL}${url}`, options);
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
    for (const guarded of [
      '/admin/dispatch',
      '/admin/fleet-analytics',
      '/admin/account-changes',
      '/client/book',
      '/client/account',
      '/client/invoices',
      '/partner/loads',
    ]) {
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
    const unauthNotificationPreferences = await fetchText(
      '/api/client/notification-preferences'
    );
    assert.equal(unauthNotificationPreferences.res.status, 403);
    const unauthClientLocations = await fetchText('/api/client/locations');
    assert.equal(unauthClientLocations.res.status, 401);
    const unauthClientAccountChanges = await fetchText('/api/client/account-change-requests');
    assert.equal(unauthClientAccountChanges.res.status, 403);
    const unauthAdminAccountChanges = await fetchText('/api/admin/account-change-requests');
    assert.equal(unauthAdminAccountChanges.res.status, 403);
    const unauthNotificationQueue = await fetchText('/api/admin/notifications');
    assert.equal(unauthNotificationQueue.res.status, 403);
    const unauthTripLocations = await fetchText('/api/admin/locations');
    assert.equal(unauthTripLocations.res.status, 403);
    const unauthCancellationRequests = await fetchText('/api/admin/cancellations');
    assert.equal(unauthCancellationRequests.res.status, 403);
    const unauthReconciliation = await fetchText('/api/admin/reconciliation');
    assert.equal(unauthReconciliation.res.status, 403);
    const unauthFleetAnalytics = await fetchText('/api/admin/fleet-analytics');
    assert.equal(unauthFleetAnalytics.res.status, 403);
    const unauthFleetCost = await fetchText('/api/admin/fleet-analytics', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'cost' }),
    });
    assert.equal(unauthFleetCost.res.status, 403);
    const unauthFleetDowntimeClose = await fetchText('/api/admin/fleet-analytics', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'closeDowntime' }),
    });
    assert.equal(unauthFleetDowntimeClose.res.status, 403);
    const unauthCostEvidenceRead = await fetchText(
      '/api/storage/file?bucket=trip-cost-evidence&path=trips/33333333-3333-4333-8333-333333333301/cost-evidence/fuel_1.pdf'
    );
    assert.equal(unauthCostEvidenceRead.res.status, 403);
    const unauthCancellationSubmit = await fetchText(
      '/api/trips/33333333-3333-4333-8333-333333333301/cancellation',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reason: 'Unauthenticated cancellation request' }),
      }
    );
    assert.equal(unauthCancellationSubmit.res.status, 403);
    const crossOriginWrite = await fetch(`${BASE_URL}/api/leads`, {
      method: 'POST',
      headers: {
        origin: 'https://untrusted.example',
        'content-type': 'application/json',
      },
      body: JSON.stringify({}),
    });
    assert.equal(crossOriginWrite.status, 403);
    const originlessWrite = await fetch(`${BASE_URL}/api/leads`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({}),
    });
    assert.equal(originlessWrite.status, 403);
    console.log('✓ Auth Guards: Unauthenticated portals redirect to /login and APIs return 401');

    // Login attempts are bounded per account even before any account exists.
    let lastLoginAttempt;
    for (let attempt = 0; attempt < 9; attempt += 1) {
      lastLoginAttempt = await fetchText('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: 'rate-limit-check@example.invalid',
          password: 'invalid-password',
        }),
      });
    }
    assert.equal(lastLoginAttempt.res.status, 429);

    // 3. Signup as new Factory Client + access /client/book
    const clientSignup = await fetchText('/api/auth/signup', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        role: 'client',
        displayName: 'Neha Kapoor',
        email: `neha-${TEST_SUFFIX}@testfactory.in`,
        phone: `+919810${TEST_SUFFIX}`,
        password: 'Password123',
        companyName: 'Test Packaging Industries Pvt Ltd',
        gstin: `09AABCT${TEST_DIGITS}F1Z9`,
        industrialHub: 'Noida Sector 63',
        billingAddress: 'Plot 99, Sector 63, Noida, UP',
      }),
    });
    assert.equal(clientSignup.res.status, 201, `Client signup failed: ${clientSignup.text}`);
    const clientCookie = extractCookie(clientSignup.res);
    const clientUserId = JSON.parse(clientSignup.text).session.uid;
    const clientPage = await fetchText('/client/book', {
      headers: { cookie: clientCookie },
    });
    assert.equal(clientPage.res.status, 200);
    const clientId = JSON.parse(clientSignup.text).client.id;
    const accountChange = await fetchText('/api/client/account-change-requests', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', cookie: clientCookie },
      body: JSON.stringify({
        requestType: 'ACCOUNT_UPDATE',
        changes: { billing_address: 'Plot 101, Sector 63 Industrial Area, Noida, UP' },
        reason: 'Our registered billing address has changed.',
      }),
    });
    assert.equal(accountChange.res.status, 201, accountChange.text);
    const accountChangeRequestId = JSON.parse(accountChange.text).request.id;
    const duplicateAccountChange = await fetchText('/api/client/account-change-requests', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', cookie: clientCookie },
      body: JSON.stringify({
        requestType: 'ACCOUNT_UPDATE',
        changes: { accounts_email: `accounts-${TEST_SUFFIX}@testfactory.in` },
        reason: 'Update accounts contact.',
      }),
    });
    assert.equal(duplicateAccountChange.res.status, 409);
    const clientAccountRequests = await fetchText('/api/client/account-change-requests', {
      headers: { cookie: clientCookie },
    });
    assert.equal(clientAccountRequests.res.status, 200);
    assert.equal(JSON.parse(clientAccountRequests.text).requests.length, 1);
    const savedLocation = await fetchText('/api/client/locations', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', cookie: clientCookie },
      body: JSON.stringify({
        name: 'Test Dispatch Plant',
        address: 'Plot 12, Sector 63 Industrial Area',
        city: 'Noida',
        contactName: 'Dispatch Contact',
        contactPhone: '+919812345678',
      }),
    });
    assert.equal(savedLocation.res.status, 201, savedLocation.text);
    const locationId = JSON.parse(savedLocation.text).location.id;
    const clientLocations = await fetchText('/api/client/locations', {
      headers: { cookie: clientCookie },
    });
    assert.equal(clientLocations.res.status, 200);
    assert.equal(JSON.parse(clientLocations.text).locations.length, 1);
    const clientTripCreate = await fetchText('/api/trips', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', cookie: clientCookie },
      body: JSON.stringify({
        client_id: clientId,
        shipper_location_id: locationId,
        driver_name: 'Test Driver',
        driver_phone: `+919812${TEST_SUFFIX}`,
        origin_hub: 'Noida Sector 63',
        destination_hub: 'Jaipur',
        client_freight: 10000,
        truck_hire: 9000,
      }),
    });
    assert.equal(clientTripCreate.res.status, 201);
    assert.equal(JSON.parse(clientTripCreate.text).bundle.trip.shipper_location_id, locationId);
    const clientCreatedTripId = JSON.parse(clientTripCreate.text).bundle.trip.id;
    const clientTrips = await fetchText('/api/trips', {
      headers: { cookie: clientCookie },
    });
    assert.equal(clientTrips.res.status, 200);
    assert.ok(!clientTrips.text.includes('truck_hire'));
    assert.ok(!clientTrips.text.includes('gross_profit'));
    assert.equal(JSON.parse(clientTrips.text).bundles[0].trip.driver_token, '');
    const clientOtherTrip = await fetchText(
      '/api/trips/33333333-3333-4333-8333-333333333301',
      { headers: { cookie: clientCookie } }
    );
    assert.equal(clientOtherTrip.res.status, 404, `Other client trip response: ${clientOtherTrip.text}`);
    const clientList = await fetchText('/api/clients', {
      headers: { cookie: clientCookie },
    });
    assert.equal(JSON.parse(clientList.text).clients.length, 1);
    const clientAudit = await fetchText('/api/admin/audit', {
      headers: { cookie: clientCookie },
    });
    assert.equal(clientAudit.res.status, 403);
    const clientPhotoForm = new FormData();
    clientPhotoForm.append(
      'file',
      new Blob([Buffer.from('not-a-real-image')], { type: 'image/jpeg' }),
      'test.jpg'
    );
    clientPhotoForm.append('bucket', 'pod-photos');
    clientPhotoForm.append('key', 'pod');
    clientPhotoForm.append('tripId', '33333333-3333-4333-8333-333333333301');
    const clientPhotoUpload = await fetch(`${BASE_URL}/api/storage/upload`, {
      method: 'POST',
      headers: { cookie: clientCookie, origin: BASE_URL },
      body: clientPhotoForm,
    });
    assert.equal(clientPhotoUpload.status, 403);
    const anonymousPhotoRead = await fetch(
      `${BASE_URL}/api/storage/file?bucket=pod-photos&path=trips%2F33333333-3333-4333-8333-333333333301%2Fpod.jpg`
    );
    assert.equal(anonymousPhotoRead.status, 403);
    const traversalFileRead = await fetch(
      `${BASE_URL}/api/storage/file?bucket=kyc-docs&path=firm%2F..%2Ftrips%2F33333333-3333-4333-8333-333333333301%2Fpod.jpg`,
      { headers: { cookie: clientCookie } }
    );
    assert.ok(
      [400, 404].includes(traversalFileRead.status),
      `Expected traversal path to be rejected, got ${traversalFileRead.status}`
    );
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
        email: `mahesh-${TEST_SUFFIX}@fleet.in`,
        phone: `+919871${TEST_SUFFIX}`,
        password: 'Password123',
        ownerPan: `ABCPM${TEST_DIGITS}K`,
        vehicleNumber: `UP16ZZ${TEST_DIGITS}`,
        vehicleType: '20ft Closed',
        bankAccountNo: '123456789012',
        bankIfsc: 'HDFC0000123',
      }),
    });
    assert.equal(partnerSignup.res.status, 201, `Partner signup failed: ${partnerSignup.text}`);
    const partnerCookie = extractCookie(partnerSignup.res);
    const partnerOtherTrip = await fetchText(
      '/api/trips/33333333-3333-4333-8333-333333333301',
      { headers: { cookie: partnerCookie } }
    );
    assert.equal(partnerOtherTrip.res.status, 404);
    const partnerTripList = await fetchText('/api/trips', {
      headers: { cookie: partnerCookie },
    });
    assert.equal(partnerTripList.res.status, 200);
    assert.ok(!partnerTripList.text.includes('consignee_address'));
    assert.ok(!partnerTripList.text.includes('client_freight'));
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
    const partnerFleetHistory = await fetchText('/partner/fleet', {
      headers: { cookie: sharmaCookie },
    });
    assert.equal(partnerFleetHistory.res.status, 200);
    assert.ok(partnerFleetHistory.text.includes('Vehicle trip / driver history'));
    assert.ok(partnerFleetHistory.text.includes('GTA/26-27/0001'));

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
    const adminAccountChanges = await fetchText('/api/admin/account-change-requests', {
      headers: { cookie: adminCookie },
    });
    assert.equal(adminAccountChanges.res.status, 200);
    assert.equal(JSON.parse(adminAccountChanges.text).requests[0].id, accountChangeRequestId);
    const approveAccountChange = await fetchText('/api/admin/account-change-requests', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', cookie: adminCookie },
      body: JSON.stringify({
        id: accountChangeRequestId,
        decision: 'APPROVED',
        note: 'Verified against the client request.',
      }),
    });
    assert.equal(approveAccountChange.res.status, 200, approveAccountChange.text);
    assert.equal(JSON.parse(approveAccountChange.text).request.status, 'APPROVED');
    const updatedClientAccount = await fetchText('/client/account', {
      headers: { cookie: clientCookie },
    });
    assert.equal(updatedClientAccount.res.status, 200);
    assert.ok(updatedClientAccount.text.includes('Plot 101, Sector 63 Industrial Area, Noida, UP'));
    const crossClientInvoiceRequest = await fetchText('/api/client/account-change-requests', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', cookie: clientCookie },
      body: JSON.stringify({
        requestType: 'INVOICE_UPDATE',
        tripId: '33333333-3333-4333-8333-333333333301',
        changes: { invoice_no: `CROSS-${TEST_SUFFIX}` },
        reason: 'Attempt to alter another client invoice.',
      }),
    });
    assert.equal(crossClientInvoiceRequest.res.status, 404);
    const invoiceChange = await fetchText('/api/client/account-change-requests', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', cookie: clientCookie },
      body: JSON.stringify({
        requestType: 'INVOICE_UPDATE',
        tripId: clientCreatedTripId,
        changes: {
          invoice_no: `TEST-INV-${TEST_SUFFIX}`,
          invoice_date: '2026-12-15',
          due_date: '2026-12-30',
        },
        reason: 'Correct the invoice details for this shipment.',
      }),
    });
    assert.equal(invoiceChange.res.status, 201, invoiceChange.text);
    const invoiceChangeId = JSON.parse(invoiceChange.text).request.id;
    const approveInvoiceChange = await fetchText('/api/admin/account-change-requests', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', cookie: adminCookie },
      body: JSON.stringify({
        id: invoiceChangeId,
        decision: 'APPROVED',
        note: 'Invoice details verified.',
      }),
    });
    assert.equal(approveInvoiceChange.res.status, 200, approveInvoiceChange.text);
    const clientInvoiceHistory = await fetchText('/api/trips', {
      headers: { cookie: clientCookie },
    });
    const updatedInvoiceBundle = JSON.parse(clientInvoiceHistory.text).bundles.find(
      (bundle) => bundle.trip.id === clientCreatedTripId
    );
    assert.equal(updatedInvoiceBundle.financials.invoice_no, `TEST-INV-${TEST_SUFFIX}`);
    assert.equal(updatedInvoiceBundle.financials.due_date, '2026-12-30');
    const clientInvoicePage = await fetchText('/client/invoices', {
      headers: { cookie: clientCookie },
    });
    assert.equal(clientInvoicePage.res.status, 200);
    assert.ok(clientInvoicePage.text.includes(`TEST-INV-${TEST_SUFFIX}`));
    for (const privateField of ['truck_hire', 'gross_profit', 'utr_number', 'raw_payload']) {
      assert.ok(!clientInvoicePage.text.includes(privateField), `Invoice page leaked ${privateField}`);
    }
    const accountChangeRateLimit = await fetchText('/api/client/account-change-requests', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', cookie: clientCookie },
      body: JSON.stringify({}),
    });
    assert.equal(accountChangeRateLimit.res.status, 400);
    const throttledAccountChange = await fetchText('/api/client/account-change-requests', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', cookie: clientCookie },
      body: JSON.stringify({}),
    });
    assert.equal(throttledAccountChange.res.status, 429);
    assert.equal(throttledAccountChange.res.headers.get('retry-after'), '900');
    console.log('✓ Client account/invoice approvals, cross-client denial, and API throttling verified');

    const invalidCostEvidence = new FormData();
    invalidCostEvidence.append('action', 'cost');
    invalidCostEvidence.append('tripId', '33333333-3333-4333-8333-333333333301');
    invalidCostEvidence.append('category', 'FUEL');
    invalidCostEvidence.append('amount', '100');
    invalidCostEvidence.append('description', 'Fuel receipt test');
    invalidCostEvidence.append(
      'evidence',
      new Blob([Buffer.from('not an allowed receipt type')], { type: 'text/plain' }),
      'receipt.txt'
    );
    const invalidCostEvidenceResponse = await fetch(`${BASE_URL}/api/admin/fleet-analytics`, {
      method: 'POST',
      headers: { cookie: adminCookie, origin: BASE_URL },
      body: invalidCostEvidence,
    });
    assert.equal(invalidCostEvidenceResponse.status, 400);
    const arbitraryCostEvidence = await fetchText('/api/admin/fleet-analytics', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', cookie: adminCookie },
      body: JSON.stringify({
        action: 'cost',
        tripId: '33333333-3333-4333-8333-333333333301',
        category: 'FUEL',
        amount: 100,
        description: 'Fuel receipt test',
        evidenceRef: 'https://untrusted.example/receipt.pdf',
      }),
    });
    assert.equal(arbitraryCostEvidence.res.status, 400);

    const auditHistory = await fetchText('/api/admin/audit?entityType=trip&actorRole=admin&limit=20', {
      headers: { cookie: adminCookie },
    });
    assert.equal(auditHistory.res.status, 200);
    const auditHistoryJson = JSON.parse(auditHistory.text);
    assert.ok(Array.isArray(auditHistoryJson.events));
    assert.ok(typeof auditHistoryJson.total === 'number');

    const auditCsv = await fetchText('/api/admin/audit?format=csv&limit=10', {
      headers: { cookie: adminCookie },
    });
    assert.equal(auditCsv.res.status, 200);
    assert.ok((auditCsv.res.headers.get('content-type') || '').includes('text/csv'));
    assert.ok(auditCsv.text.startsWith('created_at,action,'));

    const auditJsonExport = await fetchText('/api/admin/audit?format=json&limit=10', {
      headers: { cookie: adminCookie },
    });
    assert.equal(auditJsonExport.res.status, 200);
    assert.ok(Array.isArray(JSON.parse(auditJsonExport.text).events));

    const usersForbidden = await fetchText('/api/admin/users', {
      headers: { cookie: sharmaCookie },
    });
    assert.equal(usersForbidden.res.status, 403);

    const usersList = await fetchText('/api/admin/users', {
      headers: { cookie: adminCookie },
    });
    assert.equal(usersList.res.status, 200);
    const usersJson = JSON.parse(usersList.text).users;
    const adminRow = usersJson.find((u) => u.email === 'admin@ncrfreightos.in');
    assert.ok(adminRow && !('password_hash' in adminRow));

    const selfDisable = await fetchText('/api/admin/users', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', cookie: adminCookie },
      body: JSON.stringify({ userId: adminRow.id, isActive: false }),
    });
    assert.equal(selfDisable.res.status, 409, 'Admin must not self-deactivate');

    const disableClient = await fetchText('/api/admin/users', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', cookie: adminCookie },
      body: JSON.stringify({
        userId: clientUserId,
        isActive: false,
        reason: 'Wave B deactivation check',
      }),
    });
    assert.equal(disableClient.res.status, 200);
    const disabledClientPage = await fetch(`${BASE_URL}/client/book`, {
      headers: { cookie: clientCookie },
      redirect: 'manual',
    });
    assert.equal(disabledClientPage.status, 307);

    const disabledReLogin = await fetchText('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: `neha-${TEST_SUFFIX}@testfactory.in`,
        password: 'Password123',
        portalRole: 'client',
      }),
    });
    assert.equal(disabledReLogin.res.status, 403, 'Deactivated user must not log in');

    const reactivateClient = await fetchText('/api/admin/users', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', cookie: adminCookie },
      body: JSON.stringify({ userId: clientUserId, isActive: true }),
    });
    assert.equal(reactivateClient.res.status, 200);
    console.log('✓ Admin Users RBAC, deactivation, re-login block, and audit export verified');

    const revokeClientSessions = await fetchText('/api/admin/sessions/revoke', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', cookie: adminCookie },
      body: JSON.stringify({ userId: clientUserId }),
    });
    assert.equal(revokeClientSessions.res.status, 200);
    const revokedClientPage = await fetch(`${BASE_URL}/client/book`, {
      headers: { cookie: clientCookie },
      redirect: 'manual',
    });
    assert.equal(revokedClientPage.status, 307);
    console.log('✓ Admin can revoke a user\'s active sessions');

    for (const r of [
      '/admin/dispatch',
      '/admin/billing',
      '/admin/rates',
      '/admin/masters',
      '/admin/kyc/33333333-3333-4333-8333-333333333302',
      '/admin/audit',
      '/admin/account-changes',
      '/admin/users',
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
    const payOkJson = JSON.parse(payOk.text);
    assert.ok(payOkJson.tdsAdvisory, 'Expected tdsAdvisory on advance payout response');
    assert.equal(typeof payOkJson.tdsAdvisory.suggestedTdsRatePct, 'number');
    assert.equal(typeof payOkJson.tdsAdvisory.exceedsTenVehicles, 'boolean');
    assert.equal(typeof payOkJson.tdsAdvisory.invalidPan, 'boolean');

    const b2bRes = await fetchText('/api/reports/gstr1?month=all&format=b2b', {
      headers: { cookie: adminCookie },
    });
    assert.equal(b2bRes.res.status, 200);
    const b2bLines = b2bRes.text.split(/\r?\n/).filter(Boolean);
    assert.equal(
      b2bLines[0],
      'GSTIN/UIN of Recipient,Receiver Name,Invoice Number,Invoice date,Invoice Value,Place Of Supply,Reverse Charge,Applicable % of Tax Rate,Invoice Type,E-Commerce GSTIN,Rate,Taxable Value,Cess Amount',
      'B2B CSV must match exact 13-column GST Portal Offline Tool header'
    );
    assert.ok(!b2bLines[0].includes('SAC'), 'B2B CSV header must not include SAC Code');
    if (b2bLines.length > 1) {
      assert.match(
        b2bLines[1],
        /,\d{2}-[A-Z][a-z]{2}-\d{4},/,
        'B2B CSV invoice date must use DD-MMM-YYYY format'
      );
      assert.match(
        b2bLines[1],
        /,\d{2}-[A-Za-z &]+,Y,,Regular B2B,/,
        'B2B CSV must include XX-StateName POS, Y reverse charge, blank Applicable %, Regular B2B'
      );
    }

    const hsnRes = await fetchText('/api/reports/gstr1?month=all&format=hsn', {
      headers: { cookie: adminCookie },
    });
    assert.equal(hsnRes.res.status, 200);
    assert.ok(hsnRes.text.includes('996511'), 'Table 12 HSN CSV must include SAC 996511');
    assert.ok(hsnRes.text.includes('OTH-OTHERS'), 'Table 12 HSN CSV must use OTH-OTHERS UQC');
    assert.ok(hsnRes.text.includes('0.00'), 'Table 12 HSN CSV must report 0.00 tax for RCM');
    console.log('✓ Admin Login + 80/20 Payout Guardrails (TDS advisory) + GSTR-1 B2B & Table 12 HSN CSV verified');

    // 6. Driver PWA zero-rate isolation + Signed Storage upload
    const driverPage = await fetchText(
      '/driver/trip/33333333-3333-4333-8333-333333333302'
    );
    assert.equal(driverPage.res.status, 200);
    for (const forbidden of ['client_freight', 'truck_hire', 'gross_profit', '14200', '12400']) {
      assert.ok(!driverPage.text.includes(forbidden), `Leaked ${forbidden}`);
    }

    const badMimeForm = new FormData();
    badMimeForm.append('file', new Blob([Buffer.from('<svg></svg>')], { type: 'image/svg+xml' }), 'xss.svg');
    badMimeForm.append('bucket', 'pod-photos');
    badMimeForm.append('key', 'seal');
    badMimeForm.append('tripId', '33333333-3333-4333-8333-333333333302');
    const badMimeUpload = await fetch(`${BASE_URL}/api/storage/upload`, {
      method: 'POST',
      headers: { cookie: adminCookie, origin: BASE_URL },
      body: badMimeForm,
    });
    assert.equal(badMimeUpload.status, 400, 'Expected 400 for non-image MIME on pod-photos');

    const badPhotoRef = await fetchText('/api/trips/33333333-3333-4333-8333-333333333302', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', cookie: adminCookie },
      body: JSON.stringify({
        action: 'upload_photo',
        photoSlot: 'seal',
        photoUrl: 'https://evil.example/tracker.png',
      }),
    });
    assert.equal(badPhotoRef.res.status, 400, 'Expected 400 for arbitrary photoUrl');

    const spoofedJpegForm = new FormData();
    spoofedJpegForm.append('file', new Blob([Buffer.from('not-a-real-jpeg')], { type: 'image/jpeg' }), 'spoof.jpg');
    spoofedJpegForm.append('bucket', 'pod-photos');
    spoofedJpegForm.append('key', 'seal');
    spoofedJpegForm.append('tripId', '33333333-3333-4333-8333-333333333302');
    const spoofedJpegUpload = await fetch(`${BASE_URL}/api/storage/upload`, {
      method: 'POST',
      headers: { cookie: adminCookie, origin: BASE_URL },
      body: spoofedJpegForm,
    });
    assert.equal(spoofedJpegUpload.status, 400, 'Expected 400 for spoofed JPEG magic bytes');

    const photoForm = new FormData();
    photoForm.append(
      'file',
      new Blob([Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46])], {
        type: 'image/jpeg',
      }),
      'seal.jpg'
    );
    photoForm.append('bucket', 'pod-photos');
    photoForm.append('key', 'seal');
    photoForm.append('tripId', '33333333-3333-4333-8333-333333333302');
    const photoUpload = await fetch(`${BASE_URL}/api/storage/upload`, {
      method: 'POST',
      headers: { cookie: adminCookie, origin: BASE_URL },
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
      headers: { cookie: adminCookie, origin: BASE_URL },
      body: docForm,
    });
    assert.equal(docUpload.status, 200);
    const docJson = await docUpload.json();
    const firmUnauth = await fetchText('/api/firm-settings');
    assert.equal(firmUnauth.res.status, 401, 'Expected 401 for unauth GET /api/firm-settings');
    assert.equal(firmUnauth.res.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(firmUnauth.res.headers.get('x-frame-options'), 'DENY');
    assert.ok(firmUnauth.res.headers.get('referrer-policy'));
    assert.ok(firmUnauth.res.headers.get('content-security-policy-report-only'));
    assert.ok(firmUnauth.res.headers.get('x-request-id'));

    const firmPartner = await fetchText('/api/firm-settings', {
      headers: { cookie: sharmaCookie },
    });
    assert.equal(firmPartner.res.status, 403, 'Expected 403 for non-admin GET /api/firm-settings');

    const firmAdmin = await fetchText('/api/firm-settings', {
      headers: { cookie: adminCookie },
    });
    assert.equal(firmAdmin.res.status, 200, 'Expected 200 for admin GET /api/firm-settings');

    const saveDoc = await fetchText('/api/firm-settings', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', cookie: adminCookie },
      body: JSON.stringify({ doc_gst_reg06_url: docJson.storageRef }),
    });
    assert.equal(saveDoc.res.status, 200);
    const saveDocJson = JSON.parse(saveDoc.text);
    assert.ok(saveDocJson.settings.doc_gst_reg06_url.includes('/api/storage/file?bucket=kyc-docs'));

    const firmAuditRes = await fetchText('/api/admin/audit?action=FIRM_SETTINGS_UPDATED', {
      headers: { cookie: adminCookie },
    });
    assert.equal(firmAuditRes.res.status, 200);
    const firmAuditEvents = JSON.parse(firmAuditRes.text).events;
    assert.ok(
      Array.isArray(firmAuditEvents) && firmAuditEvents.length > 0,
      'Expected FIRM_SETTINGS_UPDATED audit event'
    );
    console.log('✓ Firm Settings RBAC, Audit, Security Headers & 4 Static Doc Upload verified');

    // 8. Partner Halting Claim (Evidence + Split Approval + Atomic Guard)
    const haltEvForm = new FormData();
    haltEvForm.append('file', new Blob([Buffer.from('%PDF-1.4 halting proof')], { type: 'application/pdf' }), 'gate-slip.pdf');
    haltEvForm.append('bucket', 'halting-evidence');
    haltEvForm.append('key', 'detention');
    haltEvForm.append('tripId', '33333333-3333-4333-8333-333333333301');
    const haltEvUpload = await fetch(`${BASE_URL}/api/storage/upload`, {
      method: 'POST',
      headers: { cookie: sharmaCookie, origin: BASE_URL },
      body: haltEvForm,
    });
    assert.equal(haltEvUpload.status, 200, 'Expected 200 for halting-evidence upload');
    const haltEvJson = await haltEvUpload.json();

    const haltPost = await fetchText('/api/halting-claims', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', cookie: sharmaCookie },
      body: JSON.stringify({
        tripId: '33333333-3333-4333-8333-333333333301',
        days: 1,
        reason: 'Factory gate detention > 24h',
        evidenceRef: haltEvJson.storageRef,
      }),
    });
    assert.equal(haltPost.res.status, 201, `Halting claim failed: ${haltPost.text}`);
    const haltClaim = JSON.parse(haltPost.text).claim;
    assert.equal(haltClaim.amount, 1200);
    assert.equal(haltClaim.evidence_ref, haltEvJson.storageRef);

    const haltEvView = await fetch(`${BASE_URL}${haltEvJson.signedUrl}`, {
      headers: { cookie: adminCookie },
    });
    assert.equal(haltEvView.status, 200, 'Admin must be able to view halting evidence');

    const haltApprove = await fetchText('/api/halting-claims', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', cookie: adminCookie },
      body: JSON.stringify({
        claimId: haltClaim.id,
        decision: 'APPROVED',
        clientAmount: 600,
        truckAmount: 1200,
        reviewNote: 'Client split 50% approved',
      }),
    });
    assert.equal(haltApprove.res.status, 200);
    const approvedJson = JSON.parse(haltApprove.text);
    assert.equal(approvedJson.bundle.financials.client_halting, 600);
    assert.equal(approvedJson.bundle.financials.truck_halting, 1200);
    assert.equal(approvedJson.claim.review_note, 'Client split 50% approved');

    const haltDupApprove = await fetchText('/api/halting-claims', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', cookie: adminCookie },
      body: JSON.stringify({ claimId: haltClaim.id, decision: 'APPROVED' }),
    });
    assert.equal(haltDupApprove.res.status, 409, 'Already-reviewed halting claim must return 409');

    const etaIso = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
    const etaUpdate = await fetchText('/api/trips/33333333-3333-4333-8333-333333333302', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', cookie: adminCookie },
      body: JSON.stringify({ action: 'update_eta', expectedDeliveryAt: etaIso }),
    });
    assert.equal(etaUpdate.res.status, 200);
    const etaTrip = JSON.parse(etaUpdate.text).bundle.trip;
    assert.equal(etaTrip.eta_source, 'MANUAL');
    assert.ok(etaTrip.eta_updated_at);
    console.log('✓ Halting evidence, split approval, atomic guard & ETA metadata verified');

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

    // 10. Server-side session revocation on logout
    const revocableLogin = await fetchText('/api/auth/session', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ demoRole: 'admin' }),
    });
    assert.equal(revocableLogin.res.status, 200);
    const revocableCookie = extractCookie(revocableLogin.res);
    const activeSessionPage = await fetchText('/admin/dispatch', {
      headers: { cookie: revocableCookie },
    });
    assert.equal(activeSessionPage.res.status, 200);
    const logout = await fetchText('/api/auth/session', {
      method: 'DELETE',
      headers: { cookie: revocableCookie },
    });
    assert.equal(logout.res.status, 200);
    const revokedSessionPage = await fetch(`${BASE_URL}/admin/dispatch`, {
      headers: { cookie: revocableCookie },
      redirect: 'manual',
    });
    assert.equal(revokedSessionPage.status, 307);
    console.log('✓ Session revocation on logout verified');

    // 11. Public Quote Leads API & Public LR Tracking API (no financial leakage)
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

    const badSealCheckin = await fetchText('/api/trips/33333333-3333-4333-8333-333333333302', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'driver_checkin',
        checkinType: 'confirm_seal',
        bolt_seal_number: 'BAD SEAL!',
        driverToken: 'drv-token-0002',
      }),
    });
    assert.equal(badSealCheckin.res.status, 400, 'Expected 400 for invalid bolt seal format');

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

    // 12. Wave C: Recurring Bookings, Location Management, Invoice Disputes & Exceptions
    const waveClientLogin = await fetchText('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'client@apexauto.in',
        password: 'Client@123',
        portalRole: 'client',
      }),
    });
    assert.equal(waveClientLogin.res.status, 200, `Apex re-login failed: ${waveClientLogin.text}`);
    const apexCookie = extractCookie(waveClientLogin.res);

    const recUnauth = await fetchText('/api/client/recurring-bookings');
    assert.equal(recUnauth.res.status, 401);
    const recAdmin = await fetchText('/api/client/recurring-bookings', {
      headers: { cookie: adminCookie },
    });
    assert.equal(recAdmin.res.status, 403);

    const recCreate = await fetchText('/api/client/recurring-bookings', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', cookie: apexCookie },
      body: JSON.stringify({
        title: 'Weekly Noida to Pune Auto Run',
        vehicleType: '20ft Closed',
        originHub: 'Noida Sector 63, UP',
        destinationHub: 'Pune Chakan, MH',
        consigneeName: 'Apex Pune Assembly',
        goodsDescription: 'Finished Auto Parts',
        chargedWeightKg: 5800,
        clientFreight: 42000,
        frequency: 'WEEKLY',
        dayOfWeek: 2,
        nextRunDate: '2026-12-22',
      }),
    });
    assert.equal(recCreate.res.status, 201, `Recurring create failed: ${recCreate.text}`);
    const createdTpl = JSON.parse(recCreate.text).template;
    assert.equal(createdTpl.truck_hire, undefined, 'Must not leak truck_hire to client');

    const recRun1 = await fetchText('/api/client/recurring-bookings', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', cookie: apexCookie },
      body: JSON.stringify({
        action: 'run_now',
        templateId: createdTpl.id,
        runDate: '2026-12-16',
      }),
    });
    assert.equal(recRun1.res.status, 201, `Recurring run_now failed: ${recRun1.text}`);

    const recRunDup = await fetchText('/api/client/recurring-bookings', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', cookie: apexCookie },
      body: JSON.stringify({
        action: 'run_now',
        templateId: createdTpl.id,
        runDate: '2026-12-16',
      }),
    });
    assert.equal(recRunDup.res.status, 409, 'Duplicate same-day run must return 409');

    const recPause = await fetchText('/api/client/recurring-bookings', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', cookie: apexCookie },
      body: JSON.stringify({ templateId: createdTpl.id, status: 'PAUSED' }),
    });
    assert.equal(recPause.res.status, 200);
    assert.equal(JSON.parse(recPause.text).template.status, 'PAUSED');

    const recPausedRun = await fetchText('/api/client/recurring-bookings', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', cookie: apexCookie },
      body: JSON.stringify({
        action: 'run_now',
        templateId: createdTpl.id,
        runDate: '2026-12-17',
      }),
    });
    assert.equal(recPausedRun.res.status, 409, 'Paused template run must return 409');

    // Location edit, default toggle, duplicate guard & delete
    const badPhoneLoc = await fetchText('/api/client/locations', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', cookie: apexCookie },
      body: JSON.stringify({
        name: 'Bad Phone Gate',
        address: 'Plot 9, Industrial Area',
        city: 'Noida',
        contactPhone: 'abc',
      }),
    });
    assert.equal(badPhoneLoc.res.status, 400);

    const locACreate = await fetchText('/api/client/locations', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', cookie: apexCookie },
      body: JSON.stringify({
        name: 'Gate North A',
        address: 'Plot 12, Sector 63',
        city: 'Noida',
        contactPhone: '+919810112233',
        isDefault: true,
      }),
    });
    assert.equal(locACreate.res.status, 201, `locA failed: ${locACreate.text}`);
    const locA = JSON.parse(locACreate.text).location;
    assert.equal(locA.is_default, true);

    const locADup = await fetchText('/api/client/locations', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', cookie: apexCookie },
      body: JSON.stringify({
        name: 'gate north a',
        address: 'Plot 13, Sector 63',
        city: 'Noida',
      }),
    });
    assert.equal(locADup.res.status, 409, 'Duplicate location name must return 409');

    const locBCreate = await fetchText('/api/client/locations', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', cookie: apexCookie },
      body: JSON.stringify({
        name: 'Gate South B',
        address: 'Plot 44, Sector 64',
        city: 'Noida',
        isDefault: true,
      }),
    });
    assert.equal(locBCreate.res.status, 201);
    const locListAfter = await fetchText('/api/client/locations', {
      headers: { cookie: apexCookie },
    });
    const locsAfter = JSON.parse(locListAfter.text).locations;
    assert.equal(
      locsAfter.find((l) => l.id === locA.id)?.is_default,
      false,
      'Previous default must clear when new default is set'
    );

    const locAPatch = await fetchText(`/api/client/locations/${locA.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', cookie: apexCookie },
      body: JSON.stringify({ name: 'Gate North A Updated' }),
    });
    assert.equal(locAPatch.res.status, 200);
    assert.equal(JSON.parse(locAPatch.text).location.name, 'Gate North A Updated');

    const locADel = await fetchText(`/api/client/locations/${locA.id}`, {
      method: 'DELETE',
      headers: { cookie: apexCookie },
    });
    assert.equal(locADel.res.status, 200);
    assert.equal(JSON.parse(locADel.text).action, 'deleted');

    // Invoice search, dispute cross-client 404, open/resolve & exception feed
    const invSearch = await fetchText('/api/client/invoices?q=GTA/26-27/0001', {
      headers: { cookie: apexCookie },
    });
    assert.equal(invSearch.res.status, 200);
    const invJson = JSON.parse(invSearch.text);
    assert.ok(invJson.invoices.length >= 1);
    assert.equal(invJson.invoices[0].truck_hire, undefined);
    assert.equal(invJson.invoices[0].gross_profit, undefined);

    const nehaLogin2 = await fetchText('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: `neha-${TEST_SUFFIX}@testfactory.in`,
        password: 'Password123',
        portalRole: 'client',
      }),
    });
    assert.equal(nehaLogin2.res.status, 200);
    const nehaCookie2 = extractCookie(nehaLogin2.res);

    const crossDispute = await fetchText('/api/client/invoices/dispute', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', cookie: nehaCookie2 },
      body: JSON.stringify({
        tripId: '33333333-3333-4333-8333-333333333301',
        reason: 'Cross-tenant attempt should fail with 404.',
      }),
    });
    assert.equal(crossDispute.res.status, 404, 'Cross-client invoice dispute must return 404');

    const openDispute = await fetchText('/api/client/invoices/dispute', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', cookie: apexCookie },
      body: JSON.stringify({
        tripId: '33333333-3333-4333-8333-333333333301',
        reason: 'Halting detention hours differ from factory gate slip.',
      }),
    });
    assert.equal(openDispute.res.status, 201, `Open dispute failed: ${openDispute.text}`);
    const disputeRecord = JSON.parse(openDispute.text).dispute;

    const dupDispute = await fetchText('/api/client/invoices/dispute', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', cookie: apexCookie },
      body: JSON.stringify({
        tripId: '33333333-3333-4333-8333-333333333301',
        reason: 'Second open dispute should be blocked.',
      }),
    });
    assert.equal(dupDispute.res.status, 409);

    const disputedInv = await fetchText('/api/client/invoices?status=DISPUTED', {
      headers: { cookie: apexCookie },
    });
    assert.equal(disputedInv.res.status, 200);
    assert.ok(
      JSON.parse(disputedInv.text).invoices.some(
        (i) => i.tripId === '33333333-3333-4333-8333-333333333301' && i.status === 'DISPUTED'
      )
    );

    const excRes = await fetchText('/api/client/exceptions', {
      headers: { cookie: apexCookie },
    });
    assert.equal(excRes.res.status, 200);
    assert.ok(
      JSON.parse(excRes.text).notices.some((n) => n.type === 'INVOICE_DISPUTE_OPEN'),
      'Expected INVOICE_DISPUTE_OPEN notice in /api/client/exceptions'
    );

    const resolveDispute = await fetchText('/api/admin/invoices/dispute', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', cookie: adminCookie },
      body: JSON.stringify({
        disputeId: disputeRecord.id,
        decision: 'RESOLVED',
        resolutionNote: 'Verified gate slip and adjusted halting note.',
      }),
    });
    assert.equal(resolveDispute.res.status, 200);
    const dupResolve = await fetchText('/api/admin/invoices/dispute', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', cookie: adminCookie },
      body: JSON.stringify({
        disputeId: disputeRecord.id,
        decision: 'DISMISSED',
        resolutionNote: 'Should fail on already closed dispute.',
      }),
    });
    assert.equal(dupResolve.res.status, 409);
    console.log('✓ Wave C: Recurring Bookings, Locations, Invoice Disputes & Exceptions verified');

    // 13. Wave D: Health readiness endpoint & headers
    const healthRes = await fetchText('/api/health');
    assert.equal(healthRes.res.status, 200, `GET /api/health failed: ${healthRes.text}`);
    assert.ok(healthRes.res.headers.get('x-request-id'), 'Expected x-request-id on /api/health');
    assert.equal(healthRes.res.headers.get('cache-control'), 'no-store');
    const healthJson = JSON.parse(healthRes.text);
    assert.equal(healthJson.ok, true);
    assert.equal(healthJson.status, 'healthy');
    assert.equal(healthJson.mode, 'SANDBOX');
    assert.equal(healthJson.secret, undefined);
    console.log('✓ Wave D: /api/health readiness probe & headers verified');

    // 14. Wave D2: Normalized fleets & fleet_members cross-tenant isolation
    const rivalPan = 'ZZZFR9988K';
    const rivalSignup = await fetchText('/api/auth/signup', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        role: 'partner',
        displayName: 'Rival Fleet Owner',
        email: `rival-${TEST_SUFFIX}@fleet.in`,
        phone: '+919822334455',
        password: 'Password123',
        ownerPan: rivalPan,
        vehicleNumber: `HR26RV${TEST_SUFFIX.slice(0, 4).toUpperCase()}`,
        vehicleType: '20ft Closed',
        bankAccountNo: '123456789012',
        bankIfsc: 'HDFC0001234',
      }),
    });
    assert.equal(rivalSignup.res.status, 201, `Rival partner signup failed: ${rivalSignup.text}`);
    const rivalJson = JSON.parse(rivalSignup.text);
    const rivalCookie = extractCookie(rivalSignup.res);
    assert.ok(rivalJson.session.fleetId, 'Partner signup must assign normalized fleetId');
    assert.notEqual(
      rivalJson.session.fleetId,
      'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaa01',
      'Rival fleet must have distinct fleetId from Sharma Fleet'
    );

    const hijackSignup = await fetchText('/api/auth/signup', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        role: 'partner',
        displayName: 'Hijacker',
        email: `hijack-${TEST_SUFFIX}@fleet.in`,
        phone: '+919822334466',
        password: 'Password123',
        ownerPan: 'ABFPS4512K',
        vehicleNumber: `DL1CHJ${TEST_SUFFIX.slice(0, 4).toUpperCase()}`,
        vehicleType: '20ft Closed',
        bankAccountNo: '123456789099',
        bankIfsc: 'HDFC0001234',
      }),
    });
    assert.equal(hijackSignup.res.status, 409, 'Duplicate ownerPan partner signup must return 409');

    const rivalVehicles = await fetchText('/api/vehicles', {
      headers: { cookie: rivalCookie },
    });
    assert.equal(rivalVehicles.res.status, 200);
    assert.equal(
      JSON.parse(rivalVehicles.text).vehicles.some(
        (v) => v.id === '22222222-2222-4222-8222-222222222201'
      ),
      false,
      'Rival fleet must not see Sharma Fleet vehicles'
    );

    const rivalDrivers = await fetchText('/api/drivers', {
      headers: { cookie: rivalCookie },
    });
    assert.equal(rivalDrivers.res.status, 200);
    assert.equal(JSON.parse(rivalDrivers.text).drivers.length, 0);

    const rivalCrossAssign = await fetchText('/api/drivers', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', cookie: rivalCookie },
      body: JSON.stringify({
        driver_name: 'Cross Fleet Test Driver',
        driver_phone: '+919855667788',
        driver_dl_no: 'DL0120200011223',
        assigned_vehicle_id: '22222222-2222-4222-8222-222222222201',
      }),
    });
    assert.equal(rivalCrossAssign.res.status, 403, 'Cross-fleet vehicle assignment must return 403');

    const rivalHalting = await fetchText('/api/halting-claims', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', cookie: rivalCookie },
      body: JSON.stringify({
        tripId: '33333333-3333-4333-8333-333333333301',
        days: 1,
        reason: 'Cross-fleet halting attempt',
      }),
    });
    assert.ok(
      rivalHalting.res.status === 403 || rivalHalting.res.status === 404,
      `Expected 403/404 for cross-fleet halting claim, got ${rivalHalting.res.status}`
    );
    console.log('✓ Wave D2: Normalized fleets, duplicate-PAN 409 guard & cross-fleet isolation verified');

    // 15. P1 Operational Guardrails: Detention Config, Credit Gate, and OTP-verified e-POD
    const badFreeHoursLow = await fetchText('/api/firm-settings', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', cookie: adminCookie },
      body: JSON.stringify({ detention_free_hours_default: 0 }),
    });
    assert.equal(badFreeHoursLow.res.status, 400);

    const badFreeHoursHigh = await fetchText('/api/firm-settings', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', cookie: adminCookie },
      body: JSON.stringify({ detention_free_hours_default: 200 }),
    });
    assert.equal(badFreeHoursHigh.res.status, 400);

    const setFreeHours = await fetchText('/api/firm-settings', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', cookie: adminCookie },
      body: JSON.stringify({ detention_free_hours_default: 36 }),
    });
    assert.equal(setFreeHours.res.status, 200);
    assert.equal(JSON.parse(setFreeHours.text).settings.detention_free_hours_default, 36);

    const clientCreditPatchForbidden = await fetchText('/api/clients', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', cookie: apexCookie },
      body: JSON.stringify({ client_id: '11111111-1111-4111-8111-111111111101', credit_hold: false }),
    });
    assert.equal(clientCreditPatchForbidden.res.status, 403);

    const badCreditLimit = await fetchText('/api/clients', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', cookie: adminCookie },
      body: JSON.stringify({ client_id: '11111111-1111-4111-8111-111111111101', credit_limit_inr: -500 }),
    });
    assert.equal(badCreditLimit.res.status, 400);

    const holdApex = await fetchText('/api/clients', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', cookie: adminCookie },
      body: JSON.stringify({ client_id: '11111111-1111-4111-8111-111111111101', credit_hold: true }),
    });
    assert.equal(holdApex.res.status, 200);
    assert.equal(JSON.parse(holdApex.text).client.credit_hold, true);

    const clientBlockedBook = await fetchText('/api/trips', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', cookie: apexCookie },
      body: JSON.stringify({
        client_id: '11111111-1111-4111-8111-111111111101',
        driver_name: 'Blocked Driver',
        driver_phone: '+919800112233',
        origin_hub: 'Noida Sec-63',
        destination_hub: 'Jaipur',
        client_freight: 15000,
        truck_hire: 13000,
      }),
    });
    assert.equal(clientBlockedBook.res.status, 402, `Expected 402 on credit hold, got ${clientBlockedBook.res.status}`);

    const recHoldCreate = await fetchText('/api/client/recurring-bookings', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', cookie: apexCookie },
      body: JSON.stringify({
        title: 'Credit Hold Check Template',
        vehicleType: '20ft Closed',
        originHub: 'Noida Sector 63, UP',
        destinationHub: 'Jaipur (VKI / Sitapura)',
        clientFreight: 17200,
        frequency: 'WEEKLY',
        dayOfWeek: 1,
        nextRunDate: '2026-12-28',
      }),
    });
    assert.equal(recHoldCreate.res.status, 201);
    const recHoldTpl = JSON.parse(recHoldCreate.text).template;
    const recHoldRun = await fetchText('/api/client/recurring-bookings', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', cookie: apexCookie },
      body: JSON.stringify({ action: 'run_now', templateId: recHoldTpl.id, runDate: '2026-12-24' }),
    });
    assert.equal(recHoldRun.res.status, 402, 'Recurring run_now must return 402 on credit hold');

    const adminNeedsOverride = await fetchText('/api/trips', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', cookie: adminCookie },
      body: JSON.stringify({
        client_id: '11111111-1111-4111-8111-111111111101',
        driver_name: 'Override Test Driver',
        driver_phone: '+919800112244',
        origin_hub: 'Noida Sec-63',
        destination_hub: 'Jaipur',
        client_freight: 15000,
        truck_hire: 13000,
      }),
    });
    assert.equal(adminNeedsOverride.res.status, 409, 'Admin booking on held client requires override');

    const adminWithOverride = await fetchText('/api/trips', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', cookie: adminCookie },
      body: JSON.stringify({
        client_id: '11111111-1111-4111-8111-111111111101',
        driver_name: 'Override Test Driver',
        driver_phone: '+919800112244',
        origin_hub: 'Noida Sec-63',
        destination_hub: 'Jaipur',
        client_freight: 15000,
        truck_hire: 13000,
        admin_credit_override: true,
      }),
    });
    assert.equal(adminWithOverride.res.status, 201, `Admin override booking failed: ${adminWithOverride.text}`);
    const p1Trip = JSON.parse(adminWithOverride.text).bundle.trip;
    assert.equal(p1Trip.detention_free_hours, 36, 'New trip must inherit firm detention_free_hours_default');
    assert.match(String(p1Trip.pod_otp_code || ''), /^\d{6}$/, 'New trip must auto-generate 6-digit e-POD OTP');

    const overrideDetention = await fetchText(`/api/trips/${p1Trip.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', cookie: adminCookie },
      body: JSON.stringify({ action: 'update_kyc', detention_free_hours: 18 }),
    });
    assert.equal(overrideDetention.res.status, 200);
    assert.equal(JSON.parse(overrideDetention.text).bundle.trip.detention_free_hours, 18);

    // Release hold and test credit_limit_inr enforcement
    const limitApex = await fetchText('/api/clients', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', cookie: adminCookie },
      body: JSON.stringify({
        client_id: '11111111-1111-4111-8111-111111111101',
        credit_hold: false,
        credit_limit_inr: 20000,
      }),
    });
    assert.equal(limitApex.res.status, 200);

    const clientOverLimit = await fetchText('/api/trips', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', cookie: apexCookie },
      body: JSON.stringify({
        client_id: '11111111-1111-4111-8111-111111111101',
        driver_name: 'Limit Test Driver',
        driver_phone: '+919800112255',
        origin_hub: 'Noida Sec-63',
        destination_hub: 'Jaipur',
        client_freight: 10000,
        truck_hire: 8500,
      }),
    });
    assert.equal(clientOverLimit.res.status, 402, 'Client booking exceeding credit_limit_inr must return 402');

    // e-POD OTP privacy isolation checks
    const adminTripOtp = await fetchText('/api/trips/33333333-3333-4333-8333-333333333302', {
      headers: { cookie: adminCookie },
    });
    assert.equal(JSON.parse(adminTripOtp.text).bundle.trip.pod_otp_code, '482913');

    const partnerTripsCheck = await fetchText('/api/trips', {
      headers: { cookie: sharmaCookie },
    });
    assert.ok(!partnerTripsCheck.text.includes('482913'), 'Partner API must never leak pod_otp_code');
    assert.ok(!partnerTripsCheck.text.includes('pod_otp_code'), 'Partner API must not include pod_otp_code key');

    const driverHtmlCheck = await fetchText(
      '/driver/trip/33333333-3333-4333-8333-333333333302?token=drv-token-0002'
    );
    assert.equal(driverHtmlCheck.res.status, 200);
    assert.ok(!driverHtmlCheck.text.includes('482913'), 'Driver PWA must never leak pod_otp_code');
    assert.ok(!driverHtmlCheck.text.includes('pod_otp_code'), 'Driver PWA must not include pod_otp_code key');

    const trackOtpCheck = await fetchText('/api/track?lr=GTA/26-27/0002');
    assert.equal(trackOtpCheck.res.status, 200);
    assert.ok(!trackOtpCheck.text.includes('482913'), 'Public track API must never leak pod_otp_code');

    // e-POD OTP enforcement, 5-attempt lockout, admin reset & successful closure
    const podImgForm = new FormData();
    podImgForm.append(
      'file',
      new Blob([Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46])], {
        type: 'image/jpeg',
      }),
      'pod.jpg'
    );
    podImgForm.append('bucket', 'pod-photos');
    podImgForm.append('key', 'pod');
    podImgForm.append('tripId', '33333333-3333-4333-8333-333333333302');
    podImgForm.append('driverToken', 'drv-token-0002');
    const podImgUpload = await fetch(`${BASE_URL}/api/storage/upload`, {
      method: 'POST',
      headers: { origin: BASE_URL, 'x-real-ip': TEST_CLIENT_IP },
      body: podImgForm,
    });
    assert.equal(podImgUpload.status, 200, 'Driver POD photo upload to storage must succeed');
    const podImgRef = (await podImgUpload.json()).storageRef;

    const podNoOtp = await fetchText('/api/trips/33333333-3333-4333-8333-333333333302', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'upload_photo',
        photoSlot: 'pod',
        photoUrl: podImgRef,
        driverToken: 'drv-token-0002',
      }),
    });
    assert.equal(podNoOtp.res.status, 400, 'Driver POD closure without OTP must return 400');

    for (let i = 0; i < 5; i += 1) {
      const wrongOtp = await fetchText('/api/trips/33333333-3333-4333-8333-333333333302', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'upload_photo',
          photoSlot: 'pod',
          photoUrl: podImgRef,
          driverToken: 'drv-token-0002',
          podOtp: '000000',
        }),
      });
      assert.equal(wrongOtp.res.status, 400, `Wrong OTP attempt ${i + 1} must return 400`);
    }

    const lockedOtp = await fetchText('/api/trips/33333333-3333-4333-8333-333333333302', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'upload_photo',
        photoSlot: 'pod',
        photoUrl: podImgRef,
        driverToken: 'drv-token-0002',
        podOtp: '482913',
      }),
    });
    assert.equal(lockedOtp.res.status, 429, 'Locked OTP after 5 failures must return 429');

    const resetOtpRes = await fetchText('/api/trips/33333333-3333-4333-8333-333333333302', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', cookie: adminCookie },
      body: JSON.stringify({ action: 'reset_pod_otp' }),
    });
    assert.equal(resetOtpRes.res.status, 200);
    const freshOtp = JSON.parse(resetOtpRes.text).bundle.trip.pod_otp_code;
    assert.match(String(freshOtp), /^\d{6}$/);
    assert.equal(JSON.parse(resetOtpRes.text).bundle.trip.pod_otp_attempts, 0);

    const podOtpOk = await fetchText('/api/trips/33333333-3333-4333-8333-333333333302', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'upload_photo',
        photoSlot: 'pod',
        photoUrl: podImgRef,
        driverToken: 'drv-token-0002',
        podOtp: freshOtp,
      }),
    });
    assert.equal(podOtpOk.res.status, 200, `Valid OTP POD closure failed: ${podOtpOk.text}`);
    const closedDriverTrip = JSON.parse(podOtpOk.text).driverTrip;
    assert.equal(closedDriverTrip.pod_status, 'Digital POD');
    assert.ok(closedDriverTrip.pod_otp_verified_at);
    assert.equal(closedDriverTrip.pod_otp_code, undefined);
    console.log('✓ P1 Guardrails: Detention config, Credit hold/limit gate, and OTP-verified e-POD verified');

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
