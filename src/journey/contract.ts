/**
 * The trip-request contract, shared by the browser and the server so they cannot drift.
 *
 * Target: the existing production tables (travel-dreams Neon, AtlasDore db/schema.ts):
 *   trip_requests(origin varchar160, destination varchar160, nationality varchar120, start_date date,
 *     end_date date, adults int, kids int, airline_preference varchar120, hotel_preference varchar120,
 *     flight_class varchar60, visa_status varchar60, passenger_name varchar180, email varchar255,
 *     phone_country_code varchar8, phone_number varchar32, status trip_status default 'new')
 *   trip_request_activities(trip_request_id, activity_id) unique per pair, cascade on delete.
 * Every column is NOT NULL. Value vocabularies are the ones the AtlasDore builder offers and its admin
 * reads (lib/trip-builder/guardrails.ts), with the deviations noted below.
 */

export const ORIGIN_SUGGESTIONS = [
  'Mumbai, India', 'Delhi, India', 'Bangalore, India', 'Chennai, India', 'Kolkata, India', 'Hyderabad, India',
  'Pune, India', 'Ahmedabad, India', 'New York, USA', 'London, UK', 'Dubai, UAE', 'Singapore, Singapore',
] as const;

/** Stored values; labels are what the visitor reads. "Other" may carry the visitor's own wording: "Other (Canadian)". */
export const NATIONALITIES = [
  { value: 'Indian', label: 'Indian' },
  { value: 'NRI', label: 'Indian, living abroad (NRI)' },
  { value: 'South Asian', label: 'Another South Asian nationality' },
  { value: 'American', label: 'American' },
  { value: 'Other', label: 'Another nationality' },
] as const;

/** "Any" is the contract's own no-preference value. Vistara is omitted: it merged into Air India in Nov 2024. */
export const AIRLINES = [
  { value: 'Any', label: 'No preference' },
  { value: 'IndiGo', label: 'IndiGo' },
  { value: 'Air India', label: 'Air India' },
  { value: 'Emirates', label: 'Emirates' },
  { value: 'Qatar Airways', label: 'Qatar Airways' },
] as const;

export const FLIGHT_CLASSES = [
  { value: 'Economy', label: 'Economy' },
  { value: 'Business', label: 'Business' },
  { value: 'First', label: 'First' },
] as const;

/** The contract has no "no preference" for hotels, so none is offered. */
export const HOTELS = [
  { value: '3 Star', label: '3-star', note: 'Comfortable and well located' },
  { value: '4 Star', label: '4-star', note: 'More space and service' },
  { value: '5 Star', label: '5-star', note: 'Full-service luxury' },
] as const;

/**
 * The contract's two values, "Available" and "N/A". We read "N/A" as "not held yet": the planner checks
 * requirements. Nothing here infers whether a visa is needed.
 */
export const VISA = [
  { value: 'Available', label: 'I already hold a valid visa for this trip' },
  { value: 'N/A', label: 'I don’t hold one yet, or I’m not sure if I need one' },
] as const;

export const PHONE_CODES = [
  { code: '+91', label: 'India' }, { code: '+971', label: 'UAE' }, { code: '+1', label: 'US / Canada' },
  { code: '+44', label: 'UK' }, { code: '+65', label: 'Singapore' }, { code: '+61', label: 'Australia' },
  { code: '+974', label: 'Qatar' }, { code: '+966', label: 'Saudi Arabia' }, { code: '+968', label: 'Oman' },
  { code: '+965', label: 'Kuwait' }, { code: '+973', label: 'Bahrain' }, { code: '+60', label: 'Malaysia' },
  { code: '+64', label: 'New Zealand' }, { code: '+49', label: 'Germany' }, { code: '+33', label: 'France' },
  { code: '+81', label: 'Japan' }, { code: '+92', label: 'Pakistan' }, { code: '+880', label: 'Bangladesh' },
  { code: '+94', label: 'Sri Lanka' }, { code: '+977', label: 'Nepal' }, { code: '+27', label: 'South Africa' },
] as const;

export const LIMITS = { adultsMin: 1, adultsMax: 20, kidsMax: 20, activitiesMax: 30, horizonDays: 730 } as const;

/** What the browser sends to POST /api/trip-requests (same keys as the AtlasDore intake). */
export type TripRequestInput = {
  origin: string;
  destination: string; // destination slug; the server stores its "Name, Country" label
  nationality: string;
  startDate: string;
  endDate: string;
  adults: number;
  kids: number;
  airlinePreference: string;
  hotelPreference: string;
  flightClass: string;
  visaStatus: string;
  passengerName: string;
  email: string;
  phoneCountryCode: string;
  phoneNumber: string;
  activityIds: string[];
};

