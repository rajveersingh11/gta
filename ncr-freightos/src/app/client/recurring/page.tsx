import React from 'react';
import { redirect } from 'next/navigation';
import { getServerSession } from '@/lib/auth/session';
import {
  getClientById,
  listClientLocations,
  listRecurringBookingTemplates,
  listTripBundles,
} from '@/lib/data/repository';
import { evaluateClientCreditGate } from '@/lib/utils/operations';
import { RecurringBookingsClient } from '@/app/client/recurring/RecurringBookingsClient';

export const dynamic = 'force-dynamic';

export default async function ClientRecurringPage() {
  const session = await getServerSession();
  if (!session || session.role !== 'client' || !session.clientId) {
    redirect('/login?portal=client&next=/client/recurring');
  }
  const [client, locations, templates, bundles] = await Promise.all([
    getClientById(session.clientId),
    listClientLocations(session.clientId),
    listRecurringBookingTemplates(session.clientId),
    listTripBundles({ clientId: session.clientId }),
  ]);
  if (!client) redirect('/login?portal=client&next=/client/recurring');
  const creditGate = evaluateClientCreditGate({ client, bundles });

  const safeTemplates = templates.map((t) => ({
    id: t.id,
    client_id: t.client_id,
    shipper_location_id: t.shipper_location_id || null,
    title: t.title,
    vehicle_type: t.vehicle_type,
    origin_hub: t.origin_hub,
    destination_hub: t.destination_hub,
    consignee_name: t.consignee_name || null,
    goods_description: t.goods_description || null,
    charged_weight_kg: t.charged_weight_kg ?? null,
    client_freight: t.client_freight,
    frequency: t.frequency,
    day_of_week: t.day_of_week ?? null,
    day_of_month: t.day_of_month ?? null,
    next_run_date: t.next_run_date,
    last_run_date: t.last_run_date || null,
    status: t.status,
    created_at: t.created_at,
    updated_at: t.updated_at,
  }));

  return (
    <RecurringBookingsClient
      client={client}
      locations={locations}
      initialTemplates={safeTemplates}
      defaultRunDate={new Date().toISOString().slice(0, 10)}
      creditGate={creditGate}
    />
  );
}
