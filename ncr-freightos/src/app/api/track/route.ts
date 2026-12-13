import { NextResponse } from 'next/server';
import { lookupPublicTripStatus } from '@/lib/data/repository';

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const lr = searchParams.get('lr') || '';
  if (!lr.trim()) {
    return NextResponse.json({ error: 'LR number is required' }, { status: 400 });
  }
  const status = await lookupPublicTripStatus(lr);
  if (!status) {
    return NextResponse.json(
      { error: `No active consignment found for LR "${lr.trim()}".` },
      { status: 404 }
    );
  }
  return NextResponse.json({ tracking: status });
}
