import { SessionContext, TripBundle, Vehicle } from '@/types/freight';

export function hasPartnerIdentity(session: SessionContext): boolean {
  return Boolean(session.fleetId || session.ownerPan || session.ownerPhone || session.phone);
}

export function ownsVehicle(session: SessionContext, vehicle: Vehicle | null): boolean {
  if (!vehicle) return false;
  if (session.fleetId && vehicle.fleet_id) {
    return session.fleetId === vehicle.fleet_id;
  }
  return Boolean(
    (session.ownerPan && vehicle.owner_pan === session.ownerPan) ||
      ((session.ownerPhone || session.phone) &&
        vehicle.owner_phone === (session.ownerPhone || session.phone))
  );
}

export function toClientTripBundle(bundle: TripBundle) {
  const clientTrip = { ...bundle.trip, driver_token: '' };
  return {
    trip: clientTrip,
    client: bundle.client,
    vehicle: bundle.vehicle
      ? {
          vehicle_number: bundle.vehicle.vehicle_number,
          vehicle_type: bundle.vehicle.vehicle_type,
          rc_verified_mparivahan: bundle.vehicle.rc_verified_mparivahan,
          bs6_ncr_compliant: bundle.vehicle.bs6_ncr_compliant,
        }
      : null,
    financials: {
      invoice_no: bundle.financials.invoice_no,
      invoice_date: bundle.financials.invoice_date,
      due_date: bundle.financials.due_date,
      client_freight: bundle.financials.client_freight,
      client_halting: bundle.financials.client_halting,
      extra_charges: bundle.financials.extra_charges,
      total_client_bill: bundle.financials.total_client_bill,
      client_adv_recd: bundle.financials.client_adv_recd,
      client_bal_recd: bundle.financials.client_bal_recd,
      client_pending: bundle.financials.client_pending,
    },
  };
}

export function toPartnerTripBundle(bundle: TripBundle) {
  const assigned = Boolean(bundle.trip.vehicle_id);
  return {
    trip: {
      id: bundle.trip.id,
      lr_number: bundle.trip.lr_number,
      trip_date: bundle.trip.trip_date,
      vehicle_id: bundle.trip.vehicle_id,
      driver_name: assigned ? bundle.trip.driver_name : '',
      driver_phone: assigned ? bundle.trip.driver_phone : '',
      driver_dl_no: assigned ? bundle.trip.driver_dl_no : null,
      driver_token: assigned ? bundle.trip.driver_token : '',
      origin_hub: bundle.trip.origin_hub,
      destination_hub: bundle.trip.destination_hub,
      goods_description: bundle.trip.goods_description,
      charged_weight_kg: bundle.trip.charged_weight_kg,
      bolt_seal_number: assigned ? bundle.trip.bolt_seal_number : null,
      expected_delivery_at: bundle.trip.expected_delivery_at,
      reported_at: bundle.trip.reported_at,
      unloaded_at: bundle.trip.unloaded_at,
      detention_free_hours: bundle.trip.detention_free_hours ?? 24,
      pod_status: bundle.trip.pod_status,
      pod_otp_required: Boolean(
        bundle.trip.pod_otp_code && !bundle.trip.pod_otp_verified_at
      ),
      pod_otp_verified_at: bundle.trip.pod_otp_verified_at || null,
      kyc_complete: bundle.trip.kyc_complete,
      empty_photo_url: assigned ? bundle.trip.empty_photo_url : null,
      loading_50_photo_url: assigned ? bundle.trip.loading_50_photo_url : null,
      loading_100_photo_url: assigned ? bundle.trip.loading_100_photo_url : null,
      seal_photo_url: assigned ? bundle.trip.seal_photo_url : null,
      pod_photo_url: assigned ? bundle.trip.pod_photo_url : null,
    },
    client: {
      company_name: bundle.client.company_name,
      industrial_hub: bundle.client.industrial_hub,
    },
    vehicle: bundle.vehicle
      ? {
          vehicle_number: bundle.vehicle.vehicle_number,
          vehicle_type: bundle.vehicle.vehicle_type,
          owner_name: bundle.vehicle.owner_name,
          owner_pan: bundle.vehicle.owner_pan,
          owner_phone: bundle.vehicle.owner_phone,
          rc_verified_mparivahan: bundle.vehicle.rc_verified_mparivahan,
          bs6_ncr_compliant: bundle.vehicle.bs6_ncr_compliant,
        }
      : null,
    financials: {
      truck_hire: bundle.financials.truck_hire,
      truck_halting: bundle.financials.truck_halting,
      total_truck_pay: bundle.financials.total_truck_pay,
      truck_adv_paid: bundle.financials.truck_adv_paid,
      truck_bal_paid: bundle.financials.truck_bal_paid,
      truck_pending: bundle.financials.truck_pending,
      client_adv_ready:
        bundle.financials.client_adv_recd >=
        Math.round(bundle.financials.truck_hire * 0.8),
    },
    payment_events: bundle.payment_events.filter((event) =>
      event.event_type.startsWith('TRUCK_')
    ),
  };
}
