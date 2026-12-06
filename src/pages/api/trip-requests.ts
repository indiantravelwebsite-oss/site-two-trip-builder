import type { APIRoute } from 'astro';
import { validate, isoToday, type TripRequestInput, type FieldErrors } from '../../journey/contract';
import { getPlace } from '../../lib/catalogue';
import { submitTripRequest } from '../../lib/intake';

const json = (body: unknown, status: number) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });

/** POST a trip request. Contract and validation: src/journey/contract.ts. Never logs contact details. */
export const POST: APIRoute = async ({ request, url }) => {
  const origin = request.headers.get('origin');
  if (origin && new URL(origin).host !== url.host) return json({ ok: false, message: 'Requests are only accepted from this site.' }, 403);
  if (!(request.headers.get('content-type') ?? '').includes('application/json')) return json({ ok: false, message: 'Send the request as JSON.' }, 415);
  const raw = await request.text();
  if (raw.length > 16_000) return json({ ok: false, message: 'The request is too large.' }, 413);

  let body: Partial<TripRequestInput>;
  try { body = JSON.parse(raw); } catch { return json({ ok: false, message: 'The request could not be read.' }, 400); }

  const input: TripRequestInput = {
    origin: String(body.origin ?? ''), destination: String(body.destination ?? ''), nationality: String(body.nationality ?? ''),
    startDate: String(body.startDate ?? ''), endDate: String(body.endDate ?? ''),
    adults: Number(body.adults), kids: Number(body.kids ?? 0),
    airlinePreference: String(body.airlinePreference ?? ''), hotelPreference: String(body.hotelPreference ?? ''),
    flightClass: String(body.flightClass ?? ''), visaStatus: String(body.visaStatus ?? ''),
    passengerName: String(body.passengerName ?? ''), email: String(body.email ?? ''),
    phoneCountryCode: String(body.phoneCountryCode ?? ''), phoneNumber: String(body.phoneNumber ?? ''),
    activityIds: Array.isArray(body.activityIds) ? body.activityIds.map(String) : [],
  };
  const known = await getPlace(input.destination);
  // one day of tolerance for visitors whose local date is behind the server's
  const errors: FieldErrors = validate(input, { today: isoToday(-1), knownDestination: () => !!known });
  if (Object.keys(errors).length) return json({ ok: false, message: 'Some answers need another look.', errors }, 400);

  try {
    const r = await submitTripRequest(input);
    if (!r.ok) return json({ ok: false, message: r.message, unavailable: r.unavailable, errors: r.unavailable ? { activityIds: r.message } : undefined }, r.status);
    return json({ ok: true, id: r.id, reference: r.id.slice(0, 8).toUpperCase(), duplicate: r.duplicate, environment: r.environment }, r.duplicate ? 200 : 201);
  } catch (err) {
    console.error('trip-request insert failed', (err as Error)?.message);
    return json({ ok: false, message: 'We couldn’t save your request just now. Your answers are still here; please try again.' }, 500);
  }
};

export const GET: APIRoute = () => json({ ok: false, message: 'Use POST.' }, 405);
