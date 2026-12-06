/** Client-safe image URL helpers (no server imports). */
import type { PlaceImage } from '../lib/images';

/** Cloudinary delivery transformation on an /image/upload/ URL. */
export function cld(url: string, t: string): string {
  return url.includes('/image/upload/') ? url.replace('/image/upload/', `/image/upload/${t}/`) : url;
}

/** Thumbnail / card crop for an activity image. */
export function experienceImage(url: string, w: number, h: number): string {
  return cld(url, `c_fill,g_auto,w_${w},h_${h},f_auto,q_auto`);
}

export function experienceSrcset(url: string, w: number, h: number): string {
  return [1, 2].map((d) => `${experienceImage(url, w * d, h * d)} ${w * d}w`).join(', ');
}

/** Pick a width for a full-viewport, softened image: it never needs more than ~1600 px. */
export function placeTextureUrl(img: PlaceImage, viewportW: number, viewportH: number): string {
  const need = Math.min(1600, Math.max(viewportW, viewportH * 1.2) * Math.min(window.devicePixelRatio || 1, 1.25));
  if (img.kind === 'catalogue') return cld(img.src, `c_limit,w_${Math.round(Math.min(need, img.width))},f_auto,q_auto`);
  const portraitScreen = viewportH > viewportW * 1.15;
  const list = portraitScreen && img.portrait.length ? img.portrait : img.landscape;
  const prefix = portraitScreen && img.portrait.length ? 'p' : 'w';
  const w = list.find((x) => x >= need) ?? list[list.length - 1];
  const fmt = supportsAvif() ? 'avif' : 'webp';
  return `/img/${img.src}/${prefix}${w}.${fmt}`;
}

/** Image size a texture was cut to (portrait crops are 4:5). */
export function placeTextureSize(img: PlaceImage, url: string): [number, number] {
  if (img.kind === 'photo' && /\/p\d+\./.test(url)) return [4, 5];
  return [img.width, img.height];
}

/** Focal point in texture space (portrait crops are already cut around the focal point). */
export function placeTextureFocal(img: PlaceImage, url: string): [number, number] {
  if (img.kind === 'photo' && /\/p\d+\./.test(url)) return [0.5, 0.5];
  return img.focal;
}

let avif: boolean | null = null;
function supportsAvif(): boolean {
  if (avif !== null) return avif;
  // Feature string check is cheap; decode failures still fall back in loadImage().
  avif = typeof document !== 'undefined' && document.documentElement.dataset.avif === '1';
  return avif;
}

/** Responsive <img> sources for a licensed photo in the index. */
export function photoSrcset(img: PlaceImage, variant: 'landscape' | 'portrait', fmt: 'avif' | 'webp' | 'jpg'): string {
  if (img.kind === 'catalogue') return [640, 1000].filter((w) => w <= img.width).map((w) => `${cld(img.src, `c_limit,w_${w},f_auto,q_auto`)} ${w}w`).join(', ');
  const list = variant === 'portrait' ? img.portrait : img.landscape;
  const p = variant === 'portrait' ? 'p' : 'w';
  return list.map((w) => `/img/${img.src}/${p}${w}.${fmt} ${w}w`).join(', ');
}

const cache = new Map<string, Promise<HTMLImageElement>>();
/** Loads and decodes an image once; resolves when it is ready to upload as a texture. */
export function loadImage(url: string, timeoutMs = 12000): Promise<HTMLImageElement> {
  const hit = cache.get(url);
  if (hit) return hit;
  const p = new Promise<HTMLImageElement>((resolve, reject) => {
    const im = new Image();
    im.crossOrigin = 'anonymous';
    im.decoding = 'async';
    const t = setTimeout(() => reject(new Error('timeout')), timeoutMs);
    im.onload = () => { clearTimeout(t); (im.decode ? im.decode() : Promise.resolve()).then(() => resolve(im), () => resolve(im)); };
    im.onerror = () => { clearTimeout(t); reject(new Error('image failed')); };
    im.src = url;
  });
  p.catch(() => cache.delete(url));
  cache.set(url, p);
  return p;
}
