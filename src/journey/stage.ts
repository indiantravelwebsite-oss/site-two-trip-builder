/**
 * The journey stage: one full-viewport surface, one state, every entry point.
 *
 *   ask    the hero question (server-rendered, enhanced here)
 *   place  the destination composition: ink reveal, the name, up to three experience paths
 *   build  one question at a time beside the live trip brief (a compact summary on narrow screens)
 *   done   the server has accepted the request
 *
 * Inline in the hero it scrolls with the page; opened from lower sections it is a modal dialog
 * (inert page, focus contained, Escape, focus returned). Browser history mirrors the journey:
 * ?d=<slug> for the place, &q=<question> for the builder.
 *
 * Motion follows motion.ts: an input's own feedback paints at once; the scene or step it causes starts on
 * the next frame. Each scene is one GSAP timeline that the next input completes (never abandons), so nothing
 * is stranded mid-way. Flip carries the destination name and chosen experiences between layouts. Reduced
 * motion swaps every spatial move for a short fade and keeps the same states.
 */
import gsap from 'gsap';
import { Flip } from 'gsap/Flip';
import { render, html } from 'lit-html';
import type { Place, Experience } from '../lib/catalogue';
import { Combobox } from './combobox';
import { Ink, STRENGTH } from './ink';
import { loadImage, placeTextureUrl } from './media';
import { validate, type TripRequestInput, isoToday } from './contract';
import { T, EASE_MOVE, EASE_IN, EASE_OUT, PLACE_TIMES, nextFrame } from './motion';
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
type Rect = [number, number, number, number];

