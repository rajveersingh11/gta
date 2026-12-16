import { NextResponse } from 'next/server';
import { enforceApiRateLimit } from '@/lib/api/rateLimit';
import { lookupDriverTripByLrAndPhone } from '@/lib/data/repository';

export async function POST(req: Request) {
  try {
    const limited = await enforceApiRateLimit(req, 'driver-lookup', 'public', 20, 900);
    if (limited) return limited;
    const { lrNumber, driverPhone } = (await req.json()) as {
      lrNumber?: string;
      driverPhone?: string;
    };
    if (!lrNumber || !driverPhone) {
      return NextResponse.json(
        { error: 'Enter both LR Number and Driver Mobile Number.' },
        { status: 400 }
      );
    }
    const found = await lookupDriverTripByLrAndPhone(lrNumber, driverPhone);
    if (!found) {
      return NextResponse.json(
        { error: 'No matching trip found for this LR Number and Driver Mobile.' },
        { status: 404 }
      );
    }
    return NextResponse.json({
      url: `/driver/trip/${found.tripId}?token=${encodeURIComponent(found.token)}`,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Lookup failed' },
      { status: 500 }
    );
  }
}
