import { searchPlaces } from '../../../lib/places.ts';

export const runtime = 'nodejs';

export function GET(request: Request) {
  const q = new URL(request.url).searchParams.get('q') ?? '';
  return Response.json({ places: searchPlaces(q.slice(0, 80)) });
}
