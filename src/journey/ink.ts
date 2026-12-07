/**
 * The stage's ink layer: WebGL reveal when available, a static masked image otherwise.
 *
 * - show(place): starts loading the place image at once; the wash begins when the image is decoded,
 *   and the returned promise resolves when it is far enough to bring in the experience paths.
 *   A slow image never blocks the interface; after 4 s, or on failure, the wash runs as pure ink
 *   (the paper-and-type state) and the photograph is simply not shown.
 * - The previous place keeps its settled shape and fades while the next spreads (no blank paper).
 * - Nothing renders once a transition settles; resize redraws one frame.
 * - Reduced motion: the settled frame appears with a short opacity fade, no spreading.
 */
import gsap from 'gsap';
import { InkRenderer } from './ink-gl';
import { loadImage, placeTextureUrl, placeTextureSize, placeTextureFocal } from './media';
import type { Place } from '../lib/catalogue';

/**
 * How much of the photograph shows. The shader compresses each photograph's tonal range and thins the wash
 * under type (text-safe zones), so these can stay visible without dark patches behind small text.
 */
export const STRENGTH = { place: 0.4, build: 0.12, review: 0.08, done: 0.1 } as const;

export class Ink {
  private gl: InkRenderer | null = null;
  private canvas: HTMLCanvasElement;
  private still: HTMLElement;
  private tweens: gsap.core.Tween[] = [];
  private token = 0;
  current: string | null = null;
  reduced = false;
  /** 'loading' while a slow photograph is awaited, then 'yes' or 'no' (the paper-and-type state) */
  onImage?: (state: 'loading' | 'yes' | 'no') => void;

