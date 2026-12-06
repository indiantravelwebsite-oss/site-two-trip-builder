/**
 * Place imagery, in two tiers:
 *  1. "photo": a licensed photograph from assets/source (provenance in assets/source/PROVENANCE.md),
 *     with responsive variants in public/img/<file>/ (scripts/images.mjs). 22 destinations.
 *  2. "catalogue": one activity record's own Cloudinary image, hand-picked per destination in
 *     src/data/catalogue-picks.json (the destinations.image_url files are mostly 300 px thumbnails and
 *     cannot be resized). These are the business's existing catalogue images; their licence is not recorded.
 * Destinations with neither get no image: the stage shows the paper-and-type state.
 */
import photos from '../data/photos.json';
import manifest from '../data/image-manifest.json';
import picks from '../data/catalogue-picks.json';

type PhotoMeta = { file: string; place: string; alt: string; creator: string; focal: [number, number] };
type ManifestEntry = { width: number; height: number; landscape: number[]; portrait: number[]; tone: string };

export type PlaceImage = {
  kind: 'photo' | 'catalogue';
  /** photo: the file stem under /img; catalogue: the Cloudinary upload URL */
  src: string;
  width: number;
  height: number;
  focal: [number, number];
  /** a specific place detail shown as the caption */
  place: string;
  alt: string;
  credit: string | null;
  tone: string | null;
  landscape: number[];
  portrait: number[];
};

const PHOTOS = photos as unknown as Record<string, PhotoMeta>;
const MANIFEST = manifest as Record<string, ManifestEntry>;

export function placeImageFor(
  slug: string,
  activities: { id: string; name: string; image_url: string }[],
  sizes: Record<string, [number, number] | null>,
): PlaceImage | null {
  const p = PHOTOS[slug];
  const m = p && MANIFEST[p.file];
  if (p && m) {
    return { kind: 'photo', src: p.file, width: m.width, height: m.height, focal: p.focal, place: p.place, alt: p.alt, credit: p.creator, tone: m.tone, landscape: m.landscape, portrait: m.portrait };
  }
  const pickId = (picks as Record<string, string>)[slug];
  const a = pickId ? activities.find((x) => x.id === pickId) : undefined;
  const size = a ? sizes[a.id] : null;
  if (!a || !size) return null;
  const best = { a, w: size[0], h: size[1] };
  const title = a.name.split(' — ')[0].replace(/\s*\([^()]*\)\s*$/, '').trim();
  return { kind: 'catalogue', src: best.a.image_url, width: best.w, height: best.h, focal: [0.5, 0.5], place: title, alt: title, credit: null, tone: null, landscape: [], portrait: [] };
}
