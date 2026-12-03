import { revalidatePath } from 'next/cache';
import { timingSafeEqual } from '@/lib/ingest/auth';
import { loadCorner } from '@/lib/odds/corner-query';

export const dynamic = 'force-dynamic';
export const maxDuration = 120;
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (
    !secret ||
    !timingSafeEqual(
      request.headers.get('authorization') ?? '',
      'Bearer ' + secret,
    )
  ) {
    return Response.json({ error: 'Unauthorized' }, { status: 401 });
  }
  const forecast = await loadCorner();
  revalidatePath('/cohens-corner');
  return Response.json({
    week: forecast?.week ?? null,
    season: forecast?.season,
  });
}
