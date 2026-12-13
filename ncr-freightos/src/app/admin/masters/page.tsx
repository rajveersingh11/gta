import React from 'react';
import {
  getFirmSettings,
  listClients,
  listTripBundles,
  listVehicles,
} from '@/lib/data/repository';
import { MastersClient } from '@/app/admin/masters/MastersClient';

export const dynamic = 'force-dynamic';

export default async function AdminMastersPage() {
  const [clients, vehicles, bundles, firm] = await Promise.all([
    listClients(),
    listVehicles(),
    listTripBundles(),
    getFirmSettings(),
  ]);

  return (
    <MastersClient
      initialClients={clients}
      initialVehicles={vehicles}
      bundles={bundles}
      initialFirm={firm}
    />
  );
}
