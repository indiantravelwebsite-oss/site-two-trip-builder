/**
 * One typed journey state for every entry point. Business state (the draft) is kept apart from view
 * state (where the visitor is) and from animation state (which lives in motion.ts and is never stored).
 *
 * Storage, deliberately split:
 *   localStorage   site2.trip.v1     destination, experiences and logistics: survives a closed tab
 *   sessionStorage site2.contact.v1  name, email, phone: survives a refresh, gone when the tab closes
 * Both are cleared after the server accepts the request. Nothing is sent anywhere before submission.
 * The URL carries only the destination slug and the current question (?d=japan&q=dates).
 */
import type { Place, Experience } from '../lib/catalogue';

export type StepId = 'place' | 'experiences' | 'origin' | 'dates' | 'party' | 'travel' | 'papers' | 'contact' | 'review';
export type Mode = 'ask' | 'place' | 'build' | 'done';

export const STEPS: { id: StepId; short: string }[] = [
  { id: 'place', short: 'Destination' },
  { id: 'experiences', short: 'Experiences' },
  { id: 'origin', short: 'Departure' },
  { id: 'dates', short: 'Dates' },
  { id: 'party', short: 'Travellers' },
  { id: 'travel', short: 'Flights & stay' },
  { id: 'papers', short: 'Passport & visa' },
  { id: 'contact', short: 'Contact' },
  { id: 'review', short: 'Review' },
];
export const QUESTION_STEPS = STEPS.filter((s) => s.id !== 'review');

export type Draft = {
  destination: string | null;
  activities: string[];
  origin: string;
  startDate: string;
  endDate: string;
  adults: number;
  kids: number;
  airline: string;
  flightClass: string;
  hotel: string;
  nationality: string;
  nationalityOther: string;
  visa: string;
  /** topics the visitor has confirmed with Continue (drives the folio and progress) */
  done: Partial<Record<StepId, true>>;
};
export type Contact = { name: string; email: string; phoneCode: string; phone: string };

export type SubmitState =
  | { status: 'idle' }
  | { status: 'sending' }
  | { status: 'error'; message: string; errors?: Record<string, string>; retry: boolean };

export type View = {
  mode: Mode;
  step: StepId;
  /** after an edit from review, Continue returns there */
  returnToReview: boolean;
  presentation: 'inline' | 'dialog';
};

export const emptyDraft = (): Draft => ({
  destination: null, activities: [], origin: '', startDate: '', endDate: '', adults: 2, kids: 0,
  airline: '', flightClass: '', hotel: '', nationality: '', nationalityOther: '', visa: '', done: {},
});
export const emptyContact = (): Contact => ({ name: '', email: '', phoneCode: '+91', phone: '' });

const KEY_TRIP = 'site2.trip.v1';
const KEY_CONTACT = 'site2.contact.v1';

function read<T>(store: Storage | undefined, key: string): Partial<T> | null {
  try { const s = store?.getItem(key); return s ? (JSON.parse(s) as Partial<T>) : null; } catch { return null; }
}

export function loadDraft(): Draft {
  const d = { ...emptyDraft(), ...(read<Draft>(globalThis.localStorage, KEY_TRIP) ?? {}) };
  d.activities = Array.isArray(d.activities) ? d.activities.filter((x) => typeof x === 'string').slice(0, 30) : [];
  d.done = d.done && typeof d.done === 'object' ? d.done : {};
  return d;
}
export function loadContact(): Contact {
  return { ...emptyContact(), ...(read<Contact>(globalThis.sessionStorage, KEY_CONTACT) ?? {}) };
}
export function saveDraft(d: Draft) { try { localStorage.setItem(KEY_TRIP, JSON.stringify(d)); } catch { /* storage full or blocked: the journey still works */ } }
export function saveContact(c: Contact) { try { sessionStorage.setItem(KEY_CONTACT, JSON.stringify(c)); } catch { /* as above */ } }
export function clearStored() { try { localStorage.removeItem(KEY_TRIP); sessionStorage.removeItem(KEY_CONTACT); } catch { /* ignore */ } }

/* ---------- URL ---------- */

export type UrlState = { mode: Mode; slug: string | null; step: StepId | null; activity: string | null };

export function readUrl(loc: Location = location): UrlState {
  const p = new URLSearchParams(loc.search);
  const slug = p.get('d')?.toLowerCase().replace(/[^a-z0-9-]/g, '') || null;
  const q = p.get('q') as StepId | null;
  const step = q && STEPS.some((s) => s.id === q) ? q : null;
  const a = p.get('a');
  const activity = a && /^[0-9a-f-]{36}$/i.test(a) ? a : null;
  const mode: Mode = p.get('sent') === '1' ? 'done' : step ? 'build' : slug ? 'place' : 'ask';
  return { mode, slug, step, activity };
}

export function urlFor(mode: Mode, slug: string | null, step: StepId | null): string {
  const p = new URLSearchParams();
  if (mode === 'done') { p.set('sent', '1'); return `/?${p}`; }
  if (slug && mode !== 'ask') p.set('d', slug);
  if (mode === 'build' && step) p.set('q', step);
  const s = p.toString();
  return s ? `/?${s}#journey` : '/';
}

/* ---------- derived ---------- */

export type Catalogue = {
  places: Map<string, Place>;
  experiences: Map<string, Experience[]>;
};

export function stepComplete(step: StepId, d: Draft, c: Contact): boolean {
  switch (step) {
    case 'place': return !!d.destination;
    case 'experiences': return !!d.done.experiences;
    case 'origin': return d.origin.trim().length >= 2;
    case 'dates': return !!d.startDate && !!d.endDate && d.endDate >= d.startDate;
    case 'party': return d.adults >= 1;
    case 'travel': return !!d.airline && !!d.flightClass && !!d.hotel;
    case 'papers': return !!d.nationality && !!d.visa;
    case 'contact': return c.name.trim().length >= 2 && !!c.email && !!c.phone;
    case 'review': return false;
  }
}

/** First question not yet answered: where "Plan a trip" resumes. */
export function firstOpenStep(d: Draft, c: Contact): StepId {
  for (const s of QUESTION_STEPS) if (!(d.done[s.id] && stepComplete(s.id, d, c))) return s.id;
  return 'review';
}

export function nationalityValue(d: Draft): string {
  if (d.nationality === 'Other' && d.nationalityOther.trim()) return `Other (${d.nationalityOther.trim().slice(0, 100)})`;
  return d.nationality;
}
