/**
 * Lower-page behaviour. Native scroll, nothing hidden waiting for a scroll position.
 * - Atlas: one destination is featured; choosing a name (click, tap, Enter or Space) features it. The
 *   feature's own link starts the journey there. On narrow screens the feature opens beneath the chosen
 *   name. Without script every name is a plain link into the journey.
 * - How it works: the small folio gains detail as the section is read (three states, no pinning).
 * Entrances are CSS scroll-driven where supported and never start from invisible, so a direct jump to an
 * anchor always lands on readable content.
 */
import gsap from 'gsap';

type AtlasEntry = { name: string; place: string | null; alt: string; line: string; count: number; best: string | null; img: { src: string; srcset: string } | null; country: string; tag: string | null; highlights: string[] };
const count = (n: number) => `${n} experience${n === 1 ? '' : 's'}`;

export function initPage() {
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  initAtlas(reduced);
  initHow(reduced);
}

function initAtlas(reduced: boolean) {
  const data = JSON.parse(document.getElementById('atlas-data')?.textContent ?? '{}') as Record<string, AtlasEntry>;
  const feature = document.getElementById('atlas-feature');
  const stage = document.querySelector<HTMLElement>('.atlas-stage');
  const index = document.querySelector<HTMLElement>('.atlas-index');
  if (!feature || !stage || !index) return;
  const fig = feature.querySelector<HTMLElement>('.atlas-fig')!;
  const narrow = matchMedia('(max-width: 900px)');
  let current = feature.dataset.slug ?? '';
  let token = 0;

  const picks = [...index.querySelectorAll<HTMLAnchorElement>('.atlas-pick')];
  // enhanced: each name is a toggle that features the place; the feature's link opens the journey
  for (const a of picks) {
    a.setAttribute('role', 'button');
    a.setAttribute('aria-pressed', String(a.dataset.slug === current));
    a.removeAttribute('aria-current');
  }

  const place = () => {
    // the feature sits beside the index on wide screens and opens under the chosen name on narrow ones
    const row = index.querySelector<HTMLElement>(`.atlas-row[data-slug="${current}"]`);
    if (narrow.matches && row) { if (feature.parentElement !== row) row.append(feature); }
    else if (feature.parentElement !== stage) stage.append(feature);
  };

  const show = (slug: string, from?: HTMLElement) => {
    if (!data[slug]) return;
    let d = data[slug];
    const same = slug === current;
    current = slug;
    feature.dataset.slug = slug;
    for (const a of picks) a.setAttribute('aria-pressed', String(a.dataset.slug === slug));
    place();
    if (same) return;
    const my = ++token;
    const apply = () => {
      if (my !== token) return; // a later choice already won
      const old = fig.querySelector<HTMLElement>('.atlas-img, .atlas-type');
      let next: HTMLElement;
      if (d.img) {
        const im = new Image();
        im.className = 'atlas-img'; im.alt = d.alt; im.sizes = '(max-width: 900px) 92vw, 40vw';
        im.srcset = d.img.srcset; im.src = d.img.src; im.width = 800; im.height = 600; im.decoding = 'async';
        next = im;
      } else {
        // a type-led feature built from the place's own information; never another place's photograph
        next = document.createElement('div');
        next.className = 'atlas-type';
        const el = (tag: string, cls: string, text: string) => { const n = document.createElement(tag); n.className = cls; n.textContent = text; return n; };
        next.append(el('p', 'atlas-type-country', d.country), el('p', 'atlas-type-name serif', d.name));
        if (d.tag) next.append(el('p', 'atlas-type-tag serif', d.tag));
        const ul = document.createElement('ul'); ul.className = 'atlas-type-list';
        d.highlights.forEach((h) => ul.append(el('li', '', h)));
        next.append(ul);
      }
      fig.dataset.kind = d.img ? 'photo' : 'type';
      fig.append(next);
      feature.querySelector('.atlas-cap-place')!.textContent = d.place ?? '';
      feature.querySelector('.atlas-cap-name')!.textContent = d.name;
      feature.querySelector('.atlas-cap-line')!.textContent = d.line;
      feature.querySelector('.atlas-cap-meta')!.textContent = `${count(d.count)}${d.best ? ` · Best time: ${d.best}` : ''}`;
      const go = feature.querySelector<HTMLAnchorElement>('.atlas-go')!;
      go.href = `/?d=${slug}#journey`;
      go.querySelector('.atlas-go-name')!.textContent = d.name;
      if (reduced) { old?.remove(); return; }
      gsap.fromTo(next, { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.28, ease: 'power1.out', onComplete: () => old?.remove() });
      gsap.fromTo(feature.querySelectorAll('.atlas-cap > *'), { autoAlpha: 0.2, y: 4 }, { autoAlpha: 1, y: 0, duration: 0.24, stagger: 0.025, ease: 'power2.out' });
    };
    // the caption and selection change at once; the picture swaps when decoded, so it never flashes empty
    feature.querySelector('.atlas-cap-name')!.textContent = d.name;
    if (d.img) {
      const pre = new Image(); pre.sizes = '(max-width: 900px) 92vw, 40vw'; pre.srcset = d.img.srcset; pre.src = d.img.src;
      // a photograph that cannot load gives way to the type-only state rather than a broken image
      (pre.decode ? pre.decode() : Promise.resolve()).then(apply, () => { d = { ...d, img: null }; apply(); });
    } else apply();
    if (narrow.matches && from) requestAnimationFrame(() => from.scrollIntoView({ block: 'nearest', behavior: reduced ? 'auto' : 'smooth' }));
  };

  index.addEventListener('click', (e) => {
    const a = (e.target as HTMLElement).closest<HTMLAnchorElement>('.atlas-pick');
    if (!a || e.metaKey || e.ctrlKey || e.shiftKey) return;
    e.preventDefault();
    show(a.dataset.slug!, a);
  });
  index.addEventListener('keydown', (e) => {
    const a = (e.target as HTMLElement).closest<HTMLAnchorElement>('.atlas-pick');
    if (!a) return;
    if (e.key === ' ') { e.preventDefault(); show(a.dataset.slug!, a); }
    // arrows move along the index, as in a list
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      const i = picks.indexOf(a) + (e.key === 'ArrowDown' ? 1 : -1);
      picks[Math.max(0, Math.min(picks.length - 1, i))]?.focus();
    }
  });
  const scroller = index.querySelector<HTMLElement>('.atlas-scroll');
  index.querySelector('.atlas-rail')?.addEventListener('click', (e) => {
    const a = (e.target as HTMLElement).closest<HTMLAnchorElement>('a[data-letter]');
    const group = a && index.querySelector<HTMLElement>(`#atlas-${a.dataset.letter}`);
    if (!a || !group || !scroller) return;
    e.preventDefault();
    const bounded = scroller.scrollHeight > scroller.clientHeight + 4;
    if (bounded) scroller.scrollTo({ top: group.offsetTop, behavior: reduced ? 'auto' : 'smooth' });
    else group.scrollIntoView({ block: 'start', behavior: reduced ? 'auto' : 'smooth' });
    group.querySelector<HTMLElement>('.atlas-pick')?.focus({ preventScroll: true });
  });
  narrow.addEventListener('change', place);
  place();
}

function initHow(reduced: boolean) {
  const sec = document.querySelector<HTMLElement>('.how');
  const folio = sec?.querySelector<HTMLElement>('.how-folio');
  if (!sec || !folio) return;
  const beats = [...sec.querySelectorAll<HTMLElement>('[data-beat]')];
  if (reduced) { folio.dataset.stage = '3'; return; }
  const io = new IntersectionObserver((entries) => {
    for (const en of entries) {
      if (!en.isIntersecting) continue;
      const n = Number((en.target as HTMLElement).dataset.beat) + 1;
      if (n > Number(folio.dataset.stage)) folio.dataset.stage = String(n);
    }
  }, { rootMargin: '0px 0px -30% 0px', threshold: 0.5 });
  beats.forEach((b) => io.observe(b));
}