export type FieldErrors = Partial<Record<keyof TripRequestInput, string>>;

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ISO = /^\d{4}-\d{2}-\d{2}$/;

export function isoToday(offsetDays = 0): string {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function validDate(s: string) {
  if (!ISO.test(s)) return false;
  const d = new Date(s + 'T00:00:00Z');
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

export function digits(s: string) { return s.replace(/\D/g, ''); }

export const isNationality = (v: string) => NATIONALITIES.some((n) => n.value === v) || /^Other \(.{1,100}\)$/.test(v);

/**
 * Field-by-field validation. `today` lets the server allow for the visitor's time zone (one day earlier).
 * Returns an empty object when valid.
 */
export function validate(input: TripRequestInput, opts: { today?: string; knownDestination?: (slug: string) => boolean } = {}): FieldErrors {
  const e: FieldErrors = {};
  const today = opts.today ?? isoToday();
  const t = (s: unknown) => (typeof s === 'string' ? s.trim() : '');

  if (!t(input.destination)) e.destination = 'Choose a destination.';
  else if (opts.knownDestination && !opts.knownDestination(t(input.destination))) e.destination = 'That destination is not one we currently plan. Choose another.';

  const origin = t(input.origin);
  if (origin.length < 2) e.origin = 'Tell us which city you’ll travel from.';
  else if (origin.length > 160) e.origin = 'Keep the city name under 160 characters.';

  if (!validDate(t(input.startDate))) e.startDate = 'Choose the day you’d like to leave.';
  else if (input.startDate < today) e.startDate = 'The start date has already passed.';
  else if (input.startDate > isoToday(LIMITS.horizonDays)) e.startDate = 'We plan trips up to two years ahead.';
  if (!validDate(t(input.endDate))) e.endDate = 'Choose the day you’d like to come home.';
  else if (!e.startDate && input.endDate < input.startDate) e.endDate = 'The return date is before the start date.';

  if (!Number.isInteger(input.adults) || input.adults < LIMITS.adultsMin) e.adults = 'At least one adult travels on every trip.';
  else if (input.adults > LIMITS.adultsMax) e.adults = `For more than ${LIMITS.adultsMax} adults, mention it when we call; enter ${LIMITS.adultsMax} for now.`;
  if (!Number.isInteger(input.kids) || input.kids < 0 || input.kids > LIMITS.kidsMax) e.kids = `Enter between 0 and ${LIMITS.kidsMax} children.`;

  if (!AIRLINES.some((a) => a.value === input.airlinePreference)) e.airlinePreference = 'Choose an airline, or “No preference”.';
  if (!FLIGHT_CLASSES.some((a) => a.value === input.flightClass)) e.flightClass = 'Choose a cabin class.';
  if (!HOTELS.some((a) => a.value === input.hotelPreference)) e.hotelPreference = 'Choose a hotel standard.';
  if (!isNationality(input.nationality)) e.nationality = 'Choose the nationality on your passport.';
  if (!VISA.some((a) => a.value === input.visaStatus)) e.visaStatus = 'Tell us whether you already hold a visa.';

  const name = t(input.passengerName);
  if (name.length < 2) e.passengerName = 'Enter the lead traveller’s name.';
  else if (name.length > 180) e.passengerName = 'Keep the name under 180 characters.';
  const email = t(input.email);
  if (!EMAIL.test(email) || email.length > 255) e.email = 'Enter an email address like name@example.com.';
  if (!PHONE_CODES.some((p) => p.code === input.phoneCountryCode)) e.phoneCountryCode = 'Choose a country code.';
  const n = digits(input.phoneNumber ?? '');
  if (n.length < 6 || n.length > 15) e.phoneNumber = 'Enter a phone number of 6 to 15 digits.';
  else if (t(input.phoneNumber).length > 32) e.phoneNumber = 'Enter the number without extra text.';

  if (!Array.isArray(input.activityIds) || input.activityIds.length > LIMITS.activitiesMax || input.activityIds.some((id) => typeof id !== 'string' || !UUID.test(id))) {
    e.activityIds = 'One of the chosen experiences could not be read. Remove it and add it again.';
  }
  return e;
}

/** Number of nights between two ISO dates (0 for a same-day return). */
export function nights(start: string, end: string): number {
  if (!validDate(start) || !validDate(end)) return 0;
  return Math.max(0, Math.round((Date.parse(end) - Date.parse(start)) / 86_400_000));
}
