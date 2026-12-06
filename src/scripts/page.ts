/**
 * Lower-page behaviour. Native scroll; IntersectionObserver triggers a few one-shot entrances.
 * - Atlas: hovering or focusing a name previews that place in the panel (image + place detail + accent).
 * - How it works: the small folio gains detail as the section is read (three states, no pinning).
 */
import gsap from 'gsap';

type AtlasEntry = { name: string; place: string | null; alt: string; tag: string | null; count: number; best: string | null; img: { src: string; srcset: string } | null; credit: string | null };

export function initPage() {
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  initAtlas(reduced);
  initHow(reduced);
  initEntrances(reduced);
}

function initAtlas(reduced: boolean) {
  const data = JSON.parse(document.getElementById('atlas-data')?.textContent ?? '{}') as Record<string, AtlasEntry>;
  const fig = document.querySelector<HTMLElement>('.atlas-fig');
  const list = document.querySelector<HTMLElement>('.atlas-list');
  if (!fig || !list) return;
  let current = fig.dataset.current ?? '';
  let pending = 0;
  const mark = (slug: string) => list.querySelectorAll('.atlas-row').forEach((r) => r.classList.toggle('is-active', (r as HTMLElement).dataset.slug === slug));
  mark(current);

  const show = (slug: string) => {
    if (slug === current || !data[slug]) return;
    current = slug;
    mark(slug);
    const d = data[slug];
    const token = ++pending;
    const apply = () => {
      if (token !== pending) return;
      const old = fig.querySelector<HTMLElement>('.atlas-img, .atlas-type');
      let next: HTMLElement;
      if (d.img) {
        const im = new Image();
        im.className = 'atlas-img';
        im.alt = d.alt;
        im.sizes = '30vw';
        im.srcset = d.img.srcset;
        im.src = d.img.src;
        im.width = 560; im.height = 700;
        next = im;
      } else {
        next = document.createElement('div');
        next.className = 'atlas-type';
        next.innerHTML = `<span class="serif"></span>`;
        next.firstElementChild!.textContent = d.tag ?? d.name;
      }
      fig.prepend(next);
      const cap = fig.querySelector('.atlas-cap')!;
      cap.querySelector('.atlas-cap-place')!.textContent = d.place ?? d.tag ?? '';
      cap.querySelector('.atlas-cap-name')!.textContent = d.name;
      cap.querySelector('.atlas-cap-meta')!.textContent = `${d.count} experience${d.count === 1 ? '' : 's'}${d.best ? ` · Best time: ${d.best}` : ''}`;
      if (reduced) { old?.remove(); return; }
      gsap.fromTo(next, { autoAlpha: 0, scale: 1.03 }, { autoAlpha: 1, scale: 1, duration: 0.6, ease: 'power2.out', onComplete: () => old?.remove() });
      gsap.fromTo(cap.children, { autoAlpha: 0, y: 6 }, { autoAlpha: 1, y: 0, duration: 0.45, stagger: 0.04, ease: 'power2.out' });
    };
    // swap only once the new image has decoded, so the panel never flashes empty
    if (d.img) {
      const pre = new Image(); pre.sizes = '30vw'; pre.srcset = d.img.srcset; pre.src = d.img.src;
      (pre.decode ? pre.decode() : Promise.resolve()).then(apply, apply);
    } else apply();
  };

  let hoverTimer = 0;
  list.addEventListener('pointerover', (e) => {
    const row = (e.target as HTMLElement).closest<HTMLElement>('.atlas-row');
    if (!row || e.pointerType === 'touch') return;
    clearTimeout(hoverTimer);
    hoverTimer = window.setTimeout(() => show(row.dataset.slug!), 60);
  });
  list.addEventListener('focusin', (e) => {
    const row = (e.target as HTMLElement).closest<HTMLElement>('.atlas-row');
    if (row) show(row.dataset.slug!);
  });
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
  }, { rootMargin: '0px 0px -35% 0px', threshold: 0.6 });
  beats.forEach((b) => io.observe(b));
}

function initEntrances(reduced: boolean) {
  if (reduced) return;
  const targets = document.querySelectorAll<HTMLElement>('.sec-h, .begin-card, .faq-list details, .closing-h');
  const io = new IntersectionObserver((entries, obs) => {
    for (const en of entries) {
      if (!en.isIntersecting) continue;
      obs.unobserve(en.target);
      gsap.fromTo(en.target, { autoAlpha: 0, y: 18 }, { autoAlpha: 1, y: 0, duration: 0.9, ease: 'power3.out' });
    }
  }, { rootMargin: '0px 0px -8% 0px' });
  targets.forEach((t) => {
    // only animate what starts below the fold, so nothing visible ever blinks
    if (t.getBoundingClientRect().top > innerHeight) { gsap.set(t, { autoAlpha: 0 }); io.observe(t); }
  });
}
