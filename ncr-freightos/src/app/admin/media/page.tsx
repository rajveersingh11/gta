import React from 'react';
import { getMediaCapabilities, getMediaSlotStatuses } from '@/lib/media/studioStorage';
import { MediaStudioClient } from '@/app/admin/media/MediaStudioClient';

export const dynamic = 'force-dynamic';

export default async function AdminMediaPage() {
  const [slots, capabilities] = await Promise.all([
    getMediaSlotStatuses(),
    Promise.resolve(getMediaCapabilities()),
  ]);

  return <MediaStudioClient initialSlots={slots} capabilities={capabilities} />;
}