const SENT_KEY = 'site2.sent.v1';
const ASK_PARTS = '.ask-q, .ask-field, .ask-support, .ask-browse, .ask-resume';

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
  /** increases with every scene request; a deferred scene whose token is stale does nothing */
  private seq = 0;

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
    this.ink.onImage = (st) => { root.dataset.photo = st === 'yes' ? '1' : st === 'no' ? '0' : 'loading'; };
    this.ink.reduced = this.reduced.matches;
    root.dataset.webgl = this.ink.webgl ? '1' : '0';
    this.reduced.addEventListener('change', () => { this.ink.reduced = this.reduced.matches; this.finishScene(); this.paint(); this.layoutPlace(true); });
    this.narrowMq.addEventListener('change', () => { this.finishScene(); this.paint(); this.layoutPlace(true); this.layoutBuild(); });
    let rz = 0;
    addEventListener('resize', () => { cancelAnimationFrame(rz); rz = requestAnimationFrame(() => { this.layoutPlace(); this.layoutBuild(); }); });
    document.fonts?.ready.then(() => this.layoutPlace(true));

    new Combobox({
      input: this.askInput,
      list: root.querySelector('#ask-list')!,
      status: root.querySelector('#ask-status')!,
      hint: root.querySelector('#ask-hint') ?? undefined,
      places: () => [...this.places.values()],
      onSelect: (p) => this.choosePlace(p.slug, { push: true, fromField: true }),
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
    const typing = (on: boolean) => root.classList.toggle('is-typing', on && this.layout === 'narrow');
    root.addEventListener('focusin', (e) => typing(!!(e.target as HTMLElement).matches?.('.stage-build input[type=text], .stage-build input[type=email], .stage-build input[type=tel], .stage-build input[type=date], .stage-build select')));
    root.addEventListener('focusout', () => typing(false));
    // when a software keyboard shrinks the visible area, keep the field being typed in on screen
    const keepFieldVisible = () => {
      const el = document.activeElement as HTMLElement | null;
      if (!el?.matches?.('.stage-build input, .stage-build select') || this.layout !== 'narrow') return;
      requestAnimationFrame(() => el.scrollIntoView({ block: 'center', behavior: 'instant' as ScrollBehavior }));
    };
    (window.visualViewport ?? window).addEventListener('resize', keepFieldVisible);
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
        // a late answer for a place the visitor has since left never repaints the current scene
        if (this.draft.destination === slug) { this.paint(); if (this.view.mode === 'place') this.revealBranches(this.scene ?? undefined, PLACE_TIMES.paths + (this.layout === 'narrow' ? 0.18 : 0)); }
        return j.experiences as Exps;
      },
      () => { this.exps.set(slug, 'error'); if (this.draft.destination === slug) this.paint(); return 'error' as Exps; },
    );
  }

  private setDraft(patch: Partial<Draft>, repaint = true) {
    const prev = { draft: this.draft, contact: this.contact };
    this.draft = { ...this.draft, ...patch };
    saveDraft(this.draft);
    for (const k of Object.keys(patch)) delete this.errors[k === 'airline' ? 'airlinePreference' : k === 'hotel' ? 'hotelPreference' : k === 'visa' ? 'visaStatus' : k];
    if (repaint) this.paintLive(prev);
  }

  private setContact(patch: Partial<Contact>) {
    const prev = { draft: this.draft, contact: this.contact };
    this.contact = { ...this.contact, ...patch };
    saveContact(this.contact);
    if ('name' in patch) delete this.errors.passengerName;
    if ('email' in patch) delete this.errors.email;
    if ('phone' in patch) delete this.errors.phoneNumber;
    this.paintLive(prev);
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
    // where the choice goes is read before the repaint; the copy travels after it, so the press paints first
    const from = this.root.querySelector<HTMLImageElement>(`.branch[data-id="${id}"] .branch-img img`);
    const fromBox = from?.getBoundingClientRect() ?? null;
    this.setDraft({ activities: on ? this.draft.activities.filter((a) => a !== id) : [...this.draft.activities, id] });
    this.say(`${title} ${on ? 'removed from' : 'added to'} your trip. ${this.draft.activities.length} chosen.`);
    this.pulsePick(id, !on);
    // the travelling copy starts after the press has painted (its target is measured then, not in this task)
    if (from && fromBox && this.view.mode === 'place') void nextFrame().then(() => this.carry(from, fromBox, !on));
  };

  /**
   * The selection visibly goes somewhere: a small copy of the photograph travels from its card, down the
   * fan, into "Build my trip" (the trip being assembled); removing sends it back. Decorative and
   * pointer-transparent, so every control stays usable while it moves.
   */
  private carry(img: HTMLImageElement, box: DOMRect, adding: boolean) {
    if (this.reduced.matches || !img.complete || !img.naturalWidth) return;
    const target = this.placeHost.querySelector<HTMLElement>('.place-build');
    if (!target) return;
    const t = target.getBoundingClientRect();
    const end = { x: t.left + Math.min(t.width - 40, 150), y: t.top + t.height / 2 };
    const size = 44;
    const ghost = document.createElement('img');
    ghost.src = img.currentSrc; ghost.alt = ''; ghost.className = 'carry';
    ghost.setAttribute('aria-hidden', 'true');
    document.body.append(ghost);
    // a small token lifts off the centre of the photograph (it never covers the card) and travels
    const a = { x: box.left + box.width / 2 - size / 2, y: box.top + box.height / 2 - size / 2, s: 1 };
    const b = { x: end.x - size / 2, y: end.y - size / 2, s: 0.55 };
    const [p0, p1] = adding ? [a, b] : [b, a];
    gsap.set(ghost, { x: p0.x, y: p0.y, scale: adding ? 0.6 : p0.s, opacity: 0 });
    gsap.to(ghost, { opacity: 0.95, duration: 0.12, ease: 'power1.out' });
    if (adding) gsap.to(ghost, { scale: 1, duration: 0.14, ease: 'power2.out' });
    const d = 0.56;
    // x and y on different eases trace a curve rather than a straight line
    gsap.to(ghost, { x: p1.x, duration: d, ease: adding ? 'power1.inOut' : 'power2.out' });
    gsap.to(ghost, { y: p1.y, duration: d, ease: adding ? 'power2.in' : 'power1.out' });
    gsap.to(ghost, { scale: p1.s, duration: d - 0.14, delay: 0.14, ease: 'power2.inOut' });
    gsap.to(ghost, { opacity: adding ? 0.15 : 0, duration: d - 0.12, delay: 0.12, ease: adding ? 'power3.in' : 'power2.in', onComplete: () => { ghost.remove(); if (adding) gsap.fromTo(target, { scale: 1.04 }, { scale: 1, duration: 0.24, ease: 'power2.out', clearProps: 'transform' }); } });
  }

  /** Each branch's path shows whether its experience is in the trip. */
  private syncPaths() {
    const on = new Set(this.draft.activities);
    this.placeHost.querySelectorAll<SVGPathElement>('.paths [data-id]').forEach((p) => p.classList.toggle('is-on', on.has(p.dataset.id!)));
  }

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
        build: (e) => this.press(e, () => this.goBuild()),
        changePlace: () => this.toAsk(true),
        next: (e) => { e.preventDefault(); this.next(e); },
        back: (e) => this.press(e, () => this.back()),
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

  /** Immediate feedback on the pressed control, then the action on the next frame. */
  private press(e: Event | HTMLElement | null | undefined, run: () => void) {
    const b = (e instanceof HTMLElement ? e : ((e?.currentTarget ?? null) as HTMLElement | null));
    b?.classList.add('is-pressed');
    const token = ++this.seq;
    void nextFrame().then(() => { b?.classList.remove('is-pressed'); if (token === this.seq) run(); });
  }

  /** while set, the brief is drawn from this earlier answer set (one frame), so the input paints first */
  private folioLag: { draft: Draft; contact: Contact } | null = null;

  private paint() {
    const c = this.ctx();
    const f: Ctx = this.folioLag ? { ...c, draft: this.folioLag.draft, contact: this.folioLag.contact } : c;
    const m = this.view.mode;
    this.root.dataset.mode = m;
    this.root.dataset.layout = this.layout;
    this.root.dataset.step = m === 'build' ? this.view.step : '';
    render(m === 'place' ? placeView(c) : html``, this.placeHost);
    if (m === 'build') {
      const review = this.view.step === 'review';
      render(html`
        <div class="build ${review ? 'build--review' : ''}">
          ${!review && this.layout === 'narrow' ? folioBar(f) : ''}
          ${review ? reviewView(c) : questionView(c)}
          ${!review && this.layout === 'wide' ? html`<aside class="folio-col" aria-label="Your trip brief so far"><div class="folio-paper" aria-hidden="true"></div>${folioView(f, { mode: 'aside' })}</aside>` : ''}
        </div>`, this.buildHost);
    } else if (m === 'done' && this.result) {
      render(html`<div class="build build--done">${doneView(c)}${this.sent ? html`<aside class="folio-col folio-col--done"><div class="folio-paper" aria-hidden="true"></div>${folioView(c, { mode: 'done' })}</aside>` : ''}</div>`, this.buildHost);
    } else {
      render(html``, this.buildHost);
    }
    this.renderSheet(c);
    this.bindBuildCombo();
    this.askEl.querySelector<HTMLElement>('.ask-resume')?.toggleAttribute('hidden', !(m === 'ask' && this.place));
    const resume = this.askEl.querySelector<HTMLAnchorElement>('.ask-resume a');
    if (resume && this.place) { resume.textContent = `Continue your trip brief for ${this.place.name}`; resume.href = urlFor('build', this.place.slug, firstOpenStep(this.draft, this.contact)); }
    if (m === 'place') { this.layoutPlace(); this.syncPaths(); }
  }

  /**
   * A repaint caused by an answer: the folio rows that change are moved with Flip (height, order, new rows)
   * so the brief grows without a jump, and the row being answered gets a brief mark.
   */
  private liveToken = 0;
  private paintLive(prev?: { draft: Draft; contact: Contact }) {
    if (this.view.mode !== 'build' || this.reduced.matches || !prev) { this.folioLag = null; this.paintBrief(); return; }
    // the answer's own control repaints in this frame; the brief follows on the next one
    if (!this.folioLag) this.folioLag = prev;
    this.paint();
    const t = ++this.liveToken;
    // after the control's own paint (a rAF alone would still run before that paint)
    void nextFrame().then(() => { if (t !== this.liveToken || !this.folioLag) return; this.folioLag = null; this.paintBrief(); });
  }

  private paintBrief() {
    if (this.view.mode !== 'build' || this.reduced.matches) { this.paint(); return; }
    const sel = '.folio-col .frow, .folio-col .folio-later, .folio-col .folio-foot, .folio-col .folio-paper';
    const shape = () => [...this.buildHost.querySelectorAll<HTMLElement>('.folio-col .frow, .folio-col .folio-later')].map((r) => `${r.dataset.row ?? 'later'}:${r.dataset.state ?? ''}:${r.querySelectorAll('.insert').length}`).join('|');
    const before = shape();
    const state = before ? Flip.getState(this.buildHost.querySelectorAll(sel)) : null;
    const sigs = new Map([...this.buildHost.querySelectorAll<HTMLElement>('.folio .frow')].map((r) => [r.dataset.row!, r.dataset.sig ?? '']));
    const barSig = this.buildHost.querySelector<HTMLElement>('.folio-bar')?.dataset.sig;
    this.paint();
    // the brief's shape changed (a row arrived, grew or was completed): move it, never jump
    if (state && shape() !== before) {
      Flip.from(state, {
        targets: this.buildHost.querySelectorAll(sel), duration: T.row, ease: EASE_MOVE, nested: true, prune: true,
        onEnter: (els) => gsap.fromTo(els, { opacity: 0 }, { opacity: 1, duration: T.row, ease: 'power1.out' }),
      });
    }
    // a discrete answer (a choice, a date, a count) is inked into its row; typing is not animated
    const typing = (document.activeElement as HTMLInputElement | null)?.matches?.('input[type=text], input[type=email], input[type=tel]');
    if (!typing) this.buildHost.querySelectorAll<HTMLElement>('.folio .frow').forEach((r) => {
      const was = sigs.get(r.dataset.row!);
      if (was === undefined || was === (r.dataset.sig ?? '') || !r.dataset.sig) return;
      const body = r.querySelector<HTMLElement>('.frow-body');
      if (body) gsap.fromTo(body, { clipPath: 'inset(-10% 100% -10% 0%)' }, { clipPath: 'inset(-10% 0% -10% 0%)', duration: T.row, ease: EASE_IN, clearProps: 'clipPath' });
      const route = r.querySelector<SVGPathElement>('.route-mark path');
      if (route) { const L = route.getTotalLength(); gsap.fromTo(route, { strokeDasharray: `${L}`, strokeDashoffset: L }, { strokeDashoffset: 0, duration: 0.5, ease: EASE_IN, clearProps: 'strokeDasharray,strokeDashoffset' }); }
    });
    const bar = this.buildHost.querySelector<HTMLElement>('.folio-bar');
    if (bar && barSig !== undefined && bar.dataset.sig !== barSig && !typing) gsap.fromTo(bar.querySelector('.folio-bar-meta'), { opacity: 0.2 }, { opacity: 1, duration: T.row, ease: 'power1.out' });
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
        this.draft.done.place = true; saveDraft(this.draft);
        this.paintLive();
        if (changed) { this.layoutBuild(); this.ink.show(p, STRENGTH.build); }
        this.say(`${p.name} chosen.`);
      },
    });
  }

  private say(msg: string) { this.announcer.textContent = ''; requestAnimationFrame(() => { this.announcer.textContent = msg; }); }

  /* ------------------------------------------------------------- layout */

  private layoutSig = '';

  /** Height of the part of the stage the visitor sees at once. */
  private viewH() { return this.view.presentation === 'dialog' ? this.root.clientHeight : Math.min(innerHeight, this.root.offsetHeight || innerHeight); }

  /**
   * Fits the name and places the experiences around it (wide: a balanced fan below the name; narrow: a
   * vertical path from it). Measured, not fixed, so a long name, a short laptop or a phone each get a
   * deliberate composition. Also tells the ink where type and controls sit, so the photograph thins there.
   * Runs only when the geometry can have changed (size, fonts, the set of experiences), never per answer.
   */
  private layoutPlace(force = false) {
    if (this.view.mode !== 'place') return;
    const place = this.placeHost.querySelector<HTMLElement>('.place');
    const head = this.placeHost.querySelector<HTMLElement>('.place-head');
    const inner = this.placeHost.querySelector<HTMLElement>('.place-title-inner');
    if (!place || !head || !inner) return;
    const W = this.root.clientWidth, H = this.viewH();
    const ids = [...this.placeHost.querySelectorAll<HTMLElement>('.branch')].map((b) => b.dataset.id).join();
    const sig = `${W}x${H}|${this.layout}|${inner.textContent}|${ids}|${this.draft.activities.length > 0}|${!!this.placeHost.querySelector('.place-status')}`;
    if (!force && sig === this.layoutSig) return;
    this.layoutSig = sig;

    // the name: as large as the type scale allows, within the width the composition leaves it
    inner.style.fontSize = '';
    const maxW = (this.layout === 'wide' ? 0.6 : 0.88) * W;
    const tw = inner.scrollWidth;
    if (tw > maxW) inner.style.fontSize = `${(parseFloat(getComputedStyle(inner).fontSize) * maxW) / tw}px`;
    this.root.style.setProperty('--title-h', `${inner.offsetHeight}px`);

    const safe: Rect[] = [];
    const top = this.view.presentation === 'dialog' ? 64 : 84;
    safe.push([0, 0, W, top - 8]);
    if (this.layout === 'narrow') this.layoutNarrow(place, head, safe);
    else this.layoutWide(W, H, top, place, head, inner, safe);
    this.ink.setSafe(safe);
    const ib = box(inner, this.root);
    this.ink.origin = [(ib.x + ib.w / 2) / W, Math.min(0.62, (ib.y + ib.h / 2) / H)];
  }

  private layoutWide(W: number, H: number, top: number, place: HTMLElement, head: HTMLElement, inner: HTMLElement, safe: Rect[]) {
    const list = this.placeHost.querySelector<HTMLElement>('.branches');
    const items = [...this.placeHost.querySelectorAll<HTMLElement>('.branch')];
    const actions = this.placeHost.querySelector<HTMLElement>('.place-actions');
    const credit = this.placeHost.querySelector<HTMLElement>('.place-credit');
    const status = this.placeHost.querySelector<HTMLElement>('.place-status');
    const blockH = head.offsetHeight;
    const aH = actions?.offsetHeight ?? 56;
    const bottom = H - 26;
    const mx = Math.max(40, W * 0.07);
    const n = items.length;

    // card size: as large as reads well, then smaller until the whole composition fits the screen
    let bw = Math.round(Math.min(280, Math.max(180, W * 0.165)));
    let gapPath = Math.round(Math.min(84, Math.max(44, H * 0.07)));
    const gapA = Math.round(Math.min(56, Math.max(26, H * 0.04)));
    let ch = 0, rowMode = false;
    list?.classList.remove('is-row');
    for (;;) {
      if (list) list.style.setProperty('--bw', `${bw}px`);
      ch = n ? Math.max(...items.map((b) => b.offsetHeight)) : status ? status.offsetHeight + 20 : 0;
      const need = blockH + gapPath + ch + gapA + aH;
      if (need <= bottom - top - 16 || !n) break;
      if (gapPath > 52) { gapPath -= 8; continue; }
      if (bw > 170 && !rowMode) { bw -= 10; continue; }
      if (!rowMode && list) { rowMode = true; list.classList.add('is-row'); bw = Math.round(Math.min(330, (W - 2 * mx - 48) / 3)); list.style.setProperty('--bw', `${bw}px`); continue; }
      break;
    }
    const need = blockH + gapPath + ch + gapA + aH;
    const free = Math.max(0, bottom - top - need);
    // a little more air above the name than below the actions: the eye settles on the name first
    const nameTop = Math.round(top + free * 0.62);
    head.style.top = `${nameTop}px`;
    const blockBottom = nameTop + blockH;
    const ib = box(inner, this.root);
    const nameBox = { x: ib.x, y: nameTop + inner.offsetTop, w: ib.w, h: ib.h };
    const cardsTop = blockBottom + gapPath;

    // the fan: every branch leaves one source point under the name, mirrored about its axis. The outer
    // endpoints sit higher and wider, the middle one lower; each endpoint leads straight down into its photo.
    const cw = n ? Math.max(...items.map((b) => b.offsetWidth)) : bw;
    const spread = Math.min((W - 2 * mx - cw) / 2, Math.max(cw + 64, W * 0.3));
    const xs = n === 1 ? [W / 2] : n === 2 ? [W / 2 - spread * 0.62, W / 2 + spread * 0.62] : [W / 2 - spread, W / 2, W / 2 + spread];
    const src = { x: W / 2, y: blockBottom + 12 };
    const lead = 16;
    const outerDrop = Math.round(Math.max(34, gapPath * 0.6));
    const pos: [number, number][] = xs.map((cx, i) => {
      const x = Math.round(cx - cw / 2);
      const outer = n === 3 ? i !== 1 : n === 2;
      // outer cards never rise above the source point, so no card can meet the name or its subtitle
      return [x, Math.round(outer && !rowMode ? src.y + outerDrop + lead : cardsTop)];
    });
    items.forEach((b, i) => { const [x, y] = pos[i]; b.style.left = `${x}px`; b.style.top = `${y}px`; });
    const cardsBottom = n ? Math.max(...pos.map(([, y]) => y + ch)) : cardsTop + ch;
    if (status) { status.style.top = `${cardsTop}px`; }
    if (actions) actions.style.top = `${Math.round(Math.min(bottom - aH, cardsBottom + gapA))}px`;

    const svg = this.placeHost.querySelector<SVGSVGElement>('.paths');
    if (svg) {
      svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
      const d = items.map((b, i) => {
        const img = b.querySelector<HTMLElement>('.branch-img')!;
        const [x, y] = pos[i];
        const ix = x + img.offsetLeft + (rowMode ? Math.min(img.offsetWidth / 2, 40) : img.offsetWidth / 2);
        const e = { x: ix, y: y + img.offsetTop - lead };
        // out from the source along the name's underside, then down to the endpoint: a branch, not a connector
        const straight = Math.abs(e.x - src.x) < 2;
        const path = straight
          ? `M${src.x} ${src.y} L${e.x.toFixed(1)} ${e.y.toFixed(1)}`
          : `M${src.x} ${src.y} C${(src.x + (e.x - src.x) * 0.3).toFixed(1)} ${(src.y + (e.y - src.y) * 0.35).toFixed(1)} ${(e.x - (e.x - src.x) * 0.08).toFixed(1)} ${(src.y + (e.y - src.y) * 0.12).toFixed(1)} ${e.x.toFixed(1)} ${e.y.toFixed(1)}`;
        return { e, path, lead: `M${e.x.toFixed(1)} ${e.y.toFixed(1)} L${e.x.toFixed(1)} ${(e.y + lead - 4).toFixed(1)}`, id: b.dataset.id ?? '' };
      });
      svg.innerHTML = d.map((p) => `<path class="path-halo" d="${p.path}"/><path class="path" data-id="${p.id}" d="${p.path}"/><path class="path path-lead" data-id="${p.id}" d="${p.lead}"/><circle class="path-end" data-id="${p.id}" cx="${p.e.x.toFixed(1)}" cy="${p.e.y.toFixed(1)}" r="2.6"/>`).join('')
        + (d.length ? `<circle class="path-dot" cx="${src.x}" cy="${src.y}" r="3.2"/>` : '');
      this.preparePaths();
      this.syncPaths();
    }

    // where type and controls sit: the photograph thins there
    safe.push([nameBox.x - 30, nameTop - 18, nameBox.w + 60, blockH + 36]);
    items.forEach((b, i) => { const [x, y] = pos[i]; safe.push([x - 14, y - 10, cw + 28, ch + 20]); });
    if (actions) { const a = box(actions, this.root); const inn = actions.firstElementChild as HTMLElement | null; const aw = inn ? inn.offsetWidth : a.w; safe.push([(W - aw) / 2 - 24, a.y - 12, aw + 48, aH + 24]); }
    if (credit) { const c = box(credit, this.root); safe.push([c.x - 10, c.y - 8, c.w + 20, c.h + 16]); }
    void place;
  }

  private layoutNarrow(place: HTMLElement, head: HTMLElement, safe: Rect[]) {
    head.style.top = '';
    this.placeHost.querySelectorAll<HTMLElement>('.branch').forEach((b) => { b.style.left = ''; b.style.top = ''; });
    const svg = this.placeHost.querySelector<SVGSVGElement>('.paths');
    svg?.replaceChildren();
    const W = this.root.clientWidth;
    const hb = box(head, this.root);
    safe.push([0, hb.y - 10, W, hb.h + 20]);
    const list = this.placeHost.querySelector<HTMLElement>('.branches, .place-status');
    if (list) { const b = box(list, this.root); safe.push([b.x - 12, b.y - 12, b.w + 24, b.h + 24]); }
    const actions = this.placeHost.querySelector<HTMLElement>('.place-actions');
    if (actions) { const b = box(actions, this.root); safe.push([0, b.y - 12, W, b.h + 24]); }
    // only a composition taller than the screen needs its actions pinned (with a paper backing) at the bottom
    place.classList.toggle('is-tall', place.scrollHeight > this.viewH() + 4);
  }

  /** Paths start undrawn until the reveal draws them (or drawn at once if the scene has already revealed). */
  private preparePaths() {
    const drawn = this.placeHost.querySelector('.place.is-revealed') && !this.pathsDrawing;
    this.placeHost.querySelectorAll<SVGPathElement>('.paths path').forEach((p) => { const L = p.getTotalLength(); p.style.strokeDasharray = `${L}`; p.style.strokeDashoffset = drawn ? '0' : `${L}`; });
    this.placeHost.querySelectorAll<SVGElement>('.paths circle').forEach((c) => (c.style.opacity = drawn ? '1' : '0'));
  }
  private pathsDrawing = false;

  /** Builder: the question area is kept clear of the photograph; the brief carries the image instead. */
  private layoutBuild() {
    if (this.view.mode !== 'build' && this.view.mode !== 'done') return;
    const W = this.root.clientWidth;
    const top = this.view.presentation === 'dialog' ? 64 : 84;
    const safe: Rect[] = [[0, 0, W, top]];
    const q = this.buildHost.querySelector<HTMLElement>('.qpanel, .review-intro, .done');
    if (q) { const b = box(q, this.root); safe.push([b.x - 40, b.y - 30, b.w + 80, Math.max(b.h + 60, 400)]); }
    this.ink.setSafe(safe);
    this.ink.origin = this.layout === 'wide' ? [0.9, 0.42] : [0.5, 0.04];
  }

  /* ------------------------------------------------------------- scenes */

  /** Completes (never abandons) the running scene, so nothing is left mid-way when the next one starts. */
  private finishScene() {
    this.folioLag = null;
    const s = this.scene;
    this.scene = null;
    if (s) { s.progress(1); s.kill(); }
    Flip.killFlipsOf?.(this.root.querySelectorAll('[data-flip-id]'), true);
    this.root.querySelectorAll('.stage-ghost').forEach((n) => n.remove());
  }

  /** Before a scene changes, bring the top of the stage into view (instantly: the scene itself is the motion). */
  private toTop() {
    if (this.view.presentation === 'dialog') { this.root.scrollTop = 0; return; }
    const top = this.root.getBoundingClientRect().top + scrollY;
    if (Math.abs(scrollY - top) > 2 && this.root.getBoundingClientRect().top < 0) window.scrollTo({ top, behavior: 'instant' as ScrollBehavior });
  }

  private tl(): gsap.core.Timeline { this.finishScene(); this.toTop(); this.scene = gsap.timeline({ defaults: { ease: EASE_MOVE }, onComplete: () => { this.scene = null; } }); return this.scene; }

  private focus(sel: string, host: ParentNode = this.root) { const el = host.querySelector<HTMLElement>(sel); el?.focus({ preventScroll: true }); }

  /**
   * From the question (or an entry link) to the destination composition. The choice is acknowledged in
   * the same frame (the typed name is lifted out of the field, the list closes); the scene starts next frame.
   */
  choosePlace(slug: string, opts: { push: boolean; activity?: string | null; fromField?: boolean }) {
    const p = this.places.get(slug);
    if (!p) return;
    const prevMode = this.view.mode;
    const prevPlace = this.place;
    const echo = opts.fromField && prevMode === 'ask' && !this.reduced.matches ? this.makeEcho(p.name) : null;
    if (opts.fromField) this.askEl.querySelector('.ask-field')?.classList.add('is-chosen');
    if (echo) this.askEl.classList.add('is-leaving');
    this.prefetch(slug);
    const token = ++this.seq;
    void nextFrame().then(() => {
      if (token !== this.seq) { echo?.remove(); return; }
      this.setDestination(slug);
      if (opts.activity) this.addActivityWhenKnown(slug, opts.activity);
      this.view = { ...this.view, mode: 'place', returnToReview: false };
      if (opts.push) this.push();
      this.toPlaceScene(prevMode, prevPlace, echo);
    });
  }

  private addActivityWhenKnown(slug: string, id: string) {
    void this.loadExperiences(slug).then((list) => {
      if (Array.isArray(list) && list.some((x) => x.id === id) && !this.draft.activities.includes(id) && this.draft.destination === slug) {
        this.setDraft({ activities: [...this.draft.activities, id] });
      }
    });
  }

  private toPlaceScene(prevMode: Mode, prevPlace: Place | null, echo: HTMLElement | null = null) {
    performance.mark('place:start');
    this.finishScene(); this.toTop();
    const p = this.place!;
    const reduced = this.reduced.matches;
    const fromBuild = prevMode === 'build' || prevMode === 'done';
    const flipState = fromBuild ? Flip.getState(this.buildHost.querySelectorAll('[data-flip-id]')) : echo ? Flip.getState(echo) : null;
    const askEls = this.askEl.querySelectorAll<HTMLElement>(ASK_PARTS);
    const oldPlace = prevMode === 'place' && prevPlace && prevPlace.slug !== p.slug ? this.freeze(this.placeHost) : null;
    const oldBuild = fromBuild ? this.freeze(this.buildHost) : null;
    this.layoutSig = ''; // the single layout pass of this scene runs inside paint()
    this.paint();
    performance.mark('place:painted');
    performance.mark('place:laid-out');
    const tl = this.tl();
    const head = this.placeHost.querySelector<HTMLElement>('.place-head')!;
    const title = this.placeHost.querySelector<HTMLElement>('.place-title')!;
    const inner = title.querySelector<HTMLElement>('.place-title-inner')!;
    const sub = this.placeHost.querySelector<HTMLElement>('.place-sub');
    const actions = this.placeHost.querySelector<HTMLElement>('.place-actions');
    const credit = this.placeHost.querySelector<HTMLElement>('.place-credit');
    const status = this.placeHost.querySelector<HTMLElement>('.place-status');
    const sameScene = fromBuild && prevPlace?.slug === p.slug;
    // the wash begins under the arriving name: at the centre of the screen, where the name lands first
    if (!sameScene && !reduced) this.ink.origin = [0.5, Math.min(0.62, this.viewH() / 2 / Math.max(1, this.root.offsetHeight || this.viewH()))];
    if (!sameScene || this.ink.current !== p.slug) this.ink.show(p, STRENGTH.place, echo && !reduced ? PLACE_TIMES.ink : 0);
    else this.ink.strength(STRENGTH.place, reduced ? 0.01 : T.build);
    this.ink.setReach(0.54, reduced ? 0.01 : T.build);
    performance.mark('place:ink');

    if (reduced) {
      gsap.set(askEls, { autoAlpha: prevMode === 'ask' ? 1 : 0 });
      tl.to(askEls, { autoAlpha: 0, duration: T.fade, ease: 'none' }, 0);
      if (oldPlace) tl.to(oldPlace, { autoAlpha: 0, duration: T.fade, ease: 'none' }, 0);
      if (oldBuild) tl.to(oldBuild, { autoAlpha: 0, duration: T.fade, ease: 'none' }, 0);
      tl.fromTo([head, actions, credit, status].filter(Boolean), { opacity: 0 }, { opacity: 1, duration: T.fade, ease: 'none' }, 0.05);
      tl.add(() => { oldPlace?.remove(); oldBuild?.remove(); echo?.remove(); });
      this.revealBranches(tl, 0.05);
      this.focus('.place-title');
      this.say(`${p.name}. ${this.describePlace()}`);
      return;
    }

    // the name first arrives at the exact centre of the screen, then the composition opens around it
    const ib = box(inner, this.root);
    const landing = sameScene ? 0 : Math.round(this.viewH() / 2 - (ib.y + ib.h / 2));
    if (landing) gsap.set(head, { y: landing });
    if (echo && flipState) {
      // the question already stepped back (CSS, in the input's frame); make it final without a second fade
      tl.set(askEls, { autoAlpha: 0 }, 0.26).add(() => this.askEl.classList.remove('is-leaving'), 0.26);
      tl.add(Flip.from(flipState, { targets: inner, scale: true, duration: T.flight, ease: EASE_MOVE, zIndex: 20 }), PLACE_TIMES.flight);
      tl.add(() => echo.remove(), 0); // the title takes over in the same frame: never two copies on screen
    } else if (fromBuild && flipState) {
      tl.add(Flip.from(flipState, { targets: this.placeHost.querySelectorAll('[data-flip-id]'), scale: true, duration: T.build, ease: EASE_MOVE, zIndex: 20, simple: true }), 0);
      tl.to(oldBuild!, { autoAlpha: 0, duration: 0.28, ease: 'power1.out' }, 0);
      tl.add(() => oldBuild?.remove());
    } else {
      if (prevMode === 'ask') tl.to(askEls, { autoAlpha: 0, y: -10, duration: 0.24, ease: EASE_OUT }, 0);
      // a different place, or a direct entry: the old name lifts away while the new one settles
      if (oldPlace) tl.to(oldPlace, { autoAlpha: 0, y: -8, duration: 0.3, ease: EASE_OUT }, 0).add(() => oldPlace.remove());
      // opacity, not autoAlpha: the title takes focus in this same frame, and a hidden element cannot
      tl.fromTo(title, { opacity: 0, y: 14 }, { opacity: 1, y: 0, duration: 0.55, ease: EASE_IN }, oldPlace ? 0.16 : 0.04);
    }
    if (!sameScene) {
      // pull back: the name eases from slightly large to rest as it settles
      tl.fromTo(title, { scale: 1.035 }, { scale: 1, duration: 0.9, ease: 'power2.out' }, 0.3);
      if (landing) tl.to(head, { y: 0, duration: this.layout === 'narrow' ? 0.5 : 0.55, ease: EASE_MOVE }, PLACE_TIMES.open);
    }
    const narrow = this.layout === 'narrow';
    const at = (t: number) => (sameScene ? Math.max(0.12, t - 0.5) : t + (narrow ? 0.18 : 0));
    if (sub) tl.fromTo(sub, { autoAlpha: 0, y: 6 }, { autoAlpha: 1, y: 0, duration: 0.4, ease: EASE_IN }, at(PLACE_TIMES.open + 0.1));
    if (status) tl.fromTo(status, { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.3 }, at(PLACE_TIMES.paths));
    this.revealBranches(tl, at(PLACE_TIMES.paths));
    if (actions) tl.fromTo(actions, { autoAlpha: 0, y: 8 }, { autoAlpha: 1, y: 0, duration: 0.4, ease: EASE_IN }, at(PLACE_TIMES.actions));
    if (credit) tl.fromTo(credit, { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.5 }, at(PLACE_TIMES.actions + 0.2));
    this.focus('.place-title');
    this.say(`${p.name}. ${this.describePlace()}`);
    performance.mark('place:end');
  }

  private describePlace() {
    const x = this.exps.get(this.draft.destination ?? '');
    if (!Array.isArray(x)) return 'Loading experiences.';
    return `${Math.min(3, x.length)} of ${x.length} experiences shown. Add any to your trip, or build your trip.`;
  }

  /**
   * Paths draw out from the name, then each experience settles at the end of its path. Added to the scene
   * timeline when the experiences are known; if they arrive later, the same short sequence plays then.
   */
  private revealBranches(tl?: gsap.core.Timeline, at = 0) {
    if (this.view.mode !== 'place') return;
    const place = this.placeHost.querySelector<HTMLElement>('.place');
    const branches = this.placeHost.querySelectorAll<HTMLElement>('.branch');
    if (!place || !branches.length || place.classList.contains('is-revealed')) return;
    this.layoutPlace(); // a no-op unless the experiences arrived after the scene's layout
    // cards stay hidden by CSS until this point, however late the experiences arrive
    place.classList.add('is-revealed');
    const paths = this.placeHost.querySelectorAll<SVGPathElement>('.paths path:not(.path-lead)');
    const leads = this.placeHost.querySelectorAll<SVGPathElement>('.paths .path-lead');
    const source = this.placeHost.querySelectorAll<SVGElement>('.paths .path-dot');
    const dots = this.placeHost.querySelectorAll<SVGElement>('.paths .path-end');
    const spine = this.placeHost.querySelector<HTMLElement>('.branches');
    const own = !tl || !this.scene;
    const t = own ? gsap.timeline({ defaults: { ease: EASE_MOVE } }) : tl!;
    const t0 = own ? 0 : Math.max(at, tl!.time());
    if (this.reduced.matches) {
      gsap.set([...paths, ...leads], { strokeDashoffset: 0 }); gsap.set([...source, ...dots], { opacity: 1 }); if (spine) gsap.set(spine, { '--spine': 1 });
      t.fromTo(branches, { autoAlpha: 0 }, { autoAlpha: 1, duration: T.fade, ease: 'none' }, t0);
      return;
    }
    gsap.set(branches, { autoAlpha: 0 });
    if (this.layout === 'narrow' && spine) t.fromTo(spine, { '--spine': 0 }, { '--spine': 1, duration: 0.55, ease: EASE_IN }, t0);
    // the source appears under the name, the branches grow outward from it, then each lead drops into its photo
    t.to(source, { opacity: 1, duration: 0.16 }, t0);
    t.to(paths, { strokeDashoffset: 0, duration: 0.46, ease: 'power2.out', stagger: { each: 0.03 } }, t0 + 0.04);
    t.to(dots, { opacity: 1, duration: 0.14, stagger: 0.03 }, t0 + 0.42);
    t.to(leads, { strokeDashoffset: 0, duration: 0.16, ease: 'power1.out', stagger: 0.03 }, t0 + 0.44);
    t.fromTo(branches, { autoAlpha: 0, y: 10 }, { autoAlpha: 1, y: 0, duration: 0.42, ease: EASE_IN, stagger: PLACE_TIMES.cardStagger, clearProps: 'transform' }, t0 + (PLACE_TIMES.cards - PLACE_TIMES.paths));
  }

  /** A measured copy of the typed text, laid exactly over the input, for the title to fly from. */
  private makeEcho(name: string) {
    document.querySelectorAll('.ask-echo').forEach((n) => n.remove());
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
    this.ink.clear(this.reduced.matches ? 0.2 : 0.5);
    this.paint();
    const askEls = this.askEl.querySelectorAll<HTMLElement>('.ask-q, .ask-field, .ask-support, .ask-browse, .ask-resume:not([hidden])');
    this.askInput.value = '';
    this.askInput.classList.remove('is-handing-off');
    this.askEl.querySelector('.ask-field')?.classList.remove('is-chosen');
    document.querySelectorAll('.ask-echo').forEach((n) => n.remove());
    this.askEl.classList.remove('is-leaving');
    const tl = this.tl();
    const r = this.reduced.matches;
    if (ghost) tl.to(ghost, { autoAlpha: 0, y: r ? 0 : -8, duration: r ? T.fade : 0.26, ease: EASE_OUT }, 0).add(() => ghost.remove());
    tl.fromTo(askEls, { autoAlpha: 0, y: r ? 0 : 10 }, { autoAlpha: 1, y: 0, duration: r ? T.fade : 0.36, ease: EASE_IN, stagger: r ? 0 : 0.03 }, r ? 0.05 : 0.14);
    if (focusInput) this.askInput.focus({ preventScroll: true });
    this.say('Where do you want to go? Type a destination.');
  }

  /** The composition rearranges into the builder: the name and chosen experiences travel into the folio. */
  goBuild(step?: StepId) {
    // the place and its experiences were answered in the scene (choosing none is an answer too): the brief
    // carries them, and the journey continues at the first new question; Edit experiences stays one click away
    const target = step ?? (this.draft.destination ? firstOpenStepAfterExperiences(this.draft, this.contact) : 'place');
    if (this.draft.destination) { this.draft.done.place = true; this.draft.done.experiences = true; }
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
    const ghost = fromPlace ? this.freeze(this.placeHost) : null;
    const askEls = this.askEl.querySelectorAll<HTMLElement>(ASK_PARTS);
    // the file each chosen experience already shows, so its folio insert is a cache hit and never flies in empty
    const loaded = new Map([...this.placeHost.querySelectorAll<HTMLElement>('.branch')].map((b) => [b.dataset.id!, b.querySelector('img')?.complete && b.querySelector('img')!.naturalWidth ? b.querySelector('img')!.currentSrc : '']));
    render(html``, this.placeHost);
    this.paint();
    this.buildHost.querySelectorAll<HTMLElement>('.insert-img, .bar-thumb').forEach((s) => { const src = loaded.get(s.dataset.flipId!.slice(4)); const im = s.querySelector('img'); if (src && im) im.src = src; });
    this.layoutBuild();
    // the stage photograph retreats: it thins away from the question and lives on in the brief's image band
    if (this.place && this.ink.current !== this.place.slug) this.ink.show(this.place, STRENGTH.build);
    else this.ink.strength(this.layout === 'wide' ? STRENGTH.build : STRENGTH.build * 0.5, reduced ? 0.01 : T.build);
    this.ink.setReach(this.layout === 'wide' ? 0.26 : 0.2, reduced ? 0.01 : T.build);
    const tl = this.tl();
    const q = this.buildHost.querySelector<HTMLElement>('.qpanel');
    const paper = this.buildHost.querySelector<HTMLElement>('.folio-paper');
    // rows that hold travelling elements stay visible; only their words are faded in
    const rows = this.buildHost.querySelectorAll<HTMLElement>('.folio .frow:not([data-row="experiences"]), .folio .frow[data-row="experiences"] :is(.frow-label, .insert-title, .frow-edit), .folio-sub, .folio-kicker, .folio-band, .folio-later, .folio-foot');
    const bar = this.buildHost.querySelector<HTMLElement>('.folio-bar');
    if (prev === 'ask') tl.to(askEls, { autoAlpha: 0, duration: reduced ? T.fade : 0.24, ease: EASE_OUT }, 0);
    if (reduced) {
      if (ghost) tl.to(ghost, { autoAlpha: 0, duration: T.fade, ease: 'none' }, 0).add(() => ghost.remove());
      tl.fromTo(this.buildHost.firstElementChild, { autoAlpha: 0 }, { autoAlpha: 1, duration: T.fade, ease: 'none' }, 0.05);
    } else {
      if (ghost) {
        // everything that does not travel leaves together, on the same clock as the arrivals
        ghost.querySelectorAll<HTMLElement>('.place-title').forEach((n) => (n.style.visibility = 'hidden'));
        const landing = new Set([...this.buildHost.querySelectorAll<HTMLElement>('[data-flip-id^="exp-"]')].map((n) => n.dataset.flipId));
        ghost.querySelectorAll<HTMLElement>('.branch').forEach((b) => { if (landing.has('exp-' + b.dataset.id)) b.querySelector<HTMLElement>('.branch-img')!.style.visibility = 'hidden'; });
        tl.to(ghost, { autoAlpha: 0, duration: 0.26, ease: 'power1.out' }, 0).add(() => ghost.remove());
      }
      if (paper) tl.fromTo(paper, { clipPath: 'inset(0% 0% 100% 0%)' }, { clipPath: 'inset(0% 0% 0% 0%)', duration: 0.5, ease: EASE_MOVE, clearProps: 'clipPath' }, 0.04);
      if (state) tl.add(Flip.from(state, { targets: this.buildHost.querySelectorAll('[data-flip-id]'), scale: true, duration: T.build, ease: EASE_MOVE, zIndex: 20 }), 0);
      tl.fromTo(rows, { autoAlpha: 0, y: 6 }, { autoAlpha: 1, y: 0, duration: 0.3, ease: EASE_IN, stagger: 0.03 }, 0.2);
      if (q) tl.fromTo(q, { autoAlpha: 0, x: this.layout === 'wide' ? -14 : 0, y: this.layout === 'wide' ? 0 : 10 }, { autoAlpha: 1, x: 0, y: 0, duration: 0.42, ease: EASE_IN }, 0.22);
      // the bar's paper fades in while the name and thumbnails travel into it
      if (bar) { tl.fromTo(bar, { '--bar-bg': 0 }, { '--bar-bg': 1, duration: 0.4, ease: 'power1.out' }, 0.18); tl.fromTo(bar.querySelectorAll('.folio-bar-meta, .folio-bar-open'), { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.3 }, 0.3); }
    }
    tl.add(() => this.focus('#q-title, #folio-title-review'), reduced ? 0.06 : 0.3);
    this.say(`Question: ${this.buildHost.querySelector('#q-title')?.textContent ?? ''}`);
  }

  /** Between questions: the question changes in place (quick), and the folio grows to hold the answer. */
  private toStep(step: StepId, opts: { push?: boolean; inkRow?: StepId | null } = {}) {
    this.finishScene(); this.toTop();
    const prevStep = this.view.step;
    const wasReview = prevStep === 'review';
    const toReview = step === 'review';
    const reduced = this.reduced.matches;
    // the folio becomes the main surface at review: carry it there
    const folioState = (wasReview !== toReview) && this.layout === 'wide' ? Flip.getState(this.buildHost.querySelectorAll('.folio-title, .insert-img')) : null;
    const rowState = !folioState && this.layout === 'wide' ? Flip.getState(this.buildHost.querySelectorAll('.folio-col .frow, .folio-col .folio-later, .folio-col .folio-foot, .folio-col .folio-paper')) : null;
    const qEl = this.buildHost.querySelector<HTMLElement>('.qpanel, .review');
    const ghost = qEl && !folioState ? this.freeze(qEl) : folioState ? this.freeze(this.buildHost.querySelector<HTMLElement>('.build') ?? this.buildHost) : null;
    if (ghost && folioState) ghost.querySelectorAll<HTMLElement>('.folio-col, .folio-bar, .folio').forEach((n) => (n.style.visibility = 'hidden'));
    if (ghost && !folioState && qEl) {
      // the outgoing question sits exactly where it was while the next one arrives
      const b = box(qEl, this.root);
      Object.assign(ghost.style, { position: 'absolute', left: `${b.x}px`, top: `${b.y}px`, width: `${b.w}px`, margin: '0', zIndex: '2' });
      this.root.append(ghost);
    }
    this.view = { ...this.view, mode: 'build', step };
    if (opts.push !== false) this.push();
    this.paint();
    this.layoutBuild();
    this.ink.strength(toReview ? STRENGTH.review : this.layout === 'wide' ? STRENGTH.build : STRENGTH.build * 0.6, reduced ? 0.01 : 0.5);
    const tl = this.tl();
    const q = this.buildHost.querySelector<HTMLElement>(toReview ? '.review' : '.q');
    if (reduced) {
      ghost?.remove();
      tl.fromTo(q, { autoAlpha: 0 }, { autoAlpha: 1, duration: T.fade, ease: 'none' });
    } else {
      // quick: the outgoing question steps up and away as the next one arrives, overlapping
      if (ghost) tl.to(ghost, { autoAlpha: 0, y: -6, duration: 0.16, ease: EASE_OUT }, 0).add(() => ghost.remove());
      if (folioState) {
        tl.add(Flip.from(folioState, { targets: this.buildHost.querySelectorAll('.folio-title, .insert-img'), scale: true, duration: 0.5, ease: EASE_MOVE, zIndex: 20 }), 0);
        tl.fromTo(this.buildHost.querySelectorAll(toReview ? '.review .frow:not([data-row="experiences"]), .review .frow[data-row="experiences"] :is(.frow-label, .insert-title, .frow-edit), .review .folio-head > :not(.folio-title), .review-intro, .send' : '.qpanel, .folio-col .frow:not([data-row="experiences"]), .folio-col .frow[data-row="experiences"] :is(.frow-label, .insert-title, .frow-edit), .folio-col .folio-later'), { autoAlpha: 0, y: 8 }, { autoAlpha: 1, y: 0, duration: 0.3, ease: EASE_IN, stagger: 0.02 }, 0.12);
        const paper = this.buildHost.querySelector('.folio-paper');
        if (paper) tl.fromTo(paper, { clipPath: 'inset(0% 0% 100% 0%)' }, { clipPath: 'inset(0% 0% 0% 0%)', duration: 0.5, clearProps: 'clipPath' }, 0.02);
      } else {
        tl.fromTo(q, { autoAlpha: 0, y: 10 }, { autoAlpha: 1, y: 0, duration: T.step, ease: EASE_IN }, T.stepOverlap);
        if (rowState) tl.add(Flip.from(rowState, { targets: this.buildHost.querySelectorAll('.folio-col .frow, .folio-col .folio-later, .folio-col .folio-foot, .folio-col .folio-paper'), duration: T.row, ease: EASE_MOVE, nested: true, prune: true, onEnter: (els) => gsap.fromTo(els, { opacity: 0 }, { opacity: 1, duration: T.row }) }), 0);
      }
      const row = opts.inkRow ? this.buildHost.querySelector<HTMLElement>(`.folio-col .frow[data-row="${opts.inkRow}"] .frow-label`) : null;
      if (row) tl.fromTo(row, { color: 'var(--accent)' }, { color: 'var(--ink-3)', duration: 0.8, ease: 'power1.out', clearProps: 'color' }, 0.1);
    }
    tl.add(() => this.focus(toReview ? '#folio-title-review' : '#q-title'), reduced ? 0 : 0.1);
    const t = this.buildHost.querySelector(toReview ? '#folio-title-review' : '#q-title')?.textContent ?? '';
    this.say(toReview ? 'Review your trip brief before sending.' : `Question: ${t}`);
  }

  /* ------------------------------------------------------------ builder */

  private next(e?: Event) {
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
    const submitBtn = (e?.target as HTMLFormElement | undefined)?.querySelector?.<HTMLElement>('button[type=submit]') ?? null;
    this.press(submitBtn, () => {
      if (go === 'review' && !allComplete(this.draft, this.contact)) { this.view.returnToReview = false; this.toStep(firstOpenStep(this.draft, this.contact), { inkRow: step }); return; }
      if (go === 'review') this.view.returnToReview = false;
      this.toStep(go, { inkRow: step });
    });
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
    // the place and its experiences were answered in the scene, so Back from the first new question returns there
    if (step === 'experiences' || (step === 'origin' && this.draft.done.experiences) || (step === 'place' && this.place)) {
      // back from the first questions returns to the destination composition
      const prev = this.view.mode;
      const prevPlace = this.place;
      this.view = { ...this.view, mode: 'place' };
      this.push();
      this.toPlaceScene(prev, prevPlace);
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
    this.layoutBuild();
    this.ink.strength(STRENGTH.done, 0.6);
    const tl = this.tl();
    const reduced = this.reduced.matches;
    if (ghost) tl.to(ghost, { autoAlpha: 0, duration: reduced ? T.fade : 0.3 }, 0).add(() => ghost.remove());
    if (state && !reduced) tl.add(Flip.from(state, { targets: this.buildHost.querySelectorAll('.folio-title, .insert-img'), scale: true, duration: 0.6, ease: EASE_MOVE, zIndex: 20 }), 0);
    tl.fromTo(this.buildHost.querySelectorAll('.done-copy > *'), { autoAlpha: 0, y: reduced ? 0 : 8 }, { autoAlpha: 1, y: 0, duration: reduced ? T.fade : 0.4, stagger: reduced ? 0 : 0.04, ease: EASE_IN }, 0.15);
    if (!reduced) tl.fromTo(this.buildHost.querySelector('.folio-mark'), { autoAlpha: 0, scale: 1.25, rotate: -14 }, { autoAlpha: 1, scale: 1, rotate: -6, duration: 0.45, ease: 'back.out(2)' }, 0.45);
    tl.add(() => this.focus('#done-title'), 0.2);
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
    // the image the visitor pressed travels into the sheet, so the sheet is visibly "that experience";
    // its position is read now, the sheet is built on the next frame so the press paints at once
    const srcImg = s.kind === 'detail' ? from.querySelector<HTMLImageElement>('.branch-img img, .xrow-img') : null;
    if (srcImg) srcImg.dataset.flipId = 'sheet-src';
    const srcState = srcImg && !this.reduced.matches ? Flip.getState(srcImg) : null;
    if (srcImg) delete srcImg.dataset.flipId;
    from.classList.add('is-pressed');
    const token = ++this.seq;
    void nextFrame().then(() => { from.classList.remove('is-pressed'); if (token === this.seq) this.showSheet(s, from, srcImg, srcState); });
  }

  private showSheet(s: Sheet, from: HTMLElement, srcImg: HTMLImageElement | null, srcState: Flip.FlipState | null) {
    this.sheet = s;
    this.sheetReturn = from;
    const placeholder = srcImg?.complete && srcImg.naturalWidth ? srcImg.currentSrc : '';
    // modal: everything except the sheet is inert, the page as well as the rest of the stage
    this.root.querySelectorAll<HTMLElement>('.stage-ask, .stage-place, .stage-build, .stage-top').forEach((n) => (n.inert = true));
    document.querySelectorAll<HTMLElement>('[data-page-part], .skip-link').forEach((n) => (n.inert = true));
    this.root.classList.add('has-sheet');
    this.paint();
    const panel = this.sheetHost.querySelector<HTMLElement>('.sheet-panel');
    const scrim = this.sheetHost.querySelector<HTMLElement>('.sheet-scrim');
    const fig = this.sheetHost.querySelector<HTMLElement>('.detail-fig');
    if (fig && placeholder) fig.style.backgroundImage = `url("${placeholder}")`;
    if (panel) {
      const narrow = this.layout === 'narrow';
      const r = this.reduced.matches;
      // opacity, never visibility: the panel must be focusable from its first frame
      gsap.fromTo(scrim, { opacity: 0 }, { opacity: 1, duration: r ? T.fade : 0.24, ease: 'power1.out' });
      if (srcState && fig) {
        gsap.fromTo(panel, { opacity: 0 }, { opacity: 1, duration: 0.18, ease: 'power1.out' });
        fig.dataset.flipId = 'sheet-src';
        Flip.from(srcState, { targets: fig, scale: true, duration: T.sheet + 0.04, ease: EASE_MOVE, simple: true, onComplete: () => { delete fig.dataset.flipId; } });
      } else {
        gsap.fromTo(panel, r ? { opacity: 0 } : { opacity: 0, x: narrow ? 0 : 28, y: narrow ? 28 : 0 }, { opacity: 1, x: 0, y: 0, duration: r ? T.fade : T.sheet, ease: EASE_IN });
      }
    }
    this.focus('#sheet-title', this.sheetHost);
  }

  private closeSheet(restore = true) {
    if (!this.sheet) return;
    const panel = this.sheetHost.querySelector<HTMLElement>('.sheet-panel');
    const done = () => {
      this.sheet = null;
      this.root.classList.remove('has-sheet');
      this.root.querySelectorAll<HTMLElement>('.stage-ask, .stage-place, .stage-build, .stage-top').forEach((n) => (n.inert = false));
      if (this.view.presentation !== 'dialog') document.querySelectorAll<HTMLElement>('[data-page-part], .skip-link').forEach((n) => (n.inert = false));
      this.paint();
      if (restore && this.sheetReturn?.isConnected) this.sheetReturn.focus({ preventScroll: true });
      else if (restore) this.focus(this.view.mode === 'place' ? '.place-title' : '#q-title, #folio-title-review');
    };
    if (!panel || this.reduced.matches) { done(); return; }
    gsap.to(this.sheetHost.querySelector('.sheet-scrim'), { opacity: 0, duration: 0.2 });
    gsap.to(panel, { opacity: 0, x: this.layout === 'narrow' ? 0 : 20, y: this.layout === 'narrow' ? 20 : 0, duration: 0.2, ease: EASE_OUT, onComplete: done });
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
            : s.kind === 'all' ? html`<h2 class="sheet-title serif" id="sheet-title" tabindex="-1">All experiences in ${c.place?.name}</h2><p class="muted sheet-help">Add as many as you like.${c.draft.activities.length ? ` ${c.draft.activities.length} chosen so far.` : ''}</p>${experienceList(c)}`
            : folioView(c, { mode: 'sheet' })}
        </div>
        ${s.kind === 'all' ? html`<div class="sheet-foot"><button type="button" class="btn" @click=${() => { this.closeSheet(false); this.goBuild(); }}>Build my trip <span class="arrow" aria-hidden="true">→</span></button></div>` : ''}
        ${s.kind === 'folio' ? html`<div class="sheet-foot"><button type="button" class="btn btn--quiet" @click=${() => this.closeSheet()}>Back to the question</button></div>` : ''}
      </div>`, this.sheetHost);
  }

  /** A small confirmation on the control that was just pressed, and on the count it changed. */
  private pulsePick(id: string, added: boolean) {
    if (this.reduced.matches) return;
    const marks = [...this.root.querySelectorAll<HTMLElement>(`[data-id="${id}"] .pick-mark`)];
    if (added && marks.length) gsap.fromTo(marks, { scale: 0.55 }, { scale: 1, duration: 0.32, ease: 'back.out(3)' });
    const badge = this.root.querySelector<HTMLElement>('.place-build .badge');
    if (badge) gsap.fromTo(badge, { y: added ? 5 : -5, opacity: 0.2 }, { y: 0, opacity: 1, duration: 0.22, ease: EASE_IN });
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
        this.draft.done.place = true; this.draft.done.experiences = true; saveDraft(this.draft);
        const prev = this.view.mode;
        this.view = { ...this.view, mode: 'build', step: firstOpenStepAfterExperiences(this.draft, this.contact), returnToReview: false };
        this.push();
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
      if (this.place && this.ink.current !== this.place.slug) this.ink.show(this.place, STRENGTH.build);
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
    gsap.set(this.askEl.querySelectorAll(ASK_PARTS), { autoAlpha: 0 });
    // opacity only: a visibility-hidden stage could not take focus
    gsap.fromTo(this.root, { opacity: 0 }, { opacity: 1, duration: this.reduced.matches ? T.fade : 0.24, ease: 'power1.out' });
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
      this.root.classList.remove('has-sheet');
      this.paint();
      gsap.set(this.root, { clearProps: 'opacity,visibility' });
      gsap.set(this.askEl.querySelectorAll(ASK_PARTS), { clearProps: 'all' });
      this.askInput.value = '';
      this.askInput.classList.remove('is-handing-off');
      this.askEl.querySelector('.ask-field')?.classList.remove('is-chosen');
      this.dialogDepth = 0;
      const back = this.dialogReturn;
      this.dialogReturn = null;
      if (back?.isConnected) back.focus({ preventScroll: true });
    };
    gsap.to(this.root, { opacity: 0, duration: this.reduced.matches ? T.fade : 0.22, ease: 'power1.in', onComplete: done });
  }

  private push() {
    const url = urlFor(this.view.mode, this.draft.destination, this.view.mode === 'build' ? this.view.step : null);
    if (url === location.pathname + location.search + location.hash) return;
    history.pushState({ j: 1, dialog: this.view.presentation === 'dialog' }, '', url);
    if (this.view.presentation === 'dialog') this.dialogDepth++;
  }

  /** Apply the URL: initial load, refresh and browser Back/Forward all come through here. */
  private fromUrl(isPop: boolean) {
    ++this.seq; // a scene deferred to the next frame is superseded by history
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
    if (this.place) this.ink.show(this.place, STRENGTH.build);
    this.toBuildScene(prev);
    if (!isPop) gsap.set(this.askEl.querySelectorAll(ASK_PARTS), { autoAlpha: 0 });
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
  return firstOpenStep({ ...d, done: { ...d.done, experiences: true, place: true } }, c);
}
