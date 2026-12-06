/**
 * The journey stage: one full-viewport surface, one state, every entry point.
 *
 *   ask    the hero question (server-rendered, enhanced here)
 *   place  the destination composition: ink reveal, the name at the centre, up to three experience paths
 *   build  one question at a time beside the live folio (a compact summary on narrow screens)
 *   done   the server has accepted the request
 *
 * Inline in the hero it scrolls with the page; opened from lower sections it is a modal dialog
 * (inert page, focus contained, Escape, focus returned). Browser history mirrors the journey:
 * ?d=<slug> for the place, &q=<question> for the builder. Every scene transition is a GSAP timeline that
 * is completed before the next one starts, so nothing is ever stranded mid-way; Flip carries the
 * destination name and chosen experiences between layouts. Reduced motion swaps every spatial move for
 * a short cross-fade and keeps the same states.
 */
import gsap from 'gsap';
import { Flip } from 'gsap/Flip';
import { render, html } from 'lit-html';
import type { Place, Experience } from '../lib/catalogue';
import { Combobox } from './combobox';
import { Ink, STRENGTH } from './ink';
import { loadImage, placeTextureUrl } from './media';
import { validate, type TripRequestInput, isoToday } from './contract';
import {
  QUESTION_STEPS, STEPS, emptyContact, emptyDraft, firstOpenStep, loadContact, loadDraft, nationalityValue, readUrl, saveContact,
  saveDraft, clearStored, stepComplete, urlFor, type Contact, type Draft, type Mode, type StepId, type SubmitState, type View,
} from './state';
import { placeView, questionView, folioView, folioBar, reviewView, doneView, detailView, experienceList, STEP_FOR_FIELD, type Ctx, type Exps } from './templates';

gsap.registerPlugin(Flip);
// scenes address optional parts (a folio row that is not there on a phone, say); empty selections are expected
gsap.config({ nullTargetWarn: false });

type Sheet = { kind: 'detail'; id: string } | { kind: 'all' } | { kind: 'folio' };
type Result = Ctx['result'];

/** one ease for everything that travels between layouts: starts promptly, lands softly */
const EASE = 'power2.inOut';
const SENT_KEY = 'site2.sent.v1';

export class Journey {
  private root: HTMLElement;
  private askEl: HTMLElement;
  private placeHost: HTMLElement;
  private buildHost: HTMLElement;
  private sheetHost: HTMLElement;
  private announcer: HTMLElement;
  private askInput: HTMLInputElement;
  private places: Map<string, Place>;
  private exps = new Map<string, Exps>();
  private draft: Draft;
  private contact: Contact;
  private view: View = { mode: 'ask', step: 'place', returnToReview: false, presentation: 'inline' };
  private submitState: SubmitState = { status: 'idle' };
  private errors: Record<string, string> = {};
  private notice: string | null = null;
  private result: Result = null;
  private sent: { draft: Draft; contact: Contact } | null = null;
  private sheet: Sheet | null = null;
  private sheetReturn: HTMLElement | null = null;
  private dialogReturn: HTMLElement | null = null;
  private dialogDepth = 0;
  private scene: gsap.core.Timeline | null = null;
  private ink: Ink;
  private buildCombo: Combobox | null = null;
  private reduced = matchMedia('(prefers-reduced-motion: reduce)');
  private narrowMq = matchMedia('(max-width: 900px)');
  private inflight: AbortController | null = null;

  constructor(root: HTMLElement, places: Place[]) {
    this.root = root;
    this.askEl = root.querySelector('.stage-ask')!;
    this.placeHost = root.querySelector('.stage-place')!;
    this.buildHost = root.querySelector('.stage-build')!;
    this.sheetHost = root.querySelector('.stage-sheet')!;
    this.announcer = root.querySelector('.stage-announce')!;
    this.askInput = root.querySelector<HTMLInputElement>('#ask-input')!;
    this.places = new Map(places.map((p) => [p.slug, p]));
    this.draft = loadDraft();
    this.contact = loadContact();
    if (this.draft.destination && !this.places.has(this.draft.destination)) { this.draft.destination = null; this.draft.activities = []; }

    this.ink = new Ink(root.querySelector('.stage-ink')!, root.querySelector('.stage-still')!);
    // when a photograph cannot be shown, its credit goes too (the paper-and-type state)
    this.ink.onImage = (has) => { root.dataset.photo = has ? '1' : '0'; };
    this.ink.reduced = this.reduced.matches;
    root.dataset.webgl = this.ink.webgl ? '1' : '0';
    this.reduced.addEventListener('change', () => { this.ink.reduced = this.reduced.matches; this.paint(); });
    this.narrowMq.addEventListener('change', () => { this.finishScene(); this.paint(); this.layoutPlace(); });
    let rz = 0;
    addEventListener('resize', () => { cancelAnimationFrame(rz); rz = requestAnimationFrame(() => this.layoutPlace()); });
    document.fonts?.ready.then(() => this.layoutPlace());

    new Combobox({
      input: this.askInput,
      list: root.querySelector('#ask-list')!,
      status: root.querySelector('#ask-status')!,
      hint: root.querySelector('#ask-hint') ?? undefined,
      places: () => [...this.places.values()],
      onSelect: (p) => this.choosePlace(p.slug, { push: true }),
      onIntent: (p) => this.prefetch(p.slug),
    });

    // entry points anywhere on the page: real links, enhanced
    document.addEventListener('click', (e) => {
      const a = (e.target as HTMLElement).closest<HTMLAnchorElement>('a[data-journey]');
      if (!a || e.defaultPrevented || e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
      e.preventDefault();
      this.enter(a, new URL(a.href, location.href));
    });
    document.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return;
      if (!this.sheet && this.view.presentation !== 'dialog') return;
      if (this.sheet) { e.preventDefault(); this.closeSheet(); }
      else if (this.view.presentation === 'dialog') { e.preventDefault(); this.close(); }
    });
    root.querySelector('.stage-close')?.addEventListener('click', () => this.close());
    addEventListener('popstate', () => this.fromUrl(true));

