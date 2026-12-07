/**
 * Catalogue access (server only). Reads the travel-dreams catalogue from Neon when DATABASE_URL is set,
 * otherwise from the read-only snapshot in src/data/ (taken from the live catalogue, see snapshot.meta.json).
 * Destinations are identified by slug (= id); activities by uuid with destination_id = destination slug.
 * Some destinations are countries and some are cities/regions (dubai, london, bali): treated alike.
 */
import { DATABASE_URL } from 'astro:env/server';
import destinationsSnapshot from '../data/destinations.snapshot.json';
import activitiesSnapshot from '../data/activities.snapshot.json';
import imageSizes from '../data/activity-image-sizes.json';
import LINES from '../data/display-lines.json';
import { placeImageFor, type PlaceImage } from './images';

export type DestinationRow = {
  id: string; slug: string; name: string; country: string; tag: string | null; tagline: string | null;
  description: string | null; image_url: string; highlights: string[] | null; best_time: string | null;
  currency: string | null; language: string | null; is_active: boolean;
};
export type ActivityRow = {
  id: string; destination_id: string; name: string; description: string; price: string; currency: string;
  review_count: number; image_url: string; is_active: boolean;
};

/** What the browser receives for a destination. */
export type Place = {
  slug: string;
  name: string;
  country: string;
  /** "Name, Country" unless they are the same: the value stored in trip_requests.destination */
  label: string;
  tag: string | null;
  description: string | null;
  bestTime: string | null;
  highlights: string[];
  experienceCount: number;
  image: PlaceImage | null;
  /** first listed experience's own image: the index thumbnail where no place image exists */
  cover: { src: string; title: string } | null;
};

/** What the browser receives for an activity: every field traceable to the activity record. */
export type Experience = {
  id: string;
  destination: string;
  title: string;
  subtitle: string | null;
  /** The record's own entry note, e.g. "Free Entry", "Ticketed Entry" (from the name's trailing parenthesis) */
  entry: string | null;
  intro: string;
  doList: string[];
  location: string | null;
  /** One short editorial line for the composition: curated (src/data/display-lines.json) or trimmed from the record */
  line: string | null;
  price: { amount: number; currency: string } | null;
  image: string;
  imageSize: [number, number] | null;
};

type Sql = ReturnType<typeof import('@neondatabase/serverless').neon>;
let client: Sql | null = null;
export async function db(): Promise<Sql | null> {
  if (!DATABASE_URL) return null;
  if (!client) {
    const { neon } = await import('@neondatabase/serverless');
    client = neon(DATABASE_URL);
  }
  return client;
}

const SNAP_D = (destinationsSnapshot as DestinationRow[]).filter((d) => d.is_active);
const SNAP_A = (activitiesSnapshot as ActivityRow[]).filter((a) => a.is_active);
const SIZES = imageSizes as unknown as Record<string, [number, number] | null>;

export function labelFor(d: { name: string; country: string }) {
  return d.country && d.country.toLowerCase() !== d.name.toLowerCase() ? `${d.name}, ${d.country}` : d.name;
}

async function destinationRows(): Promise<DestinationRow[]> {
  const sql = await db();
  if (sql) return (await sql`select id, slug, name, country, tag, tagline, description, image_url, highlights, best_time, currency, language, is_active from destinations where is_active order by name`) as DestinationRow[];
  return [...SNAP_D].sort((a, b) => a.name.localeCompare(b.name));
}

async function activityRows(slug?: string): Promise<ActivityRow[]> {
  const sql = await db();
  if (sql) {
    return (slug
      ? await sql`select id, destination_id, name, description, price::text as price, currency, review_count, image_url, is_active from activities where is_active and destination_id = ${slug} order by review_count desc, name`
      : await sql`select id, destination_id, name, description, price::text as price, currency, review_count, image_url, is_active from activities where is_active order by destination_id, name`) as ActivityRow[];
  }
  return SNAP_A.filter((a) => !slug || a.destination_id === slug);
}

let placesCache: { at: number; value: Place[] } | null = null;
export async function listPlaces(): Promise<Place[]> {
  if (placesCache && Date.now() - placesCache.at < 5 * 60_000) return placesCache.value;
  const [dest, acts] = await Promise.all([destinationRows(), activityRows()]);
  const counts = new Map<string, number>();
  const bySlug = new Map<string, ActivityRow[]>();
  for (const a of acts) {
    counts.set(a.destination_id, (counts.get(a.destination_id) ?? 0) + 1);
    (bySlug.get(a.destination_id) ?? bySlug.set(a.destination_id, []).get(a.destination_id)!).push(a);
  }
  const value = dest.map((d) => ({
    slug: d.slug,
    name: d.name,
    country: d.country,
    label: labelFor(d),
    tag: d.tag,
    description: d.description,
    bestTime: d.best_time,
    highlights: Array.isArray(d.highlights) ? d.highlights.slice(0, 6) : [],
    experienceCount: counts.get(d.slug) ?? 0,
    image: placeImageFor(d.slug, bySlug.get(d.slug) ?? [], SIZES),
    cover: (() => { const x = (bySlug.get(d.slug) ?? []).map(toExperience).sort(experienceOrder)[0]; return x ? { src: x.image, title: x.title } : null; })(),
  }));
  placesCache = { at: Date.now(), value };
  return value;
}

export async function getPlace(slug: string): Promise<Place | null> {
  const key = slug.trim().toLowerCase();
  return (await listPlaces()).find((p) => p.slug === key) ?? null;
}

