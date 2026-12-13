import { NextResponse } from 'next/server';
import { getServerSession } from '@/lib/auth/session';
import { getFirmSettings, updateFirmSettings } from '@/lib/data/repository';
import { FirmSettings } from '@/types/freight';

export async function GET() {
  try {
    const settings = await getFirmSettings();
    return NextResponse.json({ settings });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to load settings' },
      { status: 500 }
    );
  }
}

export async function PATCH(req: Request) {
  try {
    const session = await getServerSession();
    if (!session) {
      return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
    }
    if (session.role !== 'admin') {
      return NextResponse.json({ error: 'Admin access required' }, { status: 403 });
    }
    const patch = (await req.json()) as Partial<FirmSettings>;
    const updated = await updateFirmSettings(patch);
    return NextResponse.json({ settings: updated });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to update settings' },
      { status: 500 }
    );
  }
}
