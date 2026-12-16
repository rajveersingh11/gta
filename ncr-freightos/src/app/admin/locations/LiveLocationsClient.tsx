'use client';

import { useEffect, useState } from 'react';
import { MapPin, RefreshCw } from 'lucide-react';

interface TripLocation {
  tripId: string;
  lrNumber: string;
  origin: string;
  destination: string;
  vehicleNumber: string;
  latitude: number;
  longitude: number;
  accuracyMeters: number;
  recordedAt: string;
  ageMinutes: number;
}

export function LiveLocationsClient() {
  const [locations, setLocations] = useState<TripLocation[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  async function loadLocations() {
    setLoading(true);
    setError('');
    try {
      const response = await fetch('/api/admin/locations', { cache: 'no-store' });
      const payload = (await response.json()) as {
        locations?: TripLocation[];
        error?: string;
      };
      if (!response.ok || !payload.locations) {
        throw new Error(payload.error || 'Unable to load active trip locations.');
      }
      setLocations(payload.locations);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : 'Unable to load active trip locations.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    let active = true;
    fetch('/api/admin/locations', { cache: 'no-store' })
      .then(async (response) => {
        const payload = (await response.json()) as {
          locations?: TripLocation[];
          error?: string;
        };
        if (!response.ok || !payload.locations) {
          throw new Error(payload.error || 'Unable to load active trip locations.');
        }
        if (active) setLocations(payload.locations);
      })
      .catch((loadError: unknown) => {
        if (active) {
          setError(loadError instanceof Error ? loadError.message : 'Unable to load active trip locations.');
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  return (
    <section className="space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <div className="font-mono text-xs font-bold uppercase text-[#e85d3f]">Active Trips</div>
          <h1 className="mt-1 text-2xl font-extrabold text-[#24211f]">Driver Location Check-Ins</h1>
          <p className="mt-1 max-w-2xl text-sm text-stone-600">
            Locations are approximate, opt-in, trip-scoped, and visible only while the trip is in transit.
            Rows expire within six hours; refresh to see the latest check-in.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadLocations()}
          disabled={loading}
          className="inline-flex items-center gap-2 rounded-lg border border-stone-300 bg-white px-3 py-2 text-xs font-bold text-stone-700 disabled:opacity-50"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          Refresh
        </button>
      </header>

      {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-800">{error}</p>}
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        {locations.map((location) => {
          const mapUrl = new URL('https://www.openstreetmap.org/');
          mapUrl.searchParams.set('mlat', String(location.latitude));
          mapUrl.searchParams.set('mlon', String(location.longitude));
          mapUrl.hash = `map=15/${location.latitude}/${location.longitude}`;
          return (
            <article key={location.tripId} className="rounded-xl border border-stone-200 bg-white p-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="font-mono text-sm font-bold">{location.lrNumber}</div>
                  <div className="text-xs text-stone-600">{location.vehicleNumber}</div>
                </div>
                <span className={`rounded-full px-2 py-1 text-[10px] font-bold ${location.ageMinutes <= 15 ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'}`}>
                  {location.ageMinutes <= 15 ? 'Recent' : 'Stale'} · {location.ageMinutes}m
                </span>
              </div>
              <p className="mt-3 text-xs text-stone-700">{location.origin} → {location.destination}</p>
              <p className="mt-1 text-[11px] text-stone-500">
                Approx. ±{Math.round(location.accuracyMeters)} m · {new Date(location.recordedAt).toLocaleString('en-IN')}
              </p>
              <a
                href={mapUrl.toString()}
                target="_blank"
                rel="noreferrer"
                className="mt-3 inline-flex items-center gap-1.5 rounded-lg bg-[#24211f] px-3 py-2 text-xs font-bold text-white"
              >
                <MapPin className="h-3.5 w-3.5 text-[#f4d06f]" />
                Open approximate map location
              </a>
            </article>
          );
        })}
        {!loading && locations.length === 0 && (
          <p className="rounded-xl border border-dashed border-stone-300 bg-white p-6 text-sm text-stone-500 md:col-span-2 xl:col-span-3">
            No active drivers have opted into location sharing.
          </p>
        )}
      </div>
    </section>
  );
}