export async function listExperiences(slug: string): Promise<Experience[]> {
  const rows = await activityRows(slug.trim().toLowerCase());
  return rows.map(toExperience).sort(experienceOrder);
}

export async function experiencesByIds(ids: string[]): Promise<Experience[]> {
  const set = new Set(ids);
  const sql = await db();
  const rows = sql
    ? ((await sql`select id, destination_id, name, description, price::text as price, currency, review_count, image_url, is_active from activities where is_active and id = any(${ids})`) as ActivityRow[])
    : SNAP_A.filter((a) => set.has(a.id));
  return rows.map(toExperience);
}

/**
 * Display order. The catalogue has no ranking signal (review_count is 0 for 588 of 589 rows), so the
 * order favours records whose photograph is large enough to show well, then the catalogue name.
 */
function experienceOrder(a: Experience, b: Experience) {
  const wa = a.imageSize?.[0] ?? 0, wb = b.imageSize?.[0] ?? 0;
  const ga = wa >= 900 ? 1 : 0, gb = wb >= 900 ? 1 : 0;
  if (ga !== gb) return gb - ga;
  return a.title.localeCompare(b.title);
}

/* ---------- parsing the record's own text ---------- */

const HEAD = /^(WHAT(?:’|')?S INCLUDED|WHO IT(?:’|')?S FOR[^\n]*|WHO IT IS FOR[^\n]*|WHAT YOU(?:’|')?LL ACTUALLY DO|WHAT YOU WILL ACTUALLY DO|REQUIREMENTS (?:&|AND) RULES[^\n]*|GOOD TO KNOW|TL;DR)\s*$/m;

export function cleanText(s: string): string {
  return s
    .replace(/\\n/g, '\n')
    .replace(/\s*:contentReference\[[^\]]*\]\{[^}]*\}/g, '')
    .replace(/\s*【[^】]*】/g, '')
    .replace(/\*\*(.+?)\*\*/g, '$1')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/—/g, '–')
    .trim();
}

function sections(desc: string): Record<string, string> {
  const text = cleanText(desc);
  const out: Record<string, string> = {};
  const parts = text.split(HEAD);
  out.intro = parts[0].trim();
  for (let i = 1; i < parts.length; i += 2) {
    const k = parts[i].replace(/’/g, "'").toUpperCase();
    const key = k.startsWith('WHAT YOU') ? 'do' : k.startsWith('GOOD') ? 'good' : k.startsWith('TL') ? 'tldr' : k.startsWith('WHAT') ? 'included' : k.startsWith('WHO') ? 'who' : 'rules';
    out[key] = (parts[i + 1] ?? '').trim();
  }
  return out;
}

const bullets = (s?: string) => (s ?? '').split('\n').map((l) => l.trim()).filter((l) => l.startsWith('- ')).map((l) => l.slice(2).trim());

export function splitName(name: string): { title: string; subtitle: string | null; entry: string | null } {
  let rest = name.trim();
  let entry: string | null = null;
  const paren = rest.match(/\s*\(([^()]*)\)\s*$/);
  if (paren && /\b(free|ticket|entry|access|admission|public|paid|hours)\b/i.test(paren[1])) {
    entry = paren[1].trim();
    rest = rest.slice(0, paren.index).trim();
  }
  const [title, ...sub] = rest.split(' — ');
  return { title: title.trim(), subtitle: sub.length ? sub.join(' — ').trim() : null, entry };
}

const cap = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);

/**
 * A display line that fits beside a photograph: the curated line if there is one, otherwise the record's own
 * subtitle or location, trimmed to a complete phrase (parentheticals and quotes dropped, never cut mid-word).
 */
function displayLine(id: string, subtitle: string | null, location: string | null): string | null {
  const curated = (LINES as Record<string, string>)[id];
  if (curated) return curated;
  const tidy = (t: string) => t.replace(/\([^)]*\)/g, '').replace(/[“”"]/g, '').replace(/\s*\+\s*/g, ', ').replace(/\s+/g, ' ').replace(/[,:;\s]+$/, '').trim();
  for (const c of [subtitle, location]) {
    if (!c) continue;
    const t = tidy(c);
    if (t.length >= 8 && t.length <= 60) return cap(t);
    const first = tidy(t.split(/[,:;—–]/)[0] ?? '');
    if (first.length >= 8 && first.length <= 60) return cap(first);
  }
  return null;
}

export function toExperience(a: ActivityRow): Experience {
  const s = sections(a.description);
  const n = splitName(a.name);
  const loc = bullets(s.good).find((l) => /^Location:/i.test(l));
  const amount = Number(a.price);
  return {
    id: a.id,
    destination: a.destination_id,
    title: n.title,
    subtitle: n.subtitle,
    entry: n.entry,
    intro: s.intro,
    doList: bullets(s.do).slice(0, 4),
    location: loc ? cap(loc.replace(/^Location:\s*/i, '').replace(/\.$/, '')) : null,
    line: displayLine(a.id, n.subtitle, loc ? loc.replace(/^Location:\s*/i, '').replace(/\.$/, '') : null),
    price: Number.isFinite(amount) && amount > 0 ? { amount, currency: a.currency } : null,
    image: a.image_url,
    imageSize: SIZES[a.id] ?? null,
  };
}

export function dataSource(): 'neon' | 'snapshot' {
  return DATABASE_URL ? 'neon' : 'snapshot';
}
