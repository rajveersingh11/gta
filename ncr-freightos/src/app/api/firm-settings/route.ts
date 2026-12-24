import { NextResponse } from 'next/server';
import { enforceApiRateLimit } from '@/lib/api/rateLimit';
import { recordOperationalAudit } from '@/lib/audit/operations';
import { getServerSession } from '@/lib/auth/session';
import { getFirmSettings, updateFirmSettings } from '@/lib/data/repository';
import { FirmSettings } from '@/types/freight';

export async function GET() {
  try {
    const session = await getServerSession();
    if (!session) {
      return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
    }
    if (session.role !== 'admin') {
      return NextResponse.json({ error: 'Admin access required' }, { status: 403 });
    }
    const settings = await getFirmSettings();
    return NextResponse.json(
      { settings },
      { headers: { 'Cache-Control': 'private, no-store' } }
    );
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
    const limited = await enforceApiRateLimit(req, 'firm-settings-write', session.uid, 20, 900);
    if (limited) return limited;
    const patch = (await req.json()) as Partial<FirmSettings>;
    if (
      patch.grap_stage !== undefined &&
      !['NONE', 'STAGE_1', 'STAGE_2', 'STAGE_3', 'STAGE_4'].includes(patch.grap_stage)
    ) {
      return NextResponse.json({ error: 'Invalid GRAP stage value' }, { status: 400 });
    }
    if (patch.detention_free_hours_default !== undefined) {
      const freeHours = Number(patch.detention_free_hours_default);
      if (!Number.isInteger(freeHours) || freeHours < 1 || freeHours > 168) {
        return NextResponse.json(
          { error: 'Default free waiting hours must be a whole number between 1 and 168.' },
          { status: 400 }
        );
      }
      patch.detention_free_hours_default = freeHours;
    }
    const updated = await updateFirmSettings(patch);
    await recordOperationalAudit(req, session, {
      action: 'FIRM_SETTINGS_UPDATED',
      entityType: 'firm_settings',
      entityId: 'default',
      details: {
        updatedFields: Object.keys(patch).sort().join(','),
      },
    });
    return NextResponse.json({ settings: updated });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to update settings' },
      { status: 500 }
    );
  }
}
