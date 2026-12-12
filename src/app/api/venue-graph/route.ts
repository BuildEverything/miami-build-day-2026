import type { Place } from '../../../lib/places.ts';
import { buildVenueGraph } from '../../../lib/venue-graph.ts';

export const runtime = 'nodejs';

export async function POST(request: Request) {
  const v = await request.json().catch(() => null) as Partial<Place> | null;
  if (!v || typeof v.name !== 'string' || typeof v.lon !== 'number' || typeof v.lat !== 'number') {
    return Response.json({ error: 'venue {name, lon, lat} required' }, { status: 400 });
  }
  const venue: Place = { name: v.name.slice(0, 120), category: String(v.category ?? ''), lon: v.lon, lat: v.lat,
    address: String(v.address ?? ''), locality: String(v.locality ?? '') };
  try {
    return Response.json(await buildVenueGraph(venue, request.signal));
  } catch (error) {
    return Response.json({ error: error instanceof Error ? error.message : 'failed' }, { status: 502 });
  }
}
