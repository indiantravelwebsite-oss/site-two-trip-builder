import type { APIRoute } from 'astro';
import { getPlace, listExperiences } from '../../../lib/catalogue';

/** Read-only: one destination's active experiences, shaped for the journey (src/lib/catalogue.ts toExperience). */
export const GET: APIRoute = async ({ params }) => {
  const slug = String(params.slug ?? '').toLowerCase();
  const place = /^[a-z0-9-]{2,64}$/.test(slug) ? await getPlace(slug) : null;
  if (!place) return new Response(JSON.stringify({ ok: false, message: 'Unknown destination.' }), { status: 404, headers: { 'Content-Type': 'application/json' } });
  const experiences = await listExperiences(slug);
  return new Response(JSON.stringify({ ok: true, slug, experiences }), {
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=300, s-maxage=3600' },
  });
};
