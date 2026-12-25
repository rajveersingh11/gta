import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { createClient } from '@supabase/supabase-js';

const BASE_URL = process.env.TEST_BASE_URL || 'http://127.0.0.1:3000';
const TEST_CLIENT_IP = `198.51.100.${Math.floor(Math.random() * 250) + 2}`;
const RUN_ID = `${Date.now().toString(36)}-${crypto.randomBytes(3).toString('hex')}`;
const DIGITS_4 = String(Math.floor(1000 + Math.random() * 9000));
const DIGITS_6 = String(Math.floor(100000 + Math.random() * 900000));

// Minimal valid 1x1 PNG (67 bytes) for real Supabase Storage upload checks.
const TINY_PNG_BYTES = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
  'base64'
);

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

async function fetchText(url, opts = {}) {
  const options = { ...opts };
  if (
    url.startsWith('/api/') &&
    ['POST', 'PUT', 'PATCH', 'DELETE'].includes((options.method || 'GET').toUpperCase())
  ) {
    options.headers = new Headers(options.headers || {});
    if (!options.headers.has('origin')) {
      options.headers.set('origin', BASE_URL);
    }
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

function parseStorageRef(storageRef) {
  if (!storageRef || !storageRef.includes(':')) return null;
  const idx = storageRef.indexOf(':');
  return {
    bucket: storageRef.slice(0, idx),
    path: storageRef.slice(idx + 1),
  };
}

async function run() {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() || '';
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() || '';
  if (!supabaseUrl || !serviceKey) {
    throw new Error(
      'NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required (run via npm run verify:supabase).'
    );
  }

  const sb = createClient(supabaseUrl, serviceKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  console.log(`Verifying live-Supabase NCR FreightOS at ${BASE_URL} (run=${RUN_ID})...`);

  const created = {
    userIds: [],
    clientIds: [],
    tripIds: [],
    locationIds: [],
    driverIds: [],
    vehicleIds: [],
    fleetIds: [],
    storageObjects: [],
  };

  try {
    // 1. Health check must confirm SUPABASE mode
    const health = await fetchText('/api/health');
    assert.equal(health.res.status, 200, `Health check failed: ${health.text}`);
    const healthJson = JSON.parse(health.text);
    assert.equal(healthJson.mode, 'SUPABASE', `Expected SUPABASE mode, got ${healthJson.mode}`);
    assert.equal(healthJson.status, 'healthy', `Expected healthy status: ${health.text}`);
    assert.equal(healthJson.ok, true, 'Expected ok === true');
    console.log('✓ /api/health confirmed SUPABASE mode & DB reachability');

    // 2. Public pages + compiled CSS
    for (const r of ['/', '/services', '/compliance', '/track', '/contact', '/login', '/signup']) {
      const { res, text } = await fetchText(r);
      assert.equal(res.status, 200, `Expected 200 for ${r}, got ${res.status}`);
      if (r === '/') {
        const cssMatches = [...text.matchAll(/href="(\/_next\/static\/[^"]+\.css[^"]*)"/g)];
        assert.ok(cssMatches.length > 0, 'Expected compiled CSS link on /');
      }
    }
    console.log('✓ Public routes & compiled CSS verified');

    // 3. Unauthenticated guards & cross-origin rejection
    for (const guarded of ['/admin/dispatch', '/admin/notifications', '/client/book', '/partner/loads']) {
      const res = await fetch(`${BASE_URL}${guarded}`, { redirect: 'manual' });
      assert.equal(res.status, 307, `Expected 307 for ${guarded}, got ${res.status}`);
    }
    const crossOrigin = await fetch(`${BASE_URL}/api/leads`, {
      method: 'POST',
      headers: { origin: 'https://untrusted.example', 'content-type': 'application/json' },
      body: JSON.stringify({}),
    });
    assert.equal(crossOrigin.status, 403);
    console.log('✓ Auth redirects & origin checks verified');

    // 4. Create ephemeral Admin in portal_users + login
    const adminId = crypto.randomUUID();
    const adminEmail = `e2e-admin-${RUN_ID}@ncrfreightos.invalid`;
    const adminPassword = `E2E!Admin#${RUN_ID}99`;
    const { error: adminInsertErr } = await sb.from('portal_users').insert({
      id: adminId,
      email: adminEmail,
      display_name: `E2E Admin ${RUN_ID}`,
      password_hash: hashPassword(adminPassword),
      role: 'admin',
      is_active: true,
    });
    if (adminInsertErr) throw new Error(`Failed to seed ephemeral admin: ${adminInsertErr.message}`);
    created.userIds.push(adminId);

    const adminLogin = await fetchText('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: adminEmail, password: adminPassword, portalRole: 'admin' }),
    });
    assert.equal(adminLogin.res.status, 200, `Ephemeral admin login failed: ${adminLogin.text}`);
    const adminCookie = extractCookie(adminLogin.res);
    assert.ok(adminCookie, 'Expected admin session cookie');
    console.log('✓ Ephemeral Admin authenticated against live Postgres');

    // 5. Signup ephemeral Client & Partner
    const clientEmail = `e2e-client-${RUN_ID}@testfactory.invalid`;
    const clientSignup = await fetchText('/api/auth/signup', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        role: 'client',
        displayName: `E2E Client ${RUN_ID}`,
        email: clientEmail,
        phone: `+919811${DIGITS_6}`,
        password: 'Password123',
        companyName: `E2E Packaging ${RUN_ID}`,
        gstin: `09AABCE${DIGITS_4}F1Z9`,
        industrialHub: 'Noida Sector 63',
        billingAddress: 'Plot 1, Sector 63, Noida, UP',
      }),
    });
    assert.equal(clientSignup.res.status, 201, `Client signup failed: ${clientSignup.text}`);
    const clientPayload = JSON.parse(clientSignup.text);
    const clientCookie = extractCookie(clientSignup.res);
    const clientId = clientPayload.client.id;
    created.userIds.push(clientPayload.session.uid);
    created.clientIds.push(clientId);

    // Duplicate GSTIN must return 409
    const dupGstin = await fetchText('/api/auth/signup', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        role: 'client',
        displayName: `Dup Client ${RUN_ID}`,
        email: `dup-client-${RUN_ID}@testfactory.invalid`,
        phone: `+919811${DIGITS_6}`,
        password: 'Password123',
        companyName: `Dup Packaging ${RUN_ID}`,
        gstin: `09AABCE${DIGITS_4}F1Z9`,
        industrialHub: 'Noida Sector 63',
        billingAddress: 'Plot 1, Sector 63, Noida, UP',
      }),
    });
    assert.equal(dupGstin.res.status, 409, `Expected 409 on duplicate GSTIN, got ${dupGstin.res.status}`);

    const partnerEmail = `e2e-partner-${RUN_ID}@testfleet.invalid`;
    const partnerSignup = await fetchText('/api/auth/signup', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        role: 'partner',
        displayName: `E2E Fleet ${RUN_ID}`,
        email: partnerEmail,
        phone: `+919822${DIGITS_6}`,
        password: 'Password123',
        ownerPan: `ABCPM${DIGITS_4}K`,
        vehicleNumber: `UP16EZ${DIGITS_4}`,
        vehicleType: '32ft MXL',
        bankAccountNo: '123456789012',
        bankIfsc: 'HDFC0000123',
      }),
    });
    assert.equal(partnerSignup.res.status, 201, `Partner signup failed: ${partnerSignup.text}`);
    const partnerPayload = JSON.parse(partnerSignup.text);
    const partnerCookie = extractCookie(partnerSignup.res);
    created.userIds.push(partnerPayload.session.uid);
    if (partnerPayload.vehicle?.id) created.vehicleIds.push(partnerPayload.vehicle.id);
    if (partnerPayload.fleet?.id) created.fleetIds.push(partnerPayload.fleet.id);

    // Cross-role isolation check
    const clientAdminAttempt = await fetchText('/api/admin/notifications', {
      headers: { cookie: clientCookie },
    });
    assert.equal(clientAdminAttempt.res.status, 403);
    console.log('✓ Ephemeral Client & Partner onboarded + cross-role isolation verified');

    // 6. Client saved location + Partner vehicle/driver
    const locRes = await fetchText('/api/client/locations', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', cookie: clientCookie },
      body: JSON.stringify({
        name: `E2E Plant ${RUN_ID}`,
        address: 'Plot 7, Sector 63, Noida',
        city: 'Noida',
        contactName: 'Gate Incharge',
        contactPhone: '+919812345678',
      }),
    });
    assert.equal(locRes.res.status, 201, `Save location failed: ${locRes.text}`);
    const locationId = JSON.parse(locRes.text).location.id;
    created.locationIds.push(locationId);

    const vehRes = await fetchText('/api/vehicles', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', cookie: partnerCookie },
      body: JSON.stringify({
        vehicle_number: `UP16E2E${DIGITS_4}`,
        vehicle_type: '32ft MXL',
        owner_name: `E2E Fleet ${RUN_ID}`,
        owner_pan: `ABCPM${DIGITS_4}K`,
        owner_phone: `+919822${DIGITS_6}`,
        bank_account_no: '123456789012',
        bank_ifsc: 'HDFC0000123',
      }),
    });
    assert.equal(vehRes.res.status, 201, `Vehicle create failed: ${vehRes.text}`);
    const vehicleId = JSON.parse(vehRes.text).vehicle.id;
    created.vehicleIds.push(vehicleId);

    const drvRes = await fetchText('/api/drivers', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', cookie: partnerCookie },
      body: JSON.stringify({
        driver_name: `E2E Driver ${RUN_ID}`,
        driver_phone: `+919833${DIGITS_6}`,
        driver_dl_no: `UP162026${DIGITS_6}`,
      }),
    });
    assert.equal(drvRes.res.status, 201, `Driver create failed: ${drvRes.text}`);
    const driverId = JSON.parse(drvRes.text).driver.id;
    created.driverIds.push(driverId);

    // 7. P1 Credit Gate in live Postgres
    const setLimitRes = await fetchText('/api/clients', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', cookie: adminCookie },
      body: JSON.stringify({ client_id: clientId, credit_limit_inr: 5000, credit_hold: false }),
    });
    assert.equal(setLimitRes.res.status, 200, `Credit limit update failed: ${setLimitRes.text}`);

    const clientBlocked = await fetchText('/api/trips', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', cookie: clientCookie },
      body: JSON.stringify({
        client_id: clientId,
        shipper_location_id: locationId,
        driver_name: `E2E Driver ${RUN_ID}`,
        driver_phone: `+919833${DIGITS_6}`,
        origin_hub: 'Noida Sector 63',
        destination_hub: 'Jaipur',
        client_freight: 10000,
        truck_hire: 8500,
      }),
    });
    assert.equal(clientBlocked.res.status, 402, `Expected 402 credit block, got ${clientBlocked.res.status}`);

    const adminNeedsOverride = await fetchText('/api/trips', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', cookie: adminCookie },
      body: JSON.stringify({
        client_id: clientId,
        vehicle_id: vehicleId,
        driver_id: driverId,
        driver_name: `E2E Driver ${RUN_ID}`,
        driver_phone: `+919833${DIGITS_6}`,
        origin_hub: 'Noida Sector 63',
        destination_hub: 'Jaipur',
        client_freight: 10000,
        truck_hire: 8500,
      }),
    });
    assert.equal(adminNeedsOverride.res.status, 409, `Expected 409 override prompt, got ${adminNeedsOverride.res.status}`);

    const adminCreated = await fetchText('/api/trips', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', cookie: adminCookie },
      body: JSON.stringify({
        client_id: clientId,
        vehicle_id: vehicleId,
        driver_id: driverId,
        driver_name: `E2E Driver ${RUN_ID}`,
        driver_phone: `+919833${DIGITS_6}`,
        origin_hub: 'Noida Sector 63',
        destination_hub: 'Jaipur',
        client_freight: 10000,
        truck_hire: 8500,
        detention_free_hours: 12,
        admin_credit_override: true,
        waypoints: [
          { stop_type: 'PICKUP', location_name: 'Noida Plant A', city: 'Noida' },
          { stop_type: 'DROP', location_name: 'Jaipur Depot B', city: 'Jaipur' },
        ],
      }),
    });
    assert.equal(adminCreated.res.status, 201, `Admin override trip failed: ${adminCreated.text}`);
    const createdBundle = JSON.parse(adminCreated.text).bundle;
    const trip = createdBundle.trip;
    created.tripIds.push(trip.id);
    assert.equal(trip.detention_free_hours, 12);
    assert.match(String(trip.pod_otp_code), /^\d{6}$/);
    assert.equal(createdBundle.waypoints?.length, 2, 'Expected 2 waypoints on created trip');
    console.log('✓ P1 Credit Gate (402 / 409 / override 201) & P3.3 waypoints verified in live Postgres');

    // P3.3 Driver waypoint arrive/depart
    const wpId = createdBundle.waypoints[0].id;
    const wpArrive = await fetchText(`/api/trips/${trip.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'update_waypoint',
        waypointId: wpId,
        waypointEvent: 'arrive',
        driverToken: trip.driver_token,
      }),
    });
    assert.equal(wpArrive.res.status, 200, `Waypoint arrive failed: ${wpArrive.text}`);
    assert.ok(JSON.parse(wpArrive.text).driverTrip.waypoints[0].arrived_at);

    const wpDepart = await fetchText(`/api/trips/${trip.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'update_waypoint',
        waypointId: wpId,
        waypointEvent: 'depart',
        driverToken: trip.driver_token,
      }),
    });
    assert.equal(wpDepart.res.status, 200, `Waypoint depart failed: ${wpDepart.text}`);
    assert.ok(JSON.parse(wpDepart.text).driverTrip.waypoints[0].departed_at);
    console.log('✓ P3.3 Driver multi-stop waypoint arrive/depart verified');

    // 8. Privacy projections across Driver, Partner, and Public /api/track
    const drvLookup = await fetchText('/api/driver/lookup', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        lrNumber: trip.lr_number,
        driverPhone: trip.driver_phone,
      }),
    });
    assert.equal(drvLookup.res.status, 200, `Driver lookup failed: ${drvLookup.text}`);

    const drvPage = await fetchText(
      `/driver/trip/${trip.id}?token=${encodeURIComponent(trip.driver_token)}`
    );
    assert.equal(drvPage.res.status, 200, `Driver page failed: ${drvPage.res.status}`);
    assert.ok(!drvPage.text.includes(trip.pod_otp_code), 'Driver page must NOT leak pod_otp_code');
    assert.ok(!drvPage.text.includes('client_freight'), 'Driver page must NOT leak client_freight');

    const partnerTrips = await fetchText('/api/trips', { headers: { cookie: partnerCookie } });
    assert.equal(partnerTrips.res.status, 200);
    assert.ok(!partnerTrips.text.includes(trip.pod_otp_code), 'Partner trips must NOT leak pod_otp_code');

    const publicTrack = await fetchText(`/api/track?lr=${encodeURIComponent(trip.lr_number)}`);
    assert.equal(publicTrack.res.status, 200);
    assert.ok(!publicTrack.text.includes(trip.pod_otp_code), 'Public track must NOT leak pod_otp_code');
    console.log('✓ Role-isolated OTP & zero-rate privacy verified');

    // 9. P2.1 Driver Expense Claim + Admin Approval (before POD closure)
    const expenseForm = new FormData();
    expenseForm.append('tripId', trip.id);
    expenseForm.append('driverToken', trip.driver_token);
    expenseForm.append('category', 'FUEL');
    expenseForm.append('amount', '1450');
    expenseForm.append('description', `E2E Diesel refill ${RUN_ID}`);
    expenseForm.append('evidence', new Blob([TINY_PNG_BYTES], { type: 'image/png' }), 'receipt.png');

    const expenseRes = await fetchText('/api/driver/expenses', {
      method: 'POST',
      body: expenseForm,
    });
    assert.equal(expenseRes.res.status, 201, `Driver expense failed: ${expenseRes.text}`);
    const expenseJson = JSON.parse(expenseRes.text);
    assert.equal(expenseJson.cost.status, 'PENDING');
    if (expenseJson.cost.evidence_ref) {
      const parsedRef = parseStorageRef(expenseJson.cost.evidence_ref);
      if (parsedRef) created.storageObjects.push(parsedRef);
    }

    const approveCostRes = await fetchText('/api/admin/fleet-analytics', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', cookie: adminCookie },
      body: JSON.stringify({ action: 'approveCost', id: expenseJson.cost.id, note: 'E2E verified' }),
    });
    assert.equal(approveCostRes.res.status, 200, `Approve cost failed: ${approveCostRes.text}`);
    console.log('✓ P2.1 Driver Expense Claim + Receipt Storage + Admin Approval verified');

    // 10. e-POD OTP 5-attempt lockout, Admin reset, Supabase Storage upload & Digital POD closure
    const uploadForm = new FormData();
    uploadForm.append('file', new Blob([TINY_PNG_BYTES], { type: 'image/png' }), 'pod.png');
    uploadForm.append('bucket', 'pod-photos');
    uploadForm.append('key', 'pod');
    uploadForm.append('tripId', trip.id);
    uploadForm.append('driverToken', trip.driver_token);

    const storageUpload = await fetchText('/api/storage/upload', {
      method: 'POST',
      body: uploadForm,
    });
    assert.equal(storageUpload.res.status, 200, `Supabase storage upload failed: ${storageUpload.text}`);
    const storageJson = JSON.parse(storageUpload.text);
    const parsedPodRef = parseStorageRef(storageJson.storageRef);
    if (parsedPodRef) created.storageObjects.push(parsedPodRef);

    const wrongOtp = trip.pod_otp_code === '000000' ? '111111' : '000000';
    for (let i = 0; i < 5; i += 1) {
      const badTry = await fetchText(`/api/trips/${trip.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'upload_photo',
          photoSlot: 'pod',
          photoUrl: storageJson.storageRef,
          driverToken: trip.driver_token,
          podOtp: wrongOtp,
        }),
      });
      assert.equal(badTry.res.status, 400, `Expected 400 on wrong OTP #${i + 1}`);
    }
    const lockedTry = await fetchText(`/api/trips/${trip.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'upload_photo',
        photoSlot: 'pod',
        photoUrl: storageJson.storageRef,
        driverToken: trip.driver_token,
        podOtp: trip.pod_otp_code,
      }),
    });
    assert.equal(lockedTry.res.status, 429, `Expected 429 after 5 failed OTPs, got ${lockedTry.res.status}`);

    const resetOtp = await fetchText(`/api/trips/${trip.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', cookie: adminCookie },
      body: JSON.stringify({ action: 'reset_pod_otp' }),
    });
    assert.equal(resetOtp.res.status, 200, `Admin reset OTP failed: ${resetOtp.text}`);
    const newOtp = JSON.parse(resetOtp.text).bundle.trip.pod_otp_code;
    assert.match(String(newOtp), /^\d{6}$/);

    const goodPod = await fetchText(`/api/trips/${trip.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'upload_photo',
        photoSlot: 'pod',
        photoUrl: storageJson.storageRef,
        driverToken: trip.driver_token,
        podOtp: newOtp,
      }),
    });
    assert.equal(goodPod.res.status, 200, `Valid POD upload failed: ${goodPod.text}`);
    assert.equal(JSON.parse(goodPod.text).driverTrip.pod_status, 'Digital POD');
    console.log('✓ e-POD OTP 5-attempt lockout, Admin reset, Supabase Storage upload & Digital POD verified');

    // 11. P2.2 & P2.3 Admin Notifications Diagnostics & Scan Dispatch
    const notifList = await fetchText('/api/admin/notifications', {
      headers: { cookie: adminCookie },
    });
    assert.equal(notifList.res.status, 200, `Notifications GET failed: ${notifList.text}`);
    assert.equal(
      notifList.res.headers.get('cache-control'),
      'no-store',
      'Expected Cache-Control: no-store on authenticated /api/* response'
    );
    const notifPayload = JSON.parse(notifList.text);
    assert.equal(typeof notifPayload.providerStatus?.webhookConfigured, 'boolean');

    const dispatchNow = await fetchText('/api/admin/notifications', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', cookie: adminCookie },
      body: JSON.stringify({ action: 'dispatchNow' }),
    });
    assert.equal(dispatchNow.res.status, 200, `Notifications dispatchNow failed: ${dispatchNow.text}`);
    assert.equal(JSON.parse(dispatchNow.text).success, true);
    console.log('✓ P2.2/P2.3 Outbox diagnostics & on-demand compliance/reminder scan verified');

    // 12. P3.1 Fleet Analytics expiringVehicleDocs & P3.2 Recurring Cron endpoint
    const fleetAnalytics = await fetchText('/api/admin/fleet-analytics?days=30', {
      headers: { cookie: adminCookie },
    });
    assert.equal(fleetAnalytics.res.status, 200, `Fleet analytics failed: ${fleetAnalytics.text}`);
    assert.ok(
      Array.isArray(JSON.parse(fleetAnalytics.text).expiringVehicleDocs),
      'Expected expiringVehicleDocs array in fleet analytics'
    );

    const cronSecret =
      process.env.RECURRING_CRON_SECRET?.trim() ||
      process.env.NOTIFICATION_CRON_SECRET?.trim() ||
      '';
    // Verify originless server-to-server cron POST bypasses proxy origin check.
    const recurringCron = await fetch(`${BASE_URL}/api/cron/recurring-bookings`, {
      method: 'POST',
      headers: {
        'x-real-ip': TEST_CLIENT_IP,
        ...(cronSecret ? { authorization: `Bearer ${cronSecret}` } : {}),
      },
    });
    const recurringCronText = await recurringCron.text();
    if (cronSecret) {
      assert.equal(recurringCron.status, 200, `Recurring cron failed: ${recurringCronText}`);
      assert.equal(JSON.parse(recurringCronText).ok, true);
    } else {
      assert.equal(
        recurringCron.status,
        401,
        `Expected fail-closed 401 when cron secret is unset, got ${recurringCron.status}`
      );
    }
    console.log('✓ P3.1 Fleet compliance expiries & P3.2 recurring booking cron verified');

    console.log('\nALL LIVE-SUPABASE E2E CHECKS PASSED.');
  } finally {
    console.log('Cleaning up ephemeral Supabase test records...');
    for (const obj of created.storageObjects) {
      await sb.storage.from(obj.bucket).remove([obj.path]).catch(() => {});
    }
    if (created.tripIds.length) {
      await sb.from('trip_costs').delete().in('trip_id', created.tripIds);
      await sb.from('trip_notifications').delete().in('trip_id', created.tripIds);
      await sb.from('trips').delete().in('id', created.tripIds);
    }
    if (created.locationIds.length) {
      await sb.from('client_locations').delete().in('id', created.locationIds);
    }
    if (created.driverIds.length) {
      await sb.from('drivers').delete().in('id', created.driverIds);
    }
    if (created.vehicleIds.length) {
      await sb.from('vehicles').delete().in('id', created.vehicleIds);
    }
    if (created.clientIds.length) {
      await sb.from('clients').delete().in('id', created.clientIds);
    }
    if (created.userIds.length) {
      const { data: memberships } = await sb
        .from('fleet_members')
        .select('fleet_id')
        .in('user_id', created.userIds);
      const memberFleetIds = (memberships || []).map((m) => m.fleet_id);
      const allFleetIds = [...new Set([...created.fleetIds, ...memberFleetIds])];
      if (allFleetIds.length) {
        await sb.from('vehicles').delete().in('fleet_id', allFleetIds);
        await sb.from('drivers').delete().in('fleet_id', allFleetIds);
        await sb.from('fleet_members').delete().in('fleet_id', allFleetIds);
        await sb.from('fleets').delete().in('id', allFleetIds);
      }
      await sb.from('auth_sessions').delete().in('user_id', created.userIds);
      await sb.from('portal_users').delete().in('id', created.userIds);
    }
    console.log('Cleanup complete.');
  }
}

run().catch((err) => {
  console.error('\nLIVE-SUPABASE E2E VERIFICATION FAILED:', err);
  process.exit(1);
});
