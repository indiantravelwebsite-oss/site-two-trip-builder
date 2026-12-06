/**
 * Trip-request intake (server only). Writes to the same tables the AtlasDore admin reads
 * (trip_requests + trip_request_activities), through the Neon serverless HTTP driver from the Worker,
 * which is the connection pattern the existing apps use. The connection string is a Worker secret.
 *
 * - One SQL statement inserts the request and its activity links (data-modifying CTE), so a request
 *   never lands without its activities or the reverse.
 * - Only active activities of the chosen destination are linked; anything else is rejected up front.
 * - An identical request (same email, destination, dates) received in the last 15 minutes is returned
 *   instead of inserting a second row: covers retries after a lost response and double submits.
 */
import { INTAKE_ENV } from 'astro:env/server';
import { db, getPlace } from './catalogue';
import type { TripRequestInput } from '../journey/contract';

export type IntakeResult =
  | { ok: true; id: string; duplicate: boolean; linked: number; environment: 'test' | 'production' }
  | { ok: false; status: number; message: string; unavailable?: string[] };

export async function submitTripRequest(input: TripRequestInput): Promise<IntakeResult> {
  const sql = await db();
  if (!sql) return { ok: false, status: 503, message: 'Trip requests are not being received on this deployment yet. Nothing was sent.' };
  const env = INTAKE_ENV === 'test' ? 'test' : 'production';

  const place = await getPlace(input.destination);
  if (!place) return { ok: false, status: 400, message: 'That destination is not one we currently plan.' };

  const ids = [...new Set(input.activityIds)];
  if (ids.length) {
    const rows = (await sql`select id from activities where id = any(${ids}::uuid[]) and is_active and destination_id = ${place.slug}`) as { id: string }[];
    const ok = new Set(rows.map((r) => r.id));
    const unavailable = ids.filter((id) => !ok.has(id));
    if (unavailable.length) return { ok: false, status: 409, message: 'Some chosen experiences are no longer offered for this destination.', unavailable };
  }

  const email = input.email.trim();
  const existing = (await sql`select id from trip_requests
    where lower(email) = lower(${email}) and destination = ${place.label}
      and start_date = ${input.startDate}::date and end_date = ${input.endDate}::date
      and created_at > now() - interval '15 minutes'
    order by created_at desc limit 1`) as { id: string }[];
  if (existing[0]) return { ok: true, id: existing[0].id, duplicate: true, linked: ids.length, environment: env };

  const rows = (await sql`
    with t as (
      insert into trip_requests (origin, destination, nationality, start_date, end_date, adults, kids,
        airline_preference, hotel_preference, flight_class, visa_status, passenger_name, email,
        phone_country_code, phone_number)
      values (${input.origin.trim()}, ${place.label}, ${input.nationality}, ${input.startDate}::date, ${input.endDate}::date,
        ${input.adults}, ${input.kids}, ${input.airlinePreference}, ${input.hotelPreference}, ${input.flightClass},
        ${input.visaStatus}, ${input.passengerName.trim()}, ${email}, ${input.phoneCountryCode}, ${input.phoneNumber.trim()})
      returning id
    ), links as (
      insert into trip_request_activities (trip_request_id, activity_id)
      select t.id, a.id from t join activities a on a.id = any(${ids}::uuid[]) and a.is_active and a.destination_id = ${place.slug}
      returning activity_id
    )
    select t.id, (select count(*) from links)::int as linked from t`) as { id: string; linked: number }[];
  return { ok: true, id: rows[0].id, duplicate: false, linked: rows[0].linked, environment: env };
}
