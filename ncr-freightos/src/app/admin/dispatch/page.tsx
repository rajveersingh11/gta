import React from 'react';
import {
  getFirmSettings,
  listClients,
  listQuoteLeads,
  listTripBundles,
  listVehicles,
} from '@/lib/data/repository';
import { DispatchClient } from '@/app/admin/dispatch/DispatchClient';

export const dynamic = 'force-dynamic';

export default async function AdminDispatchPage() {
  const [bundles, clients, vehicles, firm, leads] = await Promise.all([
    listTripBundles(),
    listClients(),
    listVehicles(),
    getFirmSettings(),
    listQuoteLeads(),
  ]);

  return (
    <DispatchClient
      initialBundles={bundles}
      clients={clients}
      vehicles={vehicles}
      firm={firm}
      initialLeads={leads}
    />
  );
}