    this.fromUrl(false);
    root.dataset.ready = '1';
  }

  /* ------------------------------------------------------------------ data */

  private get place(): Place | null { return this.draft.destination ? this.places.get(this.draft.destination) ?? null : null; }
  private get layout(): 'wide' | 'narrow' { return this.narrowMq.matches ? 'narrow' : 'wide'; }

  private prefetch(slug: string) {
    const p = this.places.get(slug);
    if (p?.image) loadImage(placeTextureUrl(p.image, innerWidth, innerHeight)).catch(() => {});
    void this.loadExperiences(slug);
  }

  private loadExperiences(slug: string): Promise<Exps> {
    const have = this.exps.get(slug);
    if (Array.isArray(have)) return Promise.resolve(have);
    if (have === 'loading') return new Promise((r) => { const t = setInterval(() => { const v = this.exps.get(slug); if (v !== 'loading') { clearInterval(t); r(v ?? null); } }, 80); });
    this.exps.set(slug, 'loading');
    return fetch(`/api/experiences/${slug}.json`).then((r) => (r.ok ? r.json() : Promise.reject(r.status))).then(
      (j: { experiences: Experience[] }) => {
        this.exps.set(slug, j.experiences);
        // drop selections the catalogue no longer lists
        if (this.draft.destination === slug) {
          const ids = new Set(j.experiences.map((x) => x.id));
          const kept = this.draft.activities.filter((id) => ids.has(id));
          if (kept.length !== this.draft.activities.length) { this.notice = 'One chosen experience is no longer listed and was removed.'; this.draft.activities = kept; saveDraft(this.draft); }
        }
        if (this.draft.destination === slug) this.paint();
        return j.experiences as Exps;
      },
      () => { this.exps.set(slug, 'error'); if (this.draft.destination === slug) this.paint(); return 'error' as Exps; },
    );
  }

  private setDraft(patch: Partial<Draft>, repaint = true) {
    this.draft = { ...this.draft, ...patch };
    saveDraft(this.draft);
    for (const k of Object.keys(patch)) delete this.errors[k === 'airline' ? 'airlinePreference' : k === 'hotel' ? 'hotelPreference' : k === 'visa' ? 'visaStatus' : k === 'kids' ? 'kids' : k];
    if (repaint) this.paint();
  }

  private setContact(patch: Partial<Contact>) {
    this.contact = { ...this.contact, ...patch };
    saveContact(this.contact);
    if ('name' in patch) delete this.errors.passengerName;
    if ('email' in patch) delete this.errors.email;
    if ('phone' in patch) delete this.errors.phoneNumber;
    this.paint();
  }

  /** Change destination: keeps every other answer, removes experiences that belong to the old place. */
  private setDestination(slug: string): boolean {
    if (this.draft.destination === slug) return false;
    const removed = this.draft.activities.length;
    const old = this.place?.name;
    // the visa answer was about the old destination, so it goes too; nationality and everything else stay
    const hadVisa = !!this.draft.visa && !!old;
    this.setDraft({ destination: slug, activities: [], visa: old ? '' : this.draft.visa, done: { ...this.draft.done, place: true, experiences: undefined, papers: old ? undefined : this.draft.done.papers } as Draft['done'] }, false);
    const parts = [removed ? `the ${removed} experience${removed === 1 ? '' : 's'} chosen in ${old}` : null, hadVisa ? `your visa answer, which was about ${old}` : null].filter(Boolean);
    this.notice = parts.length && old ? `Removed ${parts.join(' and ')}. Your other answers are kept.` : null;
    void this.loadExperiences(slug);
    return true;
  }

  private toggle = (id: string) => {
    const on = this.draft.activities.includes(id);
    const x = this.exps.get(this.draft.destination ?? '');
    const title = Array.isArray(x) ? x.find((e) => e.id === id)?.title : '';
    this.setDraft({ activities: on ? this.draft.activities.filter((a) => a !== id) : [...this.draft.activities, id] });
    this.say(`${title} ${on ? 'removed from' : 'added to'} your trip. ${this.draft.activities.length} chosen.`);
    this.pulsePick(id);
  };

  /* --------------------------------------------------------------- render */

  private ctx(): Ctx {
    const sentView = this.view.mode === 'done' && this.sent;
    return {
      draft: sentView ? this.sent!.draft : this.draft,
      contact: sentView ? this.sent!.contact : this.contact,
      view: this.view,
      place: sentView ? this.places.get(this.sent!.draft.destination ?? '') ?? null : this.place,
      exps: this.exps.get((sentView ? this.sent!.draft.destination : this.draft.destination) ?? '') ?? null,
      submit: this.submitState,
      errors: this.errors,
      notice: this.notice,
      layout: this.layout,
      result: this.result,
      a: {
        toggle: this.toggle,
        openDetail: (id, from) => this.openSheet({ kind: 'detail', id }, from),
        openAll: (from) => this.openSheet({ kind: 'all' }, from),
        build: () => this.goBuild(),
        changePlace: () => this.toAsk(true),
        next: (e) => { e.preventDefault(); this.next(); },
        back: () => this.back(),
        edit: (s) => this.edit(s),
        draft: (p) => this.setDraft(p),
        contact: (p) => this.setContact(p),
        send: () => this.send(),
        openFolio: (from) => this.openSheet({ kind: 'folio' }, from),
        retry: () => { if (this.draft.destination) { this.exps.delete(this.draft.destination); void this.loadExperiences(this.draft.destination); this.paint(); } },
        restart: () => this.restart(),
        close: () => this.close(),
      },
    };
  }

  private paint() {
    const c = this.ctx();
    const m = this.view.mode;
    this.root.dataset.mode = m;
    this.root.dataset.layout = this.layout;
    this.root.dataset.step = m === 'build' ? this.view.step : '';
    render(m === 'place' || this.placeHost.dataset.keep === '1' ? placeView(c) : html``, this.placeHost);
    if (m === 'build') {
      const review = this.view.step === 'review';
      render(html`
        <div class="build ${review ? 'build--review' : ''}">
          ${!review && this.layout === 'narrow' ? folioBar(c) : ''}
          ${review ? reviewView(c) : questionView(c)}
          ${!review && this.layout === 'wide' ? html`<aside class="folio-col" aria-label="Your trip brief so far"><div class="folio-paper" aria-hidden="true"></div>${folioView(c, { mode: 'aside' })}</aside>` : ''}
        </div>`, this.buildHost);
    } else if (m === 'done' && this.result) {
      render(html`<div class="build build--done">${doneView(c)}${this.sent ? html`<aside class="folio-col folio-col--done"><div class="folio-paper" aria-hidden="true"></div>${folioView(c, { mode: 'done' })}</aside>` : ''}</div>`, this.buildHost);
    } else if (this.buildHost.dataset.keep !== '1') {
      render(html``, this.buildHost);
    }
    this.renderSheet(c);
    this.bindBuildCombo();
    this.askEl.querySelector<HTMLElement>('.ask-resume')?.toggleAttribute('hidden', !(m === 'ask' && this.place));
    const resume = this.askEl.querySelector<HTMLAnchorElement>('.ask-resume a');
    if (resume && this.place) { resume.textContent = `Continue your trip brief for ${this.place.name}`; resume.href = urlFor('build', this.place.slug, firstOpenStep(this.draft, this.contact)); }
    if (m === 'place') requestAnimationFrame(() => this.layoutPlace());
  }

  private bindBuildCombo() {
    const input = this.buildHost.querySelector<HTMLInputElement>('#build-place-input');
    if (!input) { this.buildCombo = null; return; }
    if (input.dataset.bound) return;
    input.dataset.bound = '1';
    this.buildCombo = new Combobox({
      input, list: this.buildHost.querySelector('#build-place-list')!, status: this.buildHost.querySelector('#build-place-status')!,
      hint: this.buildHost.querySelector('#build-place-hint') ?? undefined,
      places: () => [...this.places.values()],
      onIntent: (p) => this.prefetch(p.slug),
      onSelect: (p) => {
        const changed = this.setDestination(p.slug);
        this.ink.origin = [0.72, 0.3];
        if (changed) this.ink.show(p, STRENGTH.build);
        this.draft.done.place = true; saveDraft(this.draft);
        this.paint();
        this.say(`${p.name} chosen.`);
      },
    });
  }

  private say(msg: string) { this.announcer.textContent = ''; requestAnimationFrame(() => { this.announcer.textContent = msg; }); }

  /* ------------------------------------------------------------- layout */

  /** Fits the name, places the ink origin under it and draws the paths to the experiences. */
  private layoutPlace() {
    if (this.view.mode !== 'place') return;
    const st = this.root.getBoundingClientRect();
    const title = this.placeHost.querySelector<HTMLElement>('.place-title');
    const inner = title?.querySelector<HTMLElement>('.place-title-inner');
    if (!title || !inner || !st.width) return;
    inner.style.fontSize = '';
    const max = (this.layout === 'wide' ? 0.56 : 0.86) * st.width;
    const w = inner.scrollWidth;
    if (w > max) inner.style.fontSize = `${(parseFloat(getComputedStyle(inner).fontSize) * max) / w}px`;
    // layout boxes, not painted rects: Flip and entrance tweens may be moving things right now
    const tr = box(title, this.root);
    this.root.style.setProperty('--title-h', `${inner.offsetHeight}px`);
    if (!this.inkLocked) this.ink.origin = [(tr.x + tr.w / 2) / st.width, Math.min(0.62, (tr.y + tr.h / 2) / st.height)];
    const svg = this.placeHost.querySelector<SVGSVGElement>('.paths');
    if (!svg) return;
    svg.setAttribute('viewBox', `0 0 ${st.width} ${st.height}`);
    if (this.layout === 'narrow') { svg.replaceChildren(); this.placeHost.querySelectorAll<HTMLElement>('.branch').forEach((b) => b.removeAttribute('style')); return; }
    this.placeBranches(st.width, st.height, inner);
    const ib = box(inner, this.root);
    const ti = { width: ib.w, height: ib.h };
    const tc = { x: ib.x + ib.w / 2, y: ib.y + ib.h / 2 };
    const paths: string[] = [];
    this.placeHost.querySelectorAll<HTMLElement>('.branch').forEach((b) => {
      const ibx = box(b.querySelector<HTMLElement>('.branch-img')!, this.root);
      const im = { left: ibx.x, top: ibx.y, right: ibx.x + ibx.w, bottom: ibx.y + ibx.h, width: ibx.w, height: ibx.h };
      const bc = { x: im.left + im.width / 2, y: im.top + im.height / 2 };
      const dx = bc.x - tc.x, dy = bc.y - tc.y;
      // start on an ellipse just outside the name, end at the image edge facing it
      const rx = ti.width / 2 + 22, ry = ti.height / 2 + 14;
      const t = 1 / Math.sqrt((dx * dx) / (rx * rx) + (dy * dy) / (ry * ry));
      const s = { x: tc.x + dx * t, y: tc.y + dy * t };
      const e = { x: dx > 0 ? im.left - 14 : im.right + 14, y: Math.min(Math.max(s.y, im.top + 18), im.bottom - 18) };
      if (Math.abs(dx) < im.width) { e.x = bc.x; e.y = dy > 0 ? im.top - 14 : im.bottom + 14; }
      const c1 = { x: s.x + (e.x - s.x) * 0.55, y: s.y };
      const c2 = { x: e.x - (e.x - s.x) * 0.15, y: e.y - (e.y - s.y) * 0.1 };
      paths.push(`<path class="path" d="M${s.x.toFixed(1)} ${s.y.toFixed(1)} C${c1.x.toFixed(1)} ${c1.y.toFixed(1)} ${c2.x.toFixed(1)} ${c2.y.toFixed(1)} ${e.x.toFixed(1)} ${e.y.toFixed(1)}"/><circle class="path-dot" cx="${s.x.toFixed(1)}" cy="${s.y.toFixed(1)}" r="2.2"/><circle class="path-end" cx="${e.x.toFixed(1)}" cy="${e.y.toFixed(1)}" r="2.2"/>`);
    });
    const had = svg.childElementCount;
    svg.innerHTML = paths.join('');
    svg.querySelectorAll<SVGPathElement>('.path').forEach((p) => { const L = p.getTotalLength(); p.style.strokeDasharray = `${L}`; p.style.strokeDashoffset = this.pathsDrawn && !this.pathsDrawing ? '0' : `${L}`; });
    if (!this.pathsDrawn || this.pathsDrawing) svg.querySelectorAll('circle').forEach((c) => ((c as SVGElement).style.opacity = '0'));
    void had;
  }
  /**
   * Places the (at most three) experiences around the name, measured rather than fixed, so a long name or
   * a short screen never puts a card over the title: one above-left, one to the right of the name when
   * there is room (otherwise above-right), one below. On short screens the cards use a compact row layout.
   */
  private placeBranches(W: number, H: number, inner: HTMLElement) {
    const list = this.placeHost.querySelector<HTMLElement>('.branches');
    const items = [...this.placeHost.querySelectorAll<HTMLElement>('.branch')];
    if (!list || !items.length) return;
    const ib = box(inner, this.root);
    const sub = this.placeHost.querySelector<HTMLElement>('.place-sub');
    const actions = this.placeHost.querySelector<HTMLElement>('.place-actions');
    const head = 84;
    const bandTop = ib.y - 20;
    const bandBottom = ib.y + ib.h + (sub ? sub.offsetHeight + 34 : 20);
    const actionsTop = actions ? box(actions, this.root).y - 18 : H - 90;
    const above = bandTop - head, below = actionsTop - bandBottom;
    list.classList.remove('is-row');
    list.style.removeProperty('--bw');
    const textH = Math.max(...items.map((b) => b.offsetHeight - b.querySelector<HTMLElement>('.branch-img')!.offsetHeight));
    const mx = Math.max(32, W * 0.07);
    const leftRoom = ib.x - mx - 48, rightRoom = W - (ib.x + ib.w) - mx - 48;
    const pos: [number, number][] = [];
    // Case A, a name that leaves room on both sides: two experiences in the left column, one on the right
    const colFit = Math.floor(((actionsTop - head - 28) / 2 - textH) / 0.75);
    const wA = Math.min(236, W * 0.16, leftRoom, rightRoom, colFit);
    if (wA >= 140) {
      list.style.setProperty('--bw', `${wA}px`);
      const ch = Math.max(...items.map((b) => b.offsetHeight));
      pos[0] = [mx, head + Math.max(0, (bandTop - head - ch) * 0.35)];
      pos[1] = [W - mx - wA, Math.min(Math.max(head, ib.y + ib.h / 2 - ch * 0.32), actionsTop - ch)];
      // the lower card steps in toward the centre as far as the name allows
      const x2 = Math.min(mx + W * 0.09, ib.x - wA - 32);
      pos[2] = [Math.max(mx, x2), Math.max(pos[0][1] + ch + 20, actionsTop - ch)];
    } else {
      // Case B, a long name or a short screen: above-left, right or above-right, below
      const fit = Math.floor((Math.min(above, below) - 18 - textH) / 0.75);
      const bw = Math.min(236, Math.max(0, fit), W * 0.16);
      if (bw >= 140) list.style.setProperty('--bw', `${bw}px`);
      else list.classList.add('is-row');
      const ch = Math.max(...items.map((b) => b.offsetHeight));
      const cw = Math.max(...items.map((b) => b.offsetWidth));
      pos[0] = [mx, Math.max(head, bandTop - ch - Math.min(48, above * 0.25))];
      if (rightRoom >= cw + 22) pos[1] = [W - mx - cw, Math.min(Math.max(head, ib.y + ib.h / 2 - ch * 0.3), actionsTop - ch)];
      else pos[1] = [W - mx - cw, Math.max(head, bandTop - ch - Math.min(20, above * 0.1))];
      pos[2] = [Math.min(W * 0.2, ib.x), Math.min(actionsTop - ch, bandBottom + Math.min(36, below * 0.3))];
    }
    items.forEach((b, i) => { const [x, y] = pos[i] ?? pos[0]; b.style.left = `${Math.round(x)}px`; b.style.top = `${Math.round(y)}px`; b.style.right = 'auto'; b.style.bottom = 'auto'; });
  }

  private pathsDrawn = false;
  /** true between the decision to draw and the draw tween taking over the dash offsets */
  private pathsDrawing = false;
  private inkLocked = false;

  /* ------------------------------------------------------------- scenes */

  /** Completes (never abandons) the running scene, so nothing is left mid-way when the next one starts. */
  private finishScene() {
    const s = this.scene;
    this.scene = null;
    if (s) { s.progress(1); s.kill(); }
    Flip.killFlipsOf?.(this.root.querySelectorAll('[data-flip-id]'), true);
  }

  /** Before a scene changes, bring the top of the stage into view (instantly: the scene itself is the motion). */
  private toTop() {
    if (this.view.presentation === 'dialog') { this.root.scrollTop = 0; return; }
    const top = this.root.getBoundingClientRect().top + scrollY;
    if (Math.abs(scrollY - top) > 2 && this.root.getBoundingClientRect().top < 0) window.scrollTo({ top, behavior: 'instant' as ScrollBehavior });
  }

  private tl(): gsap.core.Timeline { this.finishScene(); this.toTop(); this.scene = gsap.timeline({ defaults: { ease: EASE }, onComplete: () => { this.scene = null; } }); return this.scene; }

  private focus(sel: string, host: ParentNode = this.root) { const el = host.querySelector<HTMLElement>(sel); el?.focus({ preventScroll: true }); }

  /** From the question (or an entry link) to the destination composition. */
  choosePlace(slug: string, opts: { push: boolean; activity?: string | null }) {
    const p = this.places.get(slug);
    if (!p) return;
    const prevMode = this.view.mode;
    const prevPlace = this.place;
    this.setDestination(slug);
    if (opts.activity) this.addActivityWhenKnown(slug, opts.activity);
    this.view = { ...this.view, mode: 'place', returnToReview: false };
    if (opts.push) this.push();
    this.toPlaceScene(prevMode, prevPlace);
  }

  private addActivityWhenKnown(slug: string, id: string) {
    void this.loadExperiences(slug).then((list) => {
      if (Array.isArray(list) && list.some((x) => x.id === id) && !this.draft.activities.includes(id) && this.draft.destination === slug) {
        this.setDraft({ activities: [...this.draft.activities, id] });
      }
    });
  }

  private toPlaceScene(prevMode: Mode, prevPlace: Place | null) {
    this.finishScene(); this.toTop();
    const p = this.place!;
    const reduced = this.reduced.matches;
    // state of everything that may travel, before the DOM changes
    const echo = prevMode === 'ask' && !this.reduced.matches ? this.makeEcho(p.name) : null;
    const fromBuild = prevMode === 'build' || prevMode === 'done';
    const flipState = fromBuild ? Flip.getState(this.buildHost.querySelectorAll('[data-flip-id]')) : echo ? Flip.getState(echo) : null;
    const askEls = this.askEl.querySelectorAll<HTMLElement>('.ask-q, .ask-field, .ask-support, .ask-browse, .ask-resume');
    const oldPlace = prevMode === 'place' && prevPlace && prevPlace.slug !== p.slug ? this.freeze(this.placeHost) : null;
    const oldBuild = fromBuild ? this.freeze(this.buildHost) : null;
    this.pathsDrawn = false;
    this.inkLocked = false;
    this.paint();
    this.layoutPlace();
    this.inkLocked = true;
    const tl = this.tl();
    const title = this.placeHost.querySelector<HTMLElement>('.place-title')!;
    const inner = title.querySelector<HTMLElement>('.place-title-inner')!;
    const sub = this.placeHost.querySelector<HTMLElement>('.place-sub');
    const actions = this.placeHost.querySelector<HTMLElement>('.place-actions');
    const credit = this.placeHost.querySelector<HTMLElement>('.place-credit');
    const ink = this.ink.show(p, STRENGTH.place, echo && !reduced ? 0.3 : 0);

    if (reduced) {
      gsap.set(askEls, { autoAlpha: prevMode === 'ask' ? 1 : 0 });
      tl.to(askEls, { autoAlpha: 0, duration: 0.2, ease: 'none' }, 0);
      if (oldPlace) tl.to(oldPlace, { autoAlpha: 0, duration: 0.2, ease: 'none' }, 0);
      if (oldBuild) tl.to(oldBuild, { autoAlpha: 0, duration: 0.2, ease: 'none' }, 0);
      tl.fromTo(this.placeHost.querySelectorAll('.place-head, .place-actions, .place-credit, .place-status'), { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.25, ease: 'none' }, 0.05);
      tl.add(() => { oldPlace?.remove(); oldBuild?.remove(); echo?.remove(); });
      void ink.spread.then(() => this.revealBranches(true));
      this.focus('.place-title');
      this.say(`${p.name}. ${this.describePlace()}`);
      return;
    }

    // on a phone the name lands at the exact centre first, so the head starts lowered by that much
    const narrowLift = this.layout === 'narrow' && prevMode !== 'place' ? this.narrowLift(title) : 0;
    if (narrowLift) gsap.set(title.parentElement!, { y: narrowLift });
    if (echo && flipState) {
      // the typed name becomes the destination title: one continuous move, then the pull-back
      tl.to(askEls, { autoAlpha: 0, y: -14, duration: 0.42, ease: 'power2.in', stagger: 0.025 }, 0);
      tl.add(Flip.from(flipState, { targets: inner, scale: true, duration: 0.95, ease: 'power2.inOut', zIndex: 20 }), 0);
      tl.add(() => echo.remove(), 0.06);
    } else if (fromBuild && flipState) {
      tl.add(Flip.from(flipState, { targets: this.placeHost.querySelectorAll('[data-flip-id]'), scale: true, duration: 0.95, ease: EASE, zIndex: 20, simple: true }), 0);
      tl.to(oldBuild!, { autoAlpha: 0, duration: 0.45, ease: 'power2.out' }, 0);
      tl.add(() => oldBuild?.remove());
      this.ink.strength(STRENGTH.place, 0.9);
    } else {
      // a different place, or a direct entry: the old name lifts away while the new one settles
      if (oldPlace) tl.to(oldPlace, { autoAlpha: 0, y: -10, duration: 0.5, ease: 'power2.in' }, 0).add(() => oldPlace.remove());
      tl.fromTo(title, { autoAlpha: 0, y: 18 }, { autoAlpha: 1, y: 0, duration: 0.9, ease: 'power3.out' }, oldPlace ? 0.25 : 0.05);
    }
    // pull back: the name settles from slightly large to rest as the wash spreads
    tl.fromTo(title, { scale: 1.06 }, { scale: 1, duration: 1.4, ease: 'power2.inOut' }, 0.6);
    if (narrowLift) {
      // then the composition makes room by lifting the name into the upper third
      tl.to(title.parentElement!, { y: 0, duration: 0.85, ease: EASE }, 0.98);
    }
    if (sub) tl.fromTo(sub, { autoAlpha: 0, y: 8 }, { autoAlpha: 1, y: 0, duration: 0.7, ease: 'power2.out' }, 1.0);
    const status = this.placeHost.querySelector<HTMLElement>('.place-status');
    if (status) tl.fromTo(status, { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.5 }, 1.2);
    if (actions) tl.fromTo(actions, { autoAlpha: 0, y: 10 }, { autoAlpha: 1, y: 0, duration: 0.7, ease: 'power2.out' }, 1.5);
    if (credit) tl.fromTo(credit, { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.8 }, 1.7);
    gsap.set(this.placeHost.querySelectorAll('.branch'), { autoAlpha: 0 });
    const after = this.layout === 'narrow' ? new Promise((r) => setTimeout(r, 1650)) : Promise.race([ink.spread, new Promise((r) => setTimeout(r, 2200))]);
    void after.then(() => this.revealBranches(false));
    this.focus('.place-title');
    this.say(`${p.name}. ${this.describePlace()}`);
  }

  private describePlace() {
    const x = this.exps.get(this.draft.destination ?? '');
    if (!Array.isArray(x)) return 'Loading experiences.';
    return `${Math.min(3, x.length)} of ${x.length} experiences shown. Add any to your trip, or build your trip.`;
  }

  /** Paths draw out from the name, then each experience settles at the end of its path. */
  private revealBranches(reduced: boolean) {
    if (this.view.mode !== 'place') return;
    const branches = this.placeHost.querySelectorAll<HTMLElement>('.branch');
    if (!branches.length) {
      // experiences still loading: try again when they arrive
      const slug = this.draft.destination;
      if (slug && this.exps.get(slug) === 'loading') void this.loadExperiences(slug).then(() => { this.layoutPlace(); this.revealBranches(reduced); });
      return;
    }
    // cards stay hidden by CSS until this point, however late the experiences arrive
    this.placeHost.querySelector('.place')?.classList.add('is-revealed');
    if (this.pathsDrawn) { gsap.set(branches, { autoAlpha: 1 }); return; }
    this.pathsDrawn = true;
    this.pathsDrawing = true;
    this.layoutPlace();
    this.pathsDrawing = false;
    const paths = this.placeHost.querySelectorAll<SVGPathElement>('.path');
    const dots = this.placeHost.querySelectorAll<SVGElement>('.paths circle');
    const spine = this.placeHost.querySelector<HTMLElement>('.branches');
    if (reduced || this.reduced.matches) {
      gsap.set(paths, { strokeDashoffset: 0 }); gsap.set(dots, { opacity: 1 }); if (spine) gsap.set(spine, { '--spine': 1 });
      gsap.fromTo(branches, { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.25, ease: 'none' });
      return;
    }
    const tl = gsap.timeline({ defaults: { ease: 'power2.inOut' } });
    if (this.layout === 'narrow' && spine) tl.fromTo(spine, { '--spine': 0 }, { '--spine': 1, duration: 1.0 }, 0);
    paths.forEach((p, i) => tl.to(p, { strokeDashoffset: 0, duration: 0.95 }, i * 0.16));
    tl.to(dots, { opacity: 1, duration: 0.3, stagger: 0.08 }, 0.1);
    branches.forEach((b, i) => tl.fromTo(b, { autoAlpha: 0, y: 12 }, { autoAlpha: 1, y: 0, duration: 0.8, ease: 'power3.out' }, 0.55 + i * 0.16));
    this.scene?.add(tl, this.scene.time());
  }

  /** On phones the name first lands at the exact centre, then lifts to make room for the paths. */
  private narrowLift(title: HTMLElement) {
    const st = this.root.getBoundingClientRect();
    const r = title.getBoundingClientRect();
    return st.top + st.height / 2 - (r.top + r.height / 2);
  }

  /** A measured copy of the typed text, laid exactly over the input, for the title to fly from. */
  private makeEcho(name: string) {
    const inp = this.askInput;
    const r = inp.getBoundingClientRect();
    const cs = getComputedStyle(inp);
    const s = document.createElement('span');
    s.className = 'ask-echo serif';
    s.textContent = name;
    s.setAttribute('aria-hidden', 'true');
    Object.assign(s.style, {
      position: 'fixed', left: `${r.left + parseFloat(cs.paddingLeft)}px`, top: `${r.top + (r.height - parseFloat(cs.fontSize) * 0.92) / 2}px`,
      fontFamily: cs.fontFamily, fontSize: cs.fontSize, fontWeight: '330', letterSpacing: '-0.03em', lineHeight: '0.92', fontVariationSettings: "'opsz' 72",
      display: 'inline-block', color: cs.color, whiteSpace: 'nowrap', zIndex: '30', pointerEvents: 'none',
    });
    s.dataset.flipId = 'place-title';
    document.body.append(s);
    // the field's own text steps aside so the name is never doubled while it travels
    inp.classList.add('is-handing-off');
    return s;
  }

  /** A frozen, non-interactive copy of a host's current pixels so the outgoing scene can leave while the next arrives. */
  private freeze(host: HTMLElement) {
    if (!host.firstElementChild) return null;
    const ghost = host.cloneNode(true) as HTMLElement;
    ghost.classList.add('stage-ghost');
    ghost.setAttribute('aria-hidden', 'true');
    ghost.inert = true;
    ghost.querySelectorAll('[id]').forEach((n) => n.removeAttribute('id'));
    ghost.querySelectorAll('[data-flip-id]').forEach((n) => n.removeAttribute('data-flip-id'));
    host.after(ghost);
    return ghost;
  }

  /** Back to the question. */
  toAsk(focusInput: boolean, push = true) {
    this.finishScene(); this.toTop();
    const prev = this.view.mode;
    this.view = { ...this.view, mode: 'ask', returnToReview: false };
    if (push) this.push();
    const ghost = this.freeze(prev === 'place' ? this.placeHost : this.buildHost);
    this.ink.clear(0.8);
    this.paint();
    render(html``, this.placeHost);
    render(html``, this.buildHost);
    const askEls = this.askEl.querySelectorAll<HTMLElement>('.ask-q, .ask-field, .ask-support, .ask-browse, .ask-resume:not([hidden])');
    this.askInput.value = '';
    this.askInput.classList.remove('is-handing-off');
    const tl = this.tl();
    const d = this.reduced.matches ? 0.2 : 0.55;
    if (ghost) tl.to(ghost, { autoAlpha: 0, y: this.reduced.matches ? 0 : -10, duration: d * 0.8, ease: 'power2.in' }, 0).add(() => ghost.remove());
    tl.fromTo(askEls, { autoAlpha: 0, y: this.reduced.matches ? 0 : 14 }, { autoAlpha: 1, y: 0, duration: d, ease: 'power2.out', stagger: this.reduced.matches ? 0 : 0.05 }, d * 0.5);
    if (focusInput) this.askInput.focus({ preventScroll: true });
    this.say('Where do you want to go? Type a destination.');
  }

  /** The composition rearranges into the builder: the name and chosen experiences travel into the folio. */
  goBuild(step?: StepId) {
    const target = step ?? (this.draft.activities.length && this.draft.destination ? firstOpenStepAfterExperiences(this.draft, this.contact) : this.draft.destination ? 'experiences' : 'place');
    if (this.draft.activities.length) this.draft.done.experiences = true;
    if (this.draft.destination) this.draft.done.place = true;
    saveDraft(this.draft);
    const prev = this.view.mode;
    this.view = { ...this.view, mode: 'build', step: target, returnToReview: false };
    this.push();
    this.toBuildScene(prev);
  }

  private toBuildScene(prev: Mode) {
    this.finishScene(); this.toTop();
    const reduced = this.reduced.matches;
    const fromPlace = prev === 'place';
    const state = fromPlace ? Flip.getState(this.placeHost.querySelectorAll('[data-flip-id]')) : null;
    const ghost = fromPlace ? this.freeze(this.placeHost) : prev === 'ask' ? null : null;
    const askEls = this.askEl.querySelectorAll<HTMLElement>('.ask-q, .ask-field, .ask-support, .ask-browse, .ask-resume');
    // the file each chosen experience already shows, so its folio insert is a cache hit and never flies in empty
    const loaded = new Map([...this.placeHost.querySelectorAll<HTMLElement>('.branch')].map((b) => [b.dataset.id!, b.querySelector('img')?.currentSrc ?? '']));
    render(html``, this.placeHost);
    this.paint();
    this.buildHost.querySelectorAll<HTMLElement>('.insert-img, .bar-thumb').forEach((s) => { const src = loaded.get(s.dataset.flipId!.slice(4)); const im = s.querySelector('img'); if (src && im) im.src = src; });
    this.ink.origin = this.layout === 'wide' ? [0.76, 0.32] : [0.5, 0.2];
    if (this.place && this.ink.current !== this.place.slug) this.ink.show(this.place, STRENGTH.build);
    else this.ink.strength(STRENGTH.build, reduced ? 0.2 : 1.0);
    const tl = this.tl();
    const q = this.buildHost.querySelector<HTMLElement>('.qpanel');
    const paper = this.buildHost.querySelector<HTMLElement>('.folio-paper');
    // rows that hold travelling elements stay visible; only their words are faded in
    const rows = this.buildHost.querySelectorAll<HTMLElement>('.folio .frow:not([data-row="experiences"]), .folio .frow[data-row="experiences"] :is(.frow-label, .insert-title, .frow-edit), .folio-sub, .folio-kicker, .folio-band, .folio-foot');
    const bar = this.buildHost.querySelector<HTMLElement>('.folio-bar');
    if (prev === 'ask') tl.to(askEls, { autoAlpha: 0, duration: reduced ? 0.2 : 0.4, ease: 'power2.in' }, 0);
    if (reduced) {
      if (ghost) tl.to(ghost, { autoAlpha: 0, duration: 0.2, ease: 'none' }, 0).add(() => ghost.remove());
      tl.fromTo(this.buildHost.firstElementChild, { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.25, ease: 'none' }, 0.05);
    } else {
      if (ghost) {
        // everything that does not travel leaves together, on the same clock as the arrivals
        ghost.querySelectorAll<HTMLElement>('.place-title').forEach((n) => (n.style.visibility = 'hidden'));
        const landing = new Set([...this.buildHost.querySelectorAll<HTMLElement>('[data-flip-id^="exp-"]')].map((n) => n.dataset.flipId));
        ghost.querySelectorAll<HTMLElement>('.branch').forEach((b) => { if (landing.has('exp-' + b.dataset.id)) b.querySelector<HTMLElement>('.branch-img')!.style.visibility = 'hidden'; });
        tl.to(ghost, { autoAlpha: 0, duration: 0.55, ease: 'power2.out' }, 0).add(() => ghost.remove());
      }
      if (paper) tl.fromTo(paper, { clipPath: 'inset(0% 0% 100% 0%)' }, { clipPath: 'inset(0% 0% 0% 0%)', duration: 0.8, ease: 'power3.inOut' }, 0.05);
      if (state) tl.add(Flip.from(state, { targets: this.buildHost.querySelectorAll('[data-flip-id]'), scale: true, duration: 0.95, ease: EASE, zIndex: 20 }), 0.05);
      // each row is inked in as the sheet reaches it, so the paper is never blank
      tl.fromTo(rows, { autoAlpha: 0, y: 6 }, { autoAlpha: 1, y: 0, duration: 0.45, ease: 'power2.out', stagger: 0.045 }, 0.2);
      if (q) tl.fromTo(q, { autoAlpha: 0, x: this.layout === 'wide' ? -20 : 0, y: this.layout === 'wide' ? 0 : 14 }, { autoAlpha: 1, x: 0, y: 0, duration: 0.8, ease: 'power3.out' }, 0.4);
      // the bar's paper fades in while the name and thumbnails travel into it
      if (bar) { tl.fromTo(bar, { '--bar-bg': 0 }, { '--bar-bg': 1, duration: 0.6, ease: 'power2.out' }, 0.25); tl.fromTo(bar.querySelectorAll('.folio-bar-meta, .folio-bar-open'), { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.5 }, 0.45); }
    }
    tl.add(() => this.focus('#q-title, #folio-title-review'), reduced ? 0.1 : 0.45);
    this.say(`Question: ${this.buildHost.querySelector('#q-title')?.textContent ?? ''}`);
  }

  /** Between questions: the question changes in place, and the folio row that just changed is inked in. */
  private toStep(step: StepId, opts: { push?: boolean; inkRow?: StepId | null } = {}) {
    this.finishScene(); this.toTop();
    const prevStep = this.view.step;
    const wasReview = prevStep === 'review';
    const toReview = step === 'review';
    const reduced = this.reduced.matches;
    // the folio becomes the main surface at review: carry it there
    const folioState = (wasReview !== toReview) && this.layout === 'wide' ? Flip.getState(this.buildHost.querySelectorAll('.folio-title, .insert-img')) : null;
    const ghost = this.freeze(this.buildHost.querySelector('.qpanel') ? this.buildHost.querySelector<HTMLElement>('.build')! : this.buildHost);
    if (ghost) ghost.querySelectorAll<HTMLElement>('.folio-col, .folio-bar').forEach((n) => (n.style.visibility = toReview || wasReview ? 'hidden' : 'hidden'));
    this.view = { ...this.view, mode: 'build', step };
    if (opts.push !== false) this.push();
    this.paint();
    this.ink.strength(toReview ? STRENGTH.review : STRENGTH.build, 0.8);
    const tl = this.tl();
    const q = this.buildHost.querySelector<HTMLElement>(toReview ? '.review' : '.q');
    if (reduced) {
      if (ghost) { ghost.remove(); }
      tl.fromTo(q, { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.2, ease: 'none' });
    } else {
      // the outgoing question and the next one overlap, so the panel is never empty
      if (ghost) tl.to(ghost, { autoAlpha: 0, y: -8, duration: 0.3, ease: 'power1.in' }, 0).add(() => ghost.remove(), 0.3);
      if (folioState) {
        tl.add(Flip.from(folioState, { targets: this.buildHost.querySelectorAll('.folio-title, .insert-img'), scale: true, duration: 0.9, ease: EASE, zIndex: 20 }), 0);
        tl.fromTo(this.buildHost.querySelectorAll(toReview ? '.review .frow:not([data-row="experiences"]), .review .frow[data-row="experiences"] :is(.frow-label, .insert-title, .frow-edit), .review .folio-head > :not(.folio-title), .review-intro, .send' : '.qpanel, .folio-col .frow:not([data-row="experiences"]), .folio-col .frow[data-row="experiences"] :is(.frow-label, .insert-title, .frow-edit)'), { autoAlpha: 0, y: 10 }, { autoAlpha: 1, y: 0, duration: 0.55, ease: 'power2.out', stagger: 0.03 }, 0.3);
        const paper = this.buildHost.querySelector('.folio-paper');
        if (paper) tl.fromTo(paper, { clipPath: 'inset(0% 0% 100% 0%)' }, { clipPath: 'inset(0% 0% 0% 0%)', duration: 0.9 }, 0.05);
      } else {
        tl.fromTo(q, { autoAlpha: 0, y: 12 }, { autoAlpha: 1, y: 0, duration: 0.5, ease: 'power3.out' }, 0.08);
      }
      const row = opts.inkRow ? this.buildHost.querySelector<HTMLElement>(`.folio-col .frow[data-row="${opts.inkRow}"] .frow-body, .folio-bar`) : null;
      if (row) tl.fromTo(row, { clipPath: 'inset(0% 100% 0% 0%)', autoAlpha: 0.2 }, { clipPath: 'inset(0% 0% 0% 0%)', autoAlpha: 1, duration: 0.9, ease: 'power2.out' }, 0.2);
    }
    tl.add(() => this.focus(toReview ? '#folio-title-review' : '#q-title'), reduced ? 0 : 0.2);
    const t = this.buildHost.querySelector(toReview ? '#folio-title-review' : '#q-title')?.textContent ?? '';
    this.say(toReview ? 'Review your trip brief before sending.' : `Question: ${t}`);
  }

  /* ------------------------------------------------------------ builder */

  private next() {
    const step = this.view.step;
    const errs = this.stepErrors(step);
    this.errors = errs;
    if (Object.keys(errs).length) {
      this.paint();
      requestAnimationFrame(() => this.buildHost.querySelector<HTMLElement>('[aria-invalid="true"], .field-err')?.closest('.field, fieldset')?.querySelector<HTMLElement>('input, select, button')?.focus());
      this.say(`Please check: ${Object.values(errs).join(' ')}`);
      return;
    }
    this.notice = null;
    this.draft.done[step] = true;
    if (step === 'place' && !this.draft.done.experiences) this.draft.done.experiences = undefined as never;
    saveDraft(this.draft);
    const go: StepId = this.view.returnToReview && step !== 'place' ? 'review'
      : step === 'place' ? 'experiences' : nextStep(step);
    if (go === 'review' && !allComplete(this.draft, this.contact)) { this.view.returnToReview = false; this.toStep(firstOpenStep(this.draft, this.contact), { inkRow: step }); return; }
    if (go === 'review') this.view.returnToReview = false;
    this.toStep(go, { inkRow: step });
  }

  private stepErrors(step: StepId): Record<string, string> {
    const all = validate(this.payload(), { today: isoToday() }) as Record<string, string>;
    const keys = Object.entries(STEP_FOR_FIELD).filter(([, s]) => s === step).map(([k]) => k);
    const out: Record<string, string> = {};
    for (const k of keys) if (all[k]) out[k] = all[k];
    if (step === 'experiences') delete out.activityIds;
    return out;
  }

  private back() {
    const step = this.view.step;
    this.errors = {};
    if (this.view.mode === 'build' && step === 'review') { this.toStep('contact'); return; }
    if (this.view.returnToReview) { this.view.returnToReview = false; this.toStep('review'); return; }
    const i = STEPS.findIndex((s) => s.id === step);
    if (step === 'experiences' || (step === 'place' && this.place)) {
      // back from the first questions returns to the destination composition
      const prev = this.view.mode;
      this.view = { ...this.view, mode: 'place' };
      this.push();
      this.toPlaceScene(prev, this.place);
      return;
    }
    if (i > 0) this.toStep(STEPS[i - 1].id);
  }

  private edit(step: StepId) {
    if (this.sheet) this.closeSheet(false);
    this.errors = {};
    const fromReview = this.view.step === 'review';
    this.view.returnToReview = fromReview;
    if (this.view.mode !== 'build') { this.view = { ...this.view, mode: 'build', step, returnToReview: false }; this.push(); this.toBuildScene('place'); return; }
    this.toStep(step);
  }

  /* ------------------------------------------------------------- submit */

  private payload(): TripRequestInput {
    const d = this.draft, c = this.contact;
    return {
      origin: d.origin, destination: d.destination ?? '', nationality: nationalityValue(d), startDate: d.startDate, endDate: d.endDate,
      adults: d.adults, kids: d.kids, airlinePreference: d.airline, hotelPreference: d.hotel, flightClass: d.flightClass, visaStatus: d.visa,
      passengerName: c.name, email: c.email.trim(), phoneCountryCode: c.phoneCode, phoneNumber: c.phone, activityIds: d.activities,
    };
  }

  private async send() {
    if (this.submitState.status === 'sending') return; // duplicate clicks
    const body = this.payload();
    const errs = validate(body, { today: isoToday() }) as Record<string, string>;
    if (Object.keys(errs).length) {
      this.submitState = { status: 'error', message: 'A few answers need another look before this can be sent:', errors: errs, retry: false };
      this.paint();
      this.focus('#send-error');
      return;
    }
    this.submitState = { status: 'sending' };
    this.paint();
    this.inflight = new AbortController();
    const timeout = setTimeout(() => this.inflight?.abort(), 20000);
    try {
      const res = await fetch('/api/trip-requests', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: this.inflight.signal });
      const j = await res.json().catch(() => ({}));
      if (res.ok && j.ok && j.id) {
        this.sent = { draft: { ...this.draft }, contact: { ...this.contact } };
        this.result = { reference: j.reference, environment: j.environment, name: this.contact.name.trim(), place: this.place?.name ?? '', email: this.contact.email.trim() };
        try { sessionStorage.setItem(SENT_KEY, JSON.stringify({ reference: j.reference, place: this.result.place, environment: j.environment })); } catch { /* ignore */ }
        clearStored();
        this.draft = emptyDraft();
        this.contact = emptyContact();
        this.submitState = { status: 'idle' };
        this.toDone();
        return;
      }
      if (res.status === 409 && Array.isArray(j.unavailable)) {
        this.setDraft({ activities: this.draft.activities.filter((id) => !j.unavailable.includes(id)) }, false);
        this.submitState = { status: 'error', message: `${j.unavailable.length === 1 ? 'One experience is' : 'Some experiences are'} no longer offered and ${j.unavailable.length === 1 ? 'was' : 'were'} removed. Check the brief, then send again.`, retry: true };
      } else if (res.status === 400 && j.errors) {
        this.errors = j.errors;
        this.submitState = { status: 'error', message: 'A few answers need another look:', errors: j.errors, retry: false };
      } else {
        this.submitState = { status: 'error', message: j.message ?? 'We couldn’t send your trip brief just now.', retry: true };
      }
    } catch {
      this.submitState = { status: 'error', message: 'The connection dropped before we heard back, so we can’t be sure it arrived. Sending again is safe: a repeat within 15 minutes is recognised and not duplicated.', retry: true };
    } finally {
      clearTimeout(timeout);
      this.inflight = null;
    }
    this.paint();
    this.focus('#send-error');
  }

  private toDone() {
    this.finishScene(); this.toTop();
    const state = this.layout === 'wide' ? Flip.getState(this.buildHost.querySelectorAll('.folio-title, .insert-img')) : null;
    const ghost = this.freeze(this.buildHost);
    this.view = { ...this.view, mode: 'done', returnToReview: false };
    history.replaceState({ j: 1 }, '', urlFor('done', null, null));
    this.paint();
    this.ink.strength(STRENGTH.done, 0.9);
    const tl = this.tl();
    const reduced = this.reduced.matches;
    if (ghost) tl.to(ghost, { autoAlpha: 0, duration: reduced ? 0.2 : 0.45 }, 0).add(() => ghost.remove());
    if (state && !reduced) tl.add(Flip.from(state, { targets: this.buildHost.querySelectorAll('.folio-title, .insert-img'), scale: true, duration: 0.9, zIndex: 20 }), 0);
    tl.fromTo(this.buildHost.querySelectorAll('.done-copy > *'), { autoAlpha: 0, y: reduced ? 0 : 10 }, { autoAlpha: 1, y: 0, duration: reduced ? 0.25 : 0.6, stagger: reduced ? 0 : 0.06, ease: 'power2.out' }, 0.25);
    tl.add(() => this.focus('#done-title'), 0.3);
    this.say(`Sent. ${this.result?.place} trip brief received, reference ${this.result?.reference}. A planner will contact you. Nothing has been booked or charged.`);
  }

  private restart() {
    this.result = null; this.sent = null;
    try { sessionStorage.removeItem(SENT_KEY); } catch { /* ignore */ }
    this.view = { ...this.view, mode: 'ask' };
    if (this.view.presentation === 'dialog') { this.view = { ...this.view, mode: 'build', step: 'place' }; this.push(); this.toBuildScene('done'); return; }
    this.push();
    this.toAsk(true, false);
  }

  /* ------------------------------------------------------------- sheets */

  private openSheet(s: Sheet, from: HTMLElement) {
    this.sheet = s;
    this.sheetReturn = from;
    // modal: everything except the sheet is inert, the page as well as the rest of the stage
    this.root.querySelectorAll<HTMLElement>('.stage-ask, .stage-place, .stage-build, .stage-top').forEach((n) => (n.inert = true));
    document.querySelectorAll<HTMLElement>('[data-page-part], .skip-link').forEach((n) => (n.inert = true));
    this.paint();
    const panel = this.sheetHost.querySelector<HTMLElement>('.sheet-panel');
    const scrim = this.sheetHost.querySelector<HTMLElement>('.sheet-scrim');
    if (panel) {
      const narrow = this.layout === 'narrow';
      const r = this.reduced.matches;
      // opacity, never visibility: the panel must be focusable from its first frame
      gsap.fromTo(scrim, { opacity: 0 }, { opacity: 1, duration: r ? 0.15 : 0.4 });
      gsap.fromTo(panel, r ? { opacity: 0 } : { opacity: 0, x: narrow ? 0 : 40, y: narrow ? 40 : 0 }, { opacity: 1, x: 0, y: 0, duration: r ? 0.2 : 0.55, ease: 'power3.out' });
    }
    this.focus('#sheet-title', this.sheetHost);
  }

  private closeSheet(restore = true) {
    if (!this.sheet) return;
    const panel = this.sheetHost.querySelector<HTMLElement>('.sheet-panel');
    const done = () => {
      this.sheet = null;
      this.root.querySelectorAll<HTMLElement>('.stage-ask, .stage-place, .stage-build, .stage-top').forEach((n) => (n.inert = false));
      if (this.view.presentation !== 'dialog') document.querySelectorAll<HTMLElement>('[data-page-part], .skip-link').forEach((n) => (n.inert = false));
      this.paint();
      if (restore && this.sheetReturn?.isConnected) this.sheetReturn.focus({ preventScroll: true });
      else if (restore) this.focus(this.view.mode === 'place' ? '.place-title' : '#q-title, #folio-title-review');
    };
    if (!panel || this.reduced.matches) { done(); return; }
    gsap.to(this.sheetHost.querySelector('.sheet-scrim'), { opacity: 0, duration: 0.3 });
    gsap.to(panel, { opacity: 0, x: this.layout === 'narrow' ? 0 : 30, y: this.layout === 'narrow' ? 30 : 0, duration: 0.3, ease: 'power2.in', onComplete: done });
  }

  private renderSheet(c: Ctx) {
    const s = this.sheet;
    if (!s) { render(html``, this.sheetHost); this.sheetHost.hidden = true; return; }
    this.sheetHost.hidden = false;
    const label = s.kind === 'all' ? `Experiences in ${c.place?.name}` : s.kind === 'folio' ? 'Your trip brief' : 'Experience details';
    render(html`
      <div class="sheet-scrim" @click=${() => this.closeSheet()}></div>
      <div class="sheet-panel sheet--${s.kind}" role="dialog" aria-modal="true" aria-labelledby="sheet-title">
        <div class="sheet-top">
          <p class="eyebrow">${label}</p>
          <button type="button" class="sheet-close" @click=${() => this.closeSheet()}><span aria-hidden="true">×</span><span class="visually-hidden">Close</span></button>
        </div>
        <div class="sheet-body">
          ${s.kind === 'detail' ? detailView(c, s.id)
            : s.kind === 'all' ? html`<h2 class="sheet-title serif" id="sheet-title" tabindex="-1">All experiences in ${c.place?.name}</h2><p class="muted sheet-help">Add as many as you like. ${c.draft.activities.length ? `${c.draft.activities.length} chosen so far.` : ''}</p>${experienceList(c)}`
            : folioView(c, { mode: 'sheet' })}
        </div>
        ${s.kind === 'all' ? html`<div class="sheet-foot"><button type="button" class="btn" @click=${() => { this.closeSheet(false); this.goBuild(); }}>Build my trip <span class="arrow" aria-hidden="true">→</span></button></div>` : ''}
        ${s.kind === 'folio' ? html`<div class="sheet-foot"><button type="button" class="btn btn--quiet" @click=${() => this.closeSheet()}>Back to the question</button></div>` : ''}
      </div>`, this.sheetHost);
  }

  /** A small confirmation on the control that was just pressed. */
  private pulsePick(id: string) {
    if (this.reduced.matches) return;
    requestAnimationFrame(() => {
      const marks = this.root.querySelectorAll<HTMLElement>(`[data-id="${id}"] .pick-mark, .xrow .pick[aria-pressed] .pick-mark`);
      const on = [...marks].filter((m) => m.closest('.pick')?.getAttribute('aria-pressed') === 'true' && (m.closest('[data-id]') as HTMLElement | null)?.dataset.id === id);
      if (on.length) gsap.fromTo(on, { scale: 0.6 }, { scale: 1, duration: 0.45, ease: 'back.out(3)' });
    });
  }

  /* ------------------------------------------------- entries, dialog, history */

  /** An entry link from the page: destination, destination + experience, or the builder. */
  private enter(trigger: HTMLElement, url: URL) {
    const p = new URLSearchParams(url.search);
    const slug = p.get('d');
    const act = p.get('a');
    const q = p.get('q') as StepId | null;
    const heroVisible = this.root.getBoundingClientRect().bottom > innerHeight * 0.6 && this.view.presentation === 'inline';
    if (!heroVisible) this.openDialog(trigger);
    if (slug && this.places.has(slug)) {
      if (act) {
        // a featured experience: its destination and the experience are chosen; the builder opens at experiences
        this.setDestination(slug);
        this.addActivityWhenKnown(slug, act);
        this.draft.done.place = true; saveDraft(this.draft);
        const prev = this.view.mode;
        this.view = { ...this.view, mode: 'build', step: 'experiences', returnToReview: false };
        this.push();
        this.ink.origin = this.layout === 'wide' ? [0.76, 0.32] : [0.5, 0.2];
        this.ink.show(this.place!, STRENGTH.build);
        this.toBuildScene(prev === 'build' ? 'place' : prev);
      } else {
        this.choosePlace(slug, { push: true });
      }
    } else if (q || trigger.dataset.journey === 'build') {
      const step = this.draft.destination ? firstOpenStep(this.draft, this.contact) : 'place';
      const prev = this.view.mode;
      this.view = { ...this.view, mode: 'build', step, returnToReview: false };
      this.push();
      if (this.place && this.ink.current !== this.place.slug) { this.ink.origin = this.layout === 'wide' ? [0.76, 0.32] : [0.5, 0.2]; this.ink.show(this.place, STRENGTH.build); }
      this.toBuildScene(prev === 'build' ? 'ask' : prev);
    } else {
      this.toAsk(true);
    }
  }

  private openDialog(trigger: HTMLElement) {
    if (this.view.presentation === 'dialog') return;
    this.finishScene();
    this.dialogReturn = trigger;
    this.dialogDepth = 0;
    this.view.presentation = 'dialog';
    this.root.classList.add('is-dialog');
    this.root.setAttribute('role', 'dialog');
    this.root.setAttribute('aria-modal', 'true');
    this.root.setAttribute('aria-label', 'Plan a trip');
    document.querySelectorAll<HTMLElement>('[data-page-part]').forEach((n) => (n.inert = true));
    document.documentElement.classList.add('is-locked');
    // the stage opens over the page as paper; its content then arrives through the normal scenes
    this.view.mode = 'ask';
    render(html``, this.placeHost); render(html``, this.buildHost);
    gsap.set(this.askEl.querySelectorAll('.ask-q, .ask-field, .ask-support, .ask-browse, .ask-resume'), { autoAlpha: 0 });
    // opacity only: a visibility-hidden stage could not take focus
    gsap.fromTo(this.root, { opacity: 0 }, { opacity: 1, duration: this.reduced.matches ? 0.15 : 0.35, ease: 'power1.out' });
  }

  /** Close the dialog (or, inline, return to the question). History entries made inside are unwound. */
  close() {
    if (this.view.presentation !== 'dialog') { this.toAsk(true); return; }
    if (this.dialogDepth > 0) { this.closing = true; history.go(-this.dialogDepth); return; }
    this.closeDialogNow();
  }
  private closing = false;

  private closeDialogNow() {
    this.finishScene();
    const done = () => {
      this.root.classList.remove('is-dialog');
      this.root.removeAttribute('role'); this.root.removeAttribute('aria-modal'); this.root.removeAttribute('aria-label');
      document.querySelectorAll<HTMLElement>('[data-page-part]').forEach((n) => (n.inert = false));
      document.documentElement.classList.remove('is-locked');
      this.view = { ...this.view, presentation: 'inline', mode: 'ask', returnToReview: false };
      this.ink.clear(0.01);
      render(html``, this.placeHost); render(html``, this.buildHost);
      this.sheet = null;
      this.paint();
      gsap.set(this.root, { clearProps: 'opacity,visibility' });
      gsap.set(this.askEl.querySelectorAll('.ask-q, .ask-field, .ask-support, .ask-browse, .ask-resume'), { clearProps: 'all' });
      this.askInput.value = '';
      this.askInput.classList.remove('is-handing-off');
      this.dialogDepth = 0;
      const back = this.dialogReturn;
      this.dialogReturn = null;
      if (back?.isConnected) back.focus({ preventScroll: true });
    };
    gsap.to(this.root, { opacity: 0, duration: this.reduced.matches ? 0.15 : 0.3, ease: 'power1.in', onComplete: done });
  }

  private push() {
    const url = urlFor(this.view.mode, this.draft.destination, this.view.mode === 'build' ? this.view.step : null);
    if (url === location.pathname + location.search + location.hash) return;
    history.pushState({ j: 1, dialog: this.view.presentation === 'dialog' }, '', url);
    if (this.view.presentation === 'dialog') this.dialogDepth++;
  }

  /** Apply the URL: initial load, refresh and browser Back/Forward all come through here. */
  private fromUrl(isPop: boolean) {
    const u = readUrl();
    if (this.sheet) this.closeSheet(false);
    if (isPop && this.view.presentation === 'dialog') {
      this.dialogDepth = Math.max(0, this.dialogDepth - 1);
      if (u.mode === 'ask' || this.closing || !history.state?.j) { this.closing = false; this.dialogDepth = 0; this.closeDialogNow(); return; }
    }
    if (u.mode === 'done') {
      if (this.result) { this.view.mode = 'done'; this.paint(); return; }
      let s: { reference: string; place: string; environment: string } | null = null;
      try { s = JSON.parse(sessionStorage.getItem(SENT_KEY) ?? 'null'); } catch { /* ignore */ }
      if (s) { this.result = { ...s, name: '', email: 'the email address you gave' }; this.view.mode = 'done'; this.paint(); this.ink.clear(0.01); return; }
      history.replaceState(null, '', '/');
      u.mode = 'ask';
    }
    if (u.slug && !this.places.has(u.slug)) {
      history.replaceState(null, '', '/');
      const hint = this.root.querySelector<HTMLElement>('#ask-hint');
      if (hint) { hint.textContent = 'We couldn’t find that destination. Type a country or city to choose one.'; hint.hidden = false; }
      if (this.view.mode !== 'ask') this.toAsk(false, false);
      return;
    }
    const prev = this.view.mode;
    if (u.mode === 'ask') {
      if (prev !== 'ask') this.toAsk(false, false);
      else this.paint();
      if (!isPop && u.activity) { /* ignore stray activity without destination */ }
      return;
    }
    const prevPlace = this.place;
    if (u.slug) this.setDestination(u.slug);
    if (u.activity && u.slug) this.addActivityWhenKnown(u.slug, u.activity);
    if (this.draft.destination) void this.loadExperiences(this.draft.destination);
    if (u.mode === 'place') {
      this.view = { ...this.view, mode: 'place', returnToReview: false };
      this.toPlaceScene(prev === 'place' && prevPlace?.slug === this.draft.destination ? 'ask' : prev, prevPlace);
      if (!isPop && prev === 'ask') this.root.scrollIntoView?.({ block: 'start' });
      return;
    }
    // build
    let step = u.step ?? 'place';
    if (step === 'review' && !allComplete(this.draft, this.contact)) { step = firstOpenStep(this.draft, this.contact); history.replaceState({ j: 1 }, '', urlFor('build', this.draft.destination, step)); }
    if (prev === 'build') { this.toStep(step, { push: false }); return; }
    this.view = { ...this.view, mode: 'build', step, returnToReview: false };
    if (this.place) { this.ink.origin = this.layout === 'wide' ? [0.76, 0.32] : [0.5, 0.2]; this.ink.show(this.place, STRENGTH.build); }
    this.toBuildScene(prev);
    if (!isPop) gsap.set(this.askEl.querySelectorAll('.ask-q, .ask-field, .ask-support, .ask-browse, .ask-resume'), { autoAlpha: 0 });
  }
}

/** Untransformed layout box of an element relative to an ancestor (sums offsetLeft/Top). */
function box(el: HTMLElement, root: HTMLElement) {
  let x = 0, y = 0, n: HTMLElement | null = el;
  while (n && n !== root) { x += n.offsetLeft; y += n.offsetTop; n = n.offsetParent as HTMLElement | null; }
  return { x, y, w: el.offsetWidth, h: el.offsetHeight };
}

function nextStep(s: StepId): StepId {
  const i = STEPS.findIndex((x) => x.id === s);
  return STEPS[Math.min(STEPS.length - 1, i + 1)].id;
}
function allComplete(d: Draft, c: Contact) { return QUESTION_STEPS.every((s) => stepComplete(s.id, d, c) || (s.id === 'experiences' && d.done.experiences)); }
function firstOpenStepAfterExperiences(d: Draft, c: Contact): StepId {
  const s = firstOpenStep({ ...d, done: { ...d.done, experiences: true, place: true } }, c);
  return s;
}
