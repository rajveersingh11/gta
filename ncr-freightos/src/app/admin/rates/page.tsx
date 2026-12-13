import React from 'react';
import { getFirmSettings } from '@/lib/data/repository';
import { RatesClient } from '@/app/admin/rates/RatesClient';

export const dynamic = 'force-dynamic';

export default async function AdminRatesPage() {
  const firm = await getFirmSettings();
  return <RatesClient firm={firm} />;
}