  constructor(canvas: HTMLCanvasElement, still: HTMLElement) {
    this.canvas = canvas;
    this.still = still;
    if (InkRenderer.supported()) {
      const r = new InkRenderer(canvas);
      try { if (r.init()) this.gl = r; } catch { this.gl = null; }
      if (this.gl) r.onLost = () => { this.gl = null; this.canvas.hidden = true; if (this.current) this.showStill(this.lastPlace, STRENGTH.place, false); };
    }
    if (!this.gl) canvas.hidden = true;
    let raf = 0;
    addEventListener('resize', () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(() => { this.gl?.resize(); this.gl?.drawNow(); }); });
  }

  get webgl() { return !!this.gl; }
  private lastPlace: Place | null = null;

  private kill() { this.tweens.forEach((t) => t.kill()); this.tweens = []; }

  /** Where the wash starts, as fractions of the stage (the centre of the destination name). */
  origin: [number, number] = [0.5, 0.5];

  /** Rectangles (CSS px, relative to the stage) where type and controls sit: the wash thins there. */
  setSafe(rects: [number, number, number, number][]) {
    if (!this.gl) return;
    this.gl.safe = rects;
    this.gl.draw();
  }

  /** How far the settled wash reaches (the builder draws it back toward the brief). */
  setReach(reach: number, duration = 0.6) {
    if (!this.gl) return;
    const r = this.gl;
    if (Math.abs(r.state.reach - reach) < 0.001) return;
    this.tweens.push(gsap.to(r.state, { reach, duration: this.reduced ? 0.01 : duration, ease: 'power2.inOut', onUpdate: () => { r.state.origin = this.origin; r.draw(); } }));
  }

  /**
   * Reveal a place. Resolves `spread` when the wash is half-way (or at once in reduced motion / no image),
   * so the caller can bring in the paths while the ink is still settling.
   */
  show(place: Place, strength: number = STRENGTH.place, delay = 0): { spread: Promise<void>; settled: Promise<void> } {
    const token = ++this.token;
    this.current = place.slug;
    this.lastPlace = place;
    const img = place.image;
    const url = img ? placeTextureUrl(img, innerWidth, innerHeight) : null;
    let resolveSpread!: () => void, resolveSettled!: () => void;
    const spread = new Promise<void>((r) => (resolveSpread = r));
    const settled = new Promise<void>((r) => (resolveSettled = r));

    const begin = (el: HTMLImageElement | null) => {
      if (token !== this.token) return;
      this.onImage?.(el ? 'yes' : 'no');
      if (!this.gl) { this.showStill(el ? place : null, strength, true); resolveSpread(); resolveSettled(); return; }
      this.kill();
      const r = this.gl;
      const prev = r.current;
      const prevStr = r.state.str[prev];
      const i = r.setPlace(el, el && img && url ? { src: url, width: placeTextureSize(img, url)[0], height: placeTextureSize(img, url)[1], focal: placeTextureFocal(img, url) } : null);
      const other = 1 - i;
      r.state.origin = this.origin;
      r.state.reach = 0.54;
      // catalogue images are busier than the licensed photographs: a lighter wash keeps the type dominant
      // catalogue images are busier than the licensed photographs, and a wash with no photograph at all
      // (no image, or it failed) is only a quiet tone: both are lighter so the type stays dominant
      r.state.str[i] = !el ? strength * 0.3 : img?.kind === 'catalogue' ? strength * 0.8 : strength;
      if (this.reduced) {
        r.state.prog[i] = 1; r.state.str[other] = 0; r.state.scale = 1;
        r.drawNow();
        gsap.fromTo(this.canvas, { opacity: 0 }, { opacity: 1, duration: 0.35, ease: 'none' });
        resolveSpread(); resolveSettled(); return;
      }
      gsap.set(this.canvas, { opacity: 1 });
      const st = r.state;
      const p = { v: 0 };
      if (i !== prev && prevStr > 0) {
        this.tweens.push(gsap.to(st.str, { [other]: 0, duration: 0.9, ease: 'power1.out', onUpdate: () => r.draw() }));
      }
      st.scale = 1.07;
      this.tweens.push(gsap.to(p, {
        v: 1, duration: 1.5, ease: 'power2.out', delay,
        onUpdate: () => { st.prog[i] = p.v; r.draw(); if (p.v > 0.42) resolveSpread(); },
        onComplete: () => { resolveSpread(); resolveSettled(); },
      }));
      // the pull-back: the image settles from slightly close to its resting crop
      this.tweens.push(gsap.to(st, { scale: 1, duration: 1.2, delay: 0.5 + delay, ease: 'power2.inOut', onUpdate: () => r.draw() }));
    };

    if (!url) begin(null);
    else {
      // a decoded (prefetched) photograph starts at once; a slow one keeps the current paper and says so
      // quietly, then spreads when it arrives. After 2.5 s the paper-only wash runs, and a photograph that
      // still arrives later replaces it (the two layers cross-fade). A failure stays on paper.
      let started = false;
      const slow = setTimeout(() => { if (!started && token === this.token) this.onImage?.('loading'); }, 250);
      const late = setTimeout(() => { if (!started) { started = true; begin(null); } }, 2500);
      // the texture upload runs a frame after the scene starts (the wash begins 0.12 s in anyway), so it
      // never adds to the first frame of the scene
      const upload = (el: HTMLImageElement) => requestAnimationFrame(() => setTimeout(() => { if (token === this.token) begin(el); }, 0));
      loadImage(url).then(
        (el) => { clearTimeout(slow); clearTimeout(late); if (token !== this.token) return; if (!started) { started = true; upload(el); } else { upload(el); } },
        () => { clearTimeout(slow); clearTimeout(late); if (!started) { started = true; begin(null); } },
      );
    }
    return { spread, settled };
  }

  /** Soften (or restore) the settled wash, e.g. as the folio backdrop. */
  strength(target: number, duration = 0.9) {
    if (!this.gl) { gsap.to(this.still, { opacity: target / STRENGTH.place * 0.5, duration: this.reduced ? 0.2 : duration, ease: 'power2.inOut' }); return; }
    const r = this.gl; const i = r.current;
    this.tweens.push(gsap.to(r.state.str, { [i]: target, duration: this.reduced ? 0.01 : duration, ease: 'power2.inOut', onUpdate: () => r.draw() }));
  }

  /** Dry the wash away (back to the question). */
  clear(duration = 0.7) {
    ++this.token;
    this.current = null;
    this.lastPlace = null;
    if (!this.gl) { gsap.to(this.still, { opacity: 0, duration: this.reduced ? 0.2 : duration }); return; }
    const r = this.gl;
    this.kill();
    this.tweens.push(gsap.to(r.state.str, { 0: 0, 1: 0, duration: this.reduced ? 0.2 : duration, ease: 'power1.inOut', onUpdate: () => r.draw() }));
  }

  /** No-WebGL path: the same photograph, toned, inside a pre-rendered blot mask. */
  private showStill(place: Place | null, strength: number, fade: boolean) {
    const el = this.still;
    const img = place?.image;
    if (!img) { gsap.to(el, { opacity: 0, duration: 0.3 }); return; }
    const url = placeTextureUrl(img, innerWidth, innerHeight);
    el.style.backgroundImage = `url("${url}")`;
    el.style.backgroundPosition = `${img.focal[0] * 100}% ${img.focal[1] * 100}%`;
    el.hidden = false;
    // the static path has no text-safe zones in the image itself, so it stays lighter overall; the paper
    // clearings behind type (CSS) do the rest, exactly as they do over the shader
    gsap.fromTo(el, { opacity: fade && !this.reduced ? 0 : el.style.opacity || 0 }, { opacity: (strength / STRENGTH.place) * 0.5, duration: this.reduced ? 0.25 : 0.9, ease: 'power2.out' });
  }
}
