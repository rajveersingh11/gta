import React from 'react';
import {
  getFirmSettings,
  listClients,
  listTripBundles,
} from '@/lib/data/repository';
import { BillingClient } from '@/app/admin/billing/BillingClient';

export const dynamic = 'force-dynamic';

export default async function AdminBillingPage() {
  const [bundles, clients, firm] = await Promise.all([
    listTripBundles(),
    listClients(),
    getFirmSettings(),
  ]);

  return <BillingClient bundles={bundles} clients={clients} firm={firm} />;
}
