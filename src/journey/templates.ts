/**
 * Journey templates (lit-html). Pure functions of the context: no state lives here.
 * Every control is a real button, link or form field in reading order; the spatial branch layout is
 * presentation only (on narrow screens the same list becomes a vertical path).
 */
import { html, nothing, type TemplateResult } from 'lit-html';
import { repeat } from 'lit-html/directives/repeat.js';
import { live } from 'lit-html/directives/live.js';
import type { Place, Experience } from '../lib/catalogue';
import { AIRLINES, FLIGHT_CLASSES, HOTELS, NATIONALITIES, VISA, PHONE_CODES, ORIGIN_SUGGESTIONS, LIMITS, isoToday, nights } from './contract';
import { QUESTION_STEPS, STEPS, type Contact, type Draft, type StepId, type SubmitState, type View } from './state';
import { experienceImage, experienceSrcset } from './media';

export type Exps = Experience[] | 'loading' | 'error' | null;

export type Ctx = {
  draft: Draft;
  contact: Contact;
  view: View;
  place: Place | null;
  exps: Exps;
  submit: SubmitState;
  errors: Record<string, string>;
  notice: string | null;
  layout: 'wide' | 'narrow';
  result: { reference: string; environment: string; name: string; place: string; email: string } | null;
  a: Actions;
};

export type Actions = {
  toggle(id: string): void;
  openDetail(id: string, from: HTMLElement): void;
  openAll(from: HTMLElement): void;
  build(): void;
  changePlace(): void;
  next(e: Event): void;
  back(): void;
  edit(step: StepId): void;
  draft(patch: Partial<Draft>): void;
  contact(patch: Partial<Contact>): void;
  send(): void;
  openFolio(from: HTMLElement): void;
  retry(): void;
  restart(): void;
  close(): void;
};

/* ---------------- helpers ---------------- */

const plural = (n: number, one: string, many = one + 's') => `${n} ${n === 1 ? one : many}`;
const fmt = new Intl.DateTimeFormat('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
const fmtY = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
const d = (iso: string) => new Date(iso + 'T12:00:00');
export function dateSpan(start: string, end: string): string {
  if (!start || !end) return '';
  const sameYear = start.slice(0, 4) === end.slice(0, 4);
  return `${fmt.format(d(start))} – ${fmt.format(d(end))} ${sameYear ? end.slice(0, 4) : ''}`.trim() + (sameYear ? '' : ` (${start.slice(0, 4)}–${end.slice(0, 4)})`);
}
export const labelOf = <T extends { value: string; label: string }>(list: readonly T[], v: string) => list.find((x) => x.value === v)?.label ?? v;
export const expById = (exps: Exps, id: string) => (Array.isArray(exps) ? exps.find((x) => x.id === id) : undefined);
export const chosen = (c: Ctx): Experience[] => (Array.isArray(c.exps) ? c.draft.activities.map((id) => expById(c.exps, id)).filter(Boolean) as Experience[] : []);

/** The readiness note for the passport: what the visitor said, nothing inferred. */
export function passportText(dr: Draft): string {
  switch (dr.nationality) {
    case 'Indian': return 'Indian passport';
    case 'NRI': return 'Indian passport, living abroad (NRI)';
    case 'South Asian': return 'South Asian passport (not Indian)';
    case 'American': return 'American passport';
    case 'Other': return dr.nationalityOther.trim() ? `${dr.nationalityOther.trim()} passport` : 'Passport of another nationality';
    default: return '';
  }
}

export function partyText(adults: number, kids: number) {
  return [plural(adults, 'adult'), kids ? plural(kids, 'child', 'children') : null].filter(Boolean).join(', ');
}

function pickButton(c: Ctx, x: Experience, compact = false) {
  const on = c.draft.activities.includes(x.id);
  return html`<button type="button" class="pick ${on ? 'is-on' : ''} ${compact ? 'pick--compact' : ''}" aria-pressed=${on ? 'true' : 'false'}
    aria-label=${`${on ? 'Remove' : 'Add'} ${x.title} ${on ? 'from' : 'to'} your trip`} @click=${() => c.a.toggle(x.id)}>
    <span class="pick-mark" aria-hidden="true"></span><span class="pick-label">${on ? 'In your trip' : 'Add to trip'}</span>
  </button>`;
}

/* ---------------- place composition ---------------- */

/**
 * At most three experiences, in the catalogue's order (records with a photograph large enough to show well,
 * then by name: the catalogue has no ranking, so none is implied). The set is stable while the visitor adds
 * and removes: a chosen experience that is not already shown takes the place of an unchosen one, from the end.
 */
export function featured(c: Ctx): Experience[] {
  if (!Array.isArray(c.exps)) return [];
  const three = c.exps.slice(0, 3);
  const extra = c.exps.filter((x) => c.draft.activities.includes(x.id) && !three.includes(x));
  for (let i = three.length - 1; i >= 0 && extra.length; i--) if (!c.draft.activities.includes(three[i].id)) three[i] = extra.shift()!;
  return three;
}

export function placeView(c: Ctx): TemplateResult | typeof nothing {
  const p = c.place;
  if (!p) return nothing;
  const three = featured(c);
  const count = c.draft.activities.length;
  const total = Array.isArray(c.exps) ? c.exps.length : p.experienceCount;
  return html`
    <div class="place" data-count=${three.length}>
      <svg class="paths" aria-hidden="true" focusable="false"></svg>
      <header class="place-head">
        <h2 class="place-title serif" tabindex="-1" id="place-title"><span class="place-title-inner" data-flip-id="place-title">${p.name}</span></h2>
        <p class="place-sub">${[p.country !== p.name ? p.country : null, p.tag].filter(Boolean).join(' · ')}</p>
      </header>
      ${c.exps === 'loading' || c.exps === null
        ? html`<p class="place-status" role="status"><span class="dots" aria-hidden="true"></span>Gathering experiences in ${p.name}…</p>`
        : c.exps === 'error'
          ? html`<p class="place-status" role="alert">We couldn’t load the experiences for ${p.name}. <button type="button" class="btn--text" @click=${c.a.retry}>Try again</button> or build the trip without them.</p>`
          : !c.exps.length
            ? html`<p class="place-status">No experiences are listed for ${p.name} yet. A planner can suggest some when they reply.</p>`
            : html`
        <ul class="branches" aria-label=${`${three.length} of ${plural(total, 'experience')} in ${p.name}`}>
          ${repeat(three, (x) => x.id, (x, i) => html`
            <li class="branch b${i}" data-id=${x.id}>
              <button type="button" class="branch-open" aria-haspopup="dialog" @click=${(e: Event) => c.a.openDetail(x.id, e.currentTarget as HTMLElement)}>
                <span class="branch-img" data-flip-id=${'exp-' + x.id}>
                  <img alt="" loading="eager" decoding="async" width="240" height="180" src=${experienceImage(x.image, 240, 180)} srcset=${`${experienceImage(x.image, 240, 180)} 240w, ${experienceImage(x.image, 480, 360)} 480w`} sizes="(max-width: 900px) 96px, 15vw" />
                </span>
                <span class="branch-text">
                  <span class="branch-title serif">${x.title}</span>
                  <span class="branch-loc">${x.location ?? x.subtitle ?? x.entry ?? ''}</span>
                  <span class="branch-more">Details</span>
                </span>
              </button>
              ${pickButton(c, x, true)}
            </li>`)}
        </ul>`}
      <div class="place-actions">
        ${total > 3 || (Array.isArray(c.exps) && c.exps.length > 3)
          ? html`<button type="button" class="btn--text place-more" aria-haspopup="dialog" @click=${(e: Event) => c.a.openAll(e.currentTarget as HTMLElement)}>See all ${plural(total, 'experience')}</button>`
          : nothing}
        <button type="button" class="btn place-build" @click=${c.a.build}>
          Build my trip${count ? html` <span class="badge">${plural(count, 'experience')}</span>` : nothing} <span class="arrow" aria-hidden="true">→</span>
        </button>
        <button type="button" class="btn--text place-change" @click=${c.a.changePlace}>Choose another place</button>
      </div>
      ${p.image ? html`<p class="place-credit"><span>${p.image.place}</span>${p.image.credit ? html` · Photograph by ${p.image.credit}` : nothing}</p>` : nothing}
    </div>`;
}

/* ---------------- experiences list (sheet + step) ---------------- */

export function experienceList(c: Ctx, opts: { heading?: string } = {}) {
  if (c.exps === 'loading' || c.exps === null) return html`<p class="muted" role="status">Gathering experiences…</p>`;
  if (c.exps === 'error') return html`<p role="alert">The experiences could not be loaded. <button type="button" class="btn--text" @click=${c.a.retry}>Try again</button></p>`;
  if (!c.exps.length) return html`<p class="muted">No experiences are listed for this destination yet. You can continue without choosing; your planner can suggest some.</p>`;
  return html`
    ${opts.heading ? html`<h3 class="list-head eyebrow">${opts.heading}</h3>` : nothing}
    <ul class="xlist">
      ${repeat(c.exps, (x) => x.id, (x) => html`
        <li class="xrow ${c.draft.activities.includes(x.id) ? 'is-on' : ''}" data-id=${x.id}>
          <button type="button" class="xrow-open" aria-haspopup="dialog" @click=${(e: Event) => c.a.openDetail(x.id, e.currentTarget as HTMLElement)}>
            <img class="xrow-img" alt="" loading="lazy" decoding="async" width="88" height="66" src=${experienceImage(x.image, 88, 66)} srcset=${experienceSrcset(x.image, 88, 66)} sizes="88px" />
            <span class="xrow-text">
              <span class="xrow-title serif">${x.title}</span>
              <span class="xrow-meta">${[x.location, x.entry].filter(Boolean).join(' · ') || x.subtitle || ''}</span>
            </span>
          </button>
          ${pickButton(c, x, true)}
        </li>`)}
    </ul>`;
}

export function detailView(c: Ctx, id: string) {
  const x = expById(c.exps, id);
  if (!x) return html`<p>This experience is no longer listed.</p>`;
  return html`
    <figure class="detail-fig">
      <img alt="" decoding="async" width="720" height="480" src=${experienceImage(x.image, 720, 480)} srcset=${`${experienceImage(x.image, 480, 320)} 480w, ${experienceImage(x.image, 720, 480)} 720w, ${experienceImage(x.image, 1000, 667)} 1000w`} sizes="(max-width: 760px) 100vw, 480px" />
    </figure>
    <p class="eyebrow detail-where">${[c.place?.name, x.location].filter(Boolean).join(' · ')}</p>
    <h2 class="detail-title serif" id="sheet-title" tabindex="-1">${x.title}</h2>
    ${x.subtitle ? html`<p class="detail-sub">${x.subtitle}</p>` : nothing}
    <p class="detail-intro">${x.intro}</p>
    ${x.doList.length ? html`<h3 class="eyebrow detail-h">What you’d do</h3><ul class="detail-do">${x.doList.map((t) => html`<li>${t}</li>`)}</ul>` : nothing}
    <dl class="detail-facts">
      ${x.entry ? html`<div><dt>Entry</dt><dd>${x.entry}</dd></div>` : nothing}
      ${x.price ? html`<div><dt>Listed price</dt><dd>${new Intl.NumberFormat('en-IN', { style: 'currency', currency: x.price.currency, maximumFractionDigits: 0 }).format(x.price.amount)} <span class="muted">from the catalogue; your planner confirms costs</span></dd></div>` : nothing}
    </dl>
    <div class="detail-actions">${pickButton(c, x)}</div>`;
}

/* ---------------- builder ---------------- */

const QUESTIONS: Record<StepId, (c: Ctx) => { title: string; help: string }> = {
  place: () => ({ title: 'Where would you like to go?', help: 'Choose one destination. If you change it later, your other answers stay.' }),
  experiences: (c) => ({ title: `What would you like to do in ${c.place?.name ?? 'your destination'}?`, help: 'Choose any that appeal, or none. They are starting points: your planner can suggest others.' }),
  origin: () => ({ title: 'Where will you be travelling from?', help: 'The city you would fly out of, so your planner can look at routes.' }),
  dates: () => ({ title: 'When would you like to go?', help: 'Choose the day you would leave and the day you would come home.' }),
  party: () => ({ title: 'Who is travelling?', help: 'Count everyone in the party, including yourself.' }),
  travel: () => ({ title: 'How would you like to fly and stay?', help: 'Preferences, not bookings: your planner checks what is available for your dates.' }),
  papers: (c) => ({ title: 'Your passport and visa', help: `We don’t judge visa requirements here. If you need a visa for ${c.place?.name ?? 'your destination'}, your planner will tell you what is involved.` }),
  contact: () => ({ title: 'Where should your planner reach you?', help: 'We use these details only to reply about this trip.' }),
  review: () => ({ title: 'Read it over, then send it', help: 'Sending asks a planner to shape this trip and price it. Nothing is booked and nothing is charged.' }),
};

const err = (c: Ctx, k: string) => c.errors[k] ? html`<p class="field-err" id=${'err-' + k}>${c.errors[k]}</p>` : nothing;
const described = (c: Ctx, k: string, help?: string) => [c.errors[k] ? 'err-' + k : '', help ?? ''].filter(Boolean).join(' ') || nothing;

function radios(c: Ctx, name: string, legend: string, list: readonly { value: string; label: string; note?: string }[], value: string, set: (v: string) => void, errKey: string, cls = '') {
  return html`<fieldset class="choices ${cls}" aria-describedby=${described(c, errKey)} aria-invalid=${c.errors[errKey] ? 'true' : 'false'}>
    <legend class="field-label">${legend}</legend>
    <div class="choice-grid">
      ${list.map((o) => html`<label class="choice ${value === o.value ? 'is-on' : ''}">
        <input type="radio" name=${name} .value=${o.value} .checked=${live(value === o.value)} @change=${() => set(o.value)} />
        <span class="choice-label">${o.label}</span>${o.note ? html`<span class="choice-note">${o.note}</span>` : nothing}
      </label>`)}
    </div>
    ${err(c, errKey)}
  </fieldset>`;
}

function stepFields(c: Ctx): TemplateResult {
  const { draft: dr, contact: ct } = c;
  switch (c.view.step) {
    case 'place':
      return html`<div class="field field--place">
        <label class="field-label" for="build-place-input">Destination</label>
        <div class="combo">
          <input id="build-place-input" class="text-input text-input--place serif" type="text" placeholder="Type a country or city" .value=${live(c.place?.name ?? '')} aria-describedby="build-place-hint" />
          <ul id="build-place-list" class="combo-list" hidden></ul>
        </div>
        <p id="build-place-hint" class="field-hint" hidden></p>
        <p id="build-place-status" class="visually-hidden" role="status" aria-live="polite"></p>
        ${c.draft.activities.length && c.place ? html`<p class="field-note">Changing the destination removes the ${plural(c.draft.activities.length, 'experience')} chosen in ${c.place.name}. Your other answers stay.</p>` : nothing}
        ${err(c, 'destination')}
      </div>`;
    case 'experiences':
      return html`<div class="field">${experienceList(c)}${err(c, 'activityIds')}</div>`;
    case 'origin': {
      const other = !!dr.origin && !(ORIGIN_SUGGESTIONS as readonly string[]).includes(dr.origin);
      return html`<fieldset class="choices" aria-describedby=${described(c, 'origin')}>
        <legend class="field-label">Departure city</legend>
        <div class="chip-grid">
          ${ORIGIN_SUGGESTIONS.map((o) => html`<label class="chip ${dr.origin === o ? 'is-on' : ''}"><input type="radio" name="origin" .value=${o} .checked=${live(dr.origin === o)} @change=${() => c.a.draft({ origin: o })} /><span>${o.split(',')[0]}</span></label>`)}
        </div>
        <label class="field-label field-label--sub" for="origin-other">Somewhere else</label>
        <input id="origin-other" class="text-input" type="text" maxlength="160" autocomplete="address-level2" placeholder="City, country" .value=${live(other ? dr.origin : '')}
          @input=${(e: Event) => c.a.draft({ origin: (e.target as HTMLInputElement).value })} />
        ${err(c, 'origin')}
      </fieldset>`;
    }
    case 'dates': {
      const n = nights(dr.startDate, dr.endDate);
      return html`<div class="date-pair">
        <div class="field">
          <label class="field-label" for="start-date">Leaving</label>
          <input id="start-date" class="text-input" type="date" min=${isoToday()} max=${isoToday(LIMITS.horizonDays)} .value=${live(dr.startDate)} aria-describedby=${described(c, 'startDate')} aria-invalid=${c.errors.startDate ? 'true' : 'false'}
            @change=${(e: Event) => { const v = (e.target as HTMLInputElement).value; c.a.draft({ startDate: v, endDate: dr.endDate && dr.endDate < v ? '' : dr.endDate }); }} />
          ${err(c, 'startDate')}
        </div>
        <div class="field">
          <label class="field-label" for="end-date">Coming home</label>
          <input id="end-date" class="text-input" type="date" min=${dr.startDate || isoToday()} max=${isoToday(LIMITS.horizonDays + 120)} .value=${live(dr.endDate)} aria-describedby=${described(c, 'endDate')} aria-invalid=${c.errors.endDate ? 'true' : 'false'}
            @change=${(e: Event) => c.a.draft({ endDate: (e.target as HTMLInputElement).value })} />
          ${err(c, 'endDate')}
        </div>
      </div>
      <p class="field-note" aria-live="polite">${dr.startDate && dr.endDate && dr.endDate >= dr.startDate ? `${plural(n, 'night')} away.` : ''}</p>`;
    }
    case 'party':
      return html`<div class="steppers">
        ${stepper(c, 'adults', 'Adults', dr.adults, LIMITS.adultsMin, LIMITS.adultsMax, (v) => c.a.draft({ adults: v }))}
        ${stepper(c, 'kids', 'Children', dr.kids, 0, LIMITS.kidsMax, (v) => c.a.draft({ kids: v }))}
      </div>`;
    case 'travel':
      return html`
        ${radios(c, 'airline', 'Airline', AIRLINES, dr.airline, (v) => c.a.draft({ airline: v }), 'airlinePreference')}
        ${radios(c, 'cabin', 'Cabin', FLIGHT_CLASSES, dr.flightClass, (v) => c.a.draft({ flightClass: v }), 'flightClass', 'choices--row')}
        ${radios(c, 'hotel', 'Hotels', HOTELS, dr.hotel, (v) => c.a.draft({ hotel: v }), 'hotelPreference', 'choices--row')}`;
    case 'papers':
      return html`
        ${radios(c, 'nationality', 'Nationality on your passport', NATIONALITIES, dr.nationality, (v) => c.a.draft({ nationality: v }), 'nationality')}
        ${dr.nationality === 'Other' ? html`<div class="field field--inset"><label class="field-label field-label--sub" for="nat-other">Which nationality? <span class="muted">(optional)</span></label>
          <input id="nat-other" class="text-input" type="text" maxlength="80" .value=${live(dr.nationalityOther)} @input=${(e: Event) => c.a.draft({ nationalityOther: (e.target as HTMLInputElement).value })} /></div>` : nothing}
        ${radios(c, 'visa', `Do you hold a visa for ${c.place?.name ?? 'this trip'}?`, VISA, dr.visa, (v) => c.a.draft({ visa: v }), 'visaStatus', 'choices--stack')}`;
    case 'contact':
      return html`
        <div class="field">
          <label class="field-label" for="c-name">Lead traveller’s name</label>
          <input id="c-name" class="text-input" type="text" autocomplete="name" maxlength="180" .value=${live(ct.name)} aria-describedby=${described(c, 'passengerName')} aria-invalid=${c.errors.passengerName ? 'true' : 'false'} @input=${(e: Event) => c.a.contact({ name: (e.target as HTMLInputElement).value })} />
          ${err(c, 'passengerName')}
        </div>
        <div class="field">
          <label class="field-label" for="c-email">Email</label>
          <input id="c-email" class="text-input" type="email" autocomplete="email" inputmode="email" maxlength="255" .value=${live(ct.email)} aria-describedby=${described(c, 'email')} aria-invalid=${c.errors.email ? 'true' : 'false'} @input=${(e: Event) => c.a.contact({ email: (e.target as HTMLInputElement).value })} />
          ${err(c, 'email')}
        </div>
        <fieldset class="field phone" aria-describedby=${described(c, 'phoneNumber')}>
          <legend class="field-label">Phone</legend>
          <div class="phone-row">
            <label class="visually-hidden" for="c-code">Country code</label>
            <select id="c-code" class="text-input phone-code" autocomplete="tel-country-code" .value=${live(ct.phoneCode)} @change=${(e: Event) => c.a.contact({ phoneCode: (e.target as HTMLSelectElement).value })}>
              ${PHONE_CODES.map((p) => html`<option value=${p.code} ?selected=${p.code === ct.phoneCode}>${p.code} ${p.label}</option>`)}
            </select>
            <label class="visually-hidden" for="c-phone">Phone number</label>
            <input id="c-phone" class="text-input" type="tel" autocomplete="tel-national" inputmode="tel" maxlength="32" .value=${live(ct.phone)} aria-invalid=${c.errors.phoneNumber ? 'true' : 'false'} aria-describedby=${described(c, 'phoneNumber')} @input=${(e: Event) => c.a.contact({ phone: (e.target as HTMLInputElement).value })} />
          </div>
          ${err(c, 'phoneNumber')}${err(c, 'phoneCountryCode')}
        </fieldset>`;
    case 'review':
      return html``;
  }
}

function stepper(c: Ctx, key: 'adults' | 'kids', label: string, value: number, min: number, max: number, set: (v: number) => void) {
  const id = `n-${key}`;
  return html`<div class="stepper" role="group" aria-labelledby=${id + '-l'}>
    <span class="field-label" id=${id + '-l'}>${label}</span>
    <div class="stepper-row">
      <button type="button" class="step-btn" aria-label=${`Fewer ${label.toLowerCase()}`} ?disabled=${value <= min} @click=${() => set(Math.max(min, value - 1))}>−</button>
      <output class="step-val serif" id=${id} aria-live="polite" aria-label=${`${value} ${label.toLowerCase()}`}>${value}</output>
      <button type="button" class="step-btn" aria-label=${`More ${label.toLowerCase()}`} ?disabled=${value >= max} @click=${() => set(Math.min(max, value + 1))}>+</button>
    </div>
    ${err(c, key)}
  </div>`;
}

export function progress(c: Ctx) {
  const idx = QUESTION_STEPS.findIndex((s) => s.id === c.view.step);
  const total = QUESTION_STEPS.length;
  return html`<div class="progress">
    <p class="progress-text"><span class="eyebrow">${idx >= 0 ? `Question ${idx + 1} of ${total}` : 'Review'}</span></p>
    <ol class="progress-ticks" aria-hidden="true">
      ${QUESTION_STEPS.map((s, i) => html`<li class=${c.draft.done[s.id] ? 'is-done' : i === idx ? 'is-now' : ''}></li>`)}
    </ol>
  </div>`;
}

export function questionView(c: Ctx) {
  const q = QUESTIONS[c.view.step](c);
  const step = c.view.step;
  const isFirst = step === 'place';
  let cont = 'Continue';
  if (step === 'experiences') cont = c.draft.activities.length ? `Continue with ${plural(c.draft.activities.length, 'experience')}` : 'Continue without choosing';
  if (c.view.returnToReview) cont = 'Save and review';
  return html`
    <section class="qpanel" aria-labelledby="q-title" data-step=${step}>
      ${progress(c)}
      <div class="q">
        <h2 id="q-title" class="q-title serif" tabindex="-1">${q.title}</h2>
        <p class="q-help">${q.help}</p>
        ${c.notice ? html`<p class="notice" role="status">${c.notice}</p>` : nothing}
        <form class="q-form" novalidate @submit=${c.a.next}>
          ${stepFields(c)}
          <div class="q-actions">
            <button type="submit" class="btn">${cont} <span class="arrow" aria-hidden="true">→</span></button>
            ${isFirst && !c.place ? nothing : html`<button type="button" class="btn--text" @click=${c.a.back}>Back</button>`}
          </div>
        </form>
      </div>
    </section>`;
}

/* ---------------- folio ---------------- */

type Row = { step: StepId; label: string; filled: boolean; body: TemplateResult | string };

function rows(c: Ctx): Row[] {
  const { draft: dr, contact: ct, place: p } = c;
  const xs = chosen(c);
  const n = nights(dr.startDate, dr.endDate);
  return [
    {
      step: 'experiences', label: 'Experiences', filled: xs.length > 0 || !!dr.done.experiences,
      body: xs.length
        ? html`<ul class="inserts">${repeat(xs, (x) => x.id, (x) => html`<li class="insert"><span class="insert-img" data-flip-id=${'exp-' + x.id}><img alt="" width="72" height="54" decoding="sync" src=${experienceImage(x.image, 240, 180)} /></span><span class="insert-title">${x.title}</span></li>`)}</ul>`
        : dr.done.experiences ? 'None chosen: your planner will suggest some.' : '',
    },
    {
      step: 'origin', label: 'Route', filled: !!dr.done.origin && !!dr.origin,
      body: html`<span class="route"><span>${dr.origin.split(',')[0]}</span><svg class="route-mark" viewBox="0 0 120 24" aria-hidden="true"><path d="M3 19 C 35 2, 85 2, 117 19" /><circle cx="3" cy="19" r="2.5" /><circle cx="117" cy="19" r="2.5" /></svg><span>${p?.name ?? ''}</span></span>`,
    },
    {
      step: 'dates', label: 'Dates', filled: !!dr.done.dates && !!dr.startDate && !!dr.endDate,
      body: html`<span class="span-text">${dateSpan(dr.startDate, dr.endDate)}</span><span class="span-bar" style=${`--n:${Math.min(1, (n + 1) / 21)}`} aria-hidden="true"></span><span class="muted">${plural(n, 'night')}</span>`,
    },
    { step: 'party', label: 'Travellers', filled: !!dr.done.party, body: partyText(dr.adults, dr.kids) },
    {
      step: 'travel', label: 'Flights & stay', filled: !!dr.done.travel,
      body: html`<span class="annot">${labelOf(FLIGHT_CLASSES, dr.flightClass)}${dr.airline === 'Any' ? ', no airline preference' : `, preferably ${labelOf(AIRLINES, dr.airline)}`}</span><span class="annot">${labelOf(HOTELS, dr.hotel)} hotels</span>`,
    },
    {
      step: 'papers', label: 'Passport & visa', filled: !!dr.done.papers,
      body: html`<span class="annot">${passportText(dr)}</span>
        <span class="annot">${dr.visa === 'Available' ? `Visa for ${p?.name ?? 'the trip'} already held` : `No visa held yet: your planner will advise what ${p?.name ?? 'the destination'} requires`}</span>`,
    },
    {
      step: 'contact', label: 'Prepared for', filled: !!dr.done.contact,
      body: html`<span class="annot">${ct.name}</span><span class="annot muted">${ct.email} · ${ct.phoneCode} ${ct.phone}</span>`,
    },
  ];
}

export function folioView(c: Ctx, opts: { mode: 'aside' | 'sheet' | 'review' | 'done' }) {
  const p = c.place;
  const editable = opts.mode !== 'done';
  const all = rows(c);
  return html`
    <article class="folio folio--${opts.mode}" aria-labelledby=${opts.mode === 'sheet' ? 'sheet-title' : 'folio-title-' + opts.mode}>
      <header class="folio-head">
        <p class="eyebrow folio-kicker">Trip brief <span aria-hidden="true">·</span> ${opts.mode === 'done' ? 'sent' : 'draft'}</p>
        <h2 class="folio-title serif" id=${opts.mode === 'sheet' ? 'sheet-title' : 'folio-title-' + opts.mode} tabindex="-1" data-flip-id=${opts.mode === 'sheet' ? nothing : 'place-title'}>${p?.name ?? 'Somewhere new'}</h2>
        <p class="folio-sub">${p ? [p.country !== p.name ? p.country : null, p.image?.place].filter(Boolean).join(' · ') : 'Choose a destination to begin'}
          ${editable && p ? html` <button type="button" class="edit" @click=${() => c.a.edit('place')} aria-label="Change destination">Change</button>` : nothing}</p>
        ${p?.image ? html`<div class="folio-band" aria-hidden="true" style=${`background-image:url("${bandUrl(p)}");background-position:${p.image.focal[0] * 100}% ${p.image.focal[1] * 100}%`}></div>` : html`<div class="folio-band folio-band--plain" aria-hidden="true"></div>`}
      </header>
      <dl class="folio-rows">
        ${all.map((r) => html`<div class="frow ${r.filled ? 'is-filled' : 'is-pending'}" data-row=${r.step}>
          <dt class="frow-label">${r.label}</dt>
          <dd class="frow-body">${r.filled ? r.body : html`<span class="pending" aria-label="Not answered yet"></span>`}</dd>
          ${editable && r.filled && opts.mode !== 'sheet' ? html`<dd class="frow-edit"><button type="button" class="edit" @click=${() => c.a.edit(r.step)}>Edit<span class="visually-hidden"> ${r.label.toLowerCase()}</span></button></dd>` : nothing}
        </div>`)}
      </dl>
      <footer class="folio-foot">
        ${opts.mode === 'done'
          ? html`<p>Received for review. A planner prices the trip with you; nothing has been booked or charged.</p>`
          : html`<p>A request for a tailored plan, not a booking. A planner reviews it, prices it with you, and only then is anything arranged.</p>`}
      </footer>
    </article>`;
}

function bandUrl(p: Place) {
  const img = p.image!;
  if (img.kind === 'catalogue') return experienceImage(img.src, 640, 280);
  const w = img.landscape[0];
  return `/img/${img.src}/w${w}.webp`;
}

/** Compact, expandable summary for narrow screens. */
export function folioBar(c: Ctx) {
  const xs = chosen(c);
  const answered = QUESTION_STEPS.filter((s) => c.draft.done[s.id]).length;
  return html`<button type="button" class="folio-bar" aria-haspopup="dialog" @click=${(e: Event) => c.a.openFolio(e.currentTarget as HTMLElement)}>
    <span class="folio-bar-title serif" data-flip-id="place-title">${c.place?.name ?? 'Your trip'}</span>
    ${xs.length ? html`<span class="folio-bar-thumbs" aria-hidden="true">${xs.slice(0, 3).map((x) => html`<span class="bar-thumb" data-flip-id=${'exp-' + x.id}><img alt="" width="34" height="34" src=${experienceImage(x.image, 240, 180)} /></span>`)}</span>` : nothing}
    <span class="folio-bar-meta">${[xs.length ? plural(xs.length, 'experience') : null, c.draft.startDate && c.draft.endDate && c.draft.done.dates ? dateSpan(c.draft.startDate, c.draft.endDate) : null, `${answered} of ${QUESTION_STEPS.length} answered`].filter(Boolean).join(' · ')}</span>
    <span class="folio-bar-open">View brief</span>
  </button>`;
}

export function reviewView(c: Ctx) {
  const s = c.submit;
  const fieldErrors = s.status === 'error' && s.errors ? Object.entries(s.errors) : [];
  return html`
    <section class="review" aria-labelledby="folio-title-review">
      <div class="review-intro">
        ${progress(c)}
        <p class="q-help">Check each part, change anything with Edit, then send it to a planner.</p>
      </div>
      ${folioView(c, { mode: 'review' })}
      <div class="send">
        ${s.status === 'error' ? html`<div class="send-error" role="alert" tabindex="-1" id="send-error">
          <p><strong>${s.message}</strong></p>
          ${fieldErrors.length ? html`<ul>${fieldErrors.map(([k, m]) => html`<li><button type="button" class="btn--text" @click=${() => c.a.edit(STEP_FOR_FIELD[k] ?? 'review')}>${m}</button></li>`)}</ul>` : nothing}
          ${s.retry ? html`<p class="muted">Your answers are kept on this device.</p>` : nothing}
        </div>` : nothing}
        <p class="send-note">By sending, you ask us to contact you about this trip by email or phone. We don’t add you to any mailing list.</p>
        <div class="send-actions">
          <button type="button" class="btn btn--send" ?disabled=${s.status === 'sending'} aria-disabled=${s.status === 'sending' ? 'true' : 'false'} @click=${c.a.send}>
            ${s.status === 'sending' ? html`<span class="spinner" aria-hidden="true"></span> Sending…` : s.status === 'error' && s.retry ? 'Try sending again' : 'Send my trip brief'}
          </button>
          <button type="button" class="btn--text" @click=${c.a.back}>Back</button>
        </div>
        <p class="visually-hidden" role="status" aria-live="polite">${s.status === 'sending' ? 'Sending your trip brief.' : ''}</p>
      </div>
    </section>`;
}

export const STEP_FOR_FIELD: Record<string, StepId> = {
  destination: 'place', activityIds: 'experiences', origin: 'origin', startDate: 'dates', endDate: 'dates', adults: 'party', kids: 'party',
  airlinePreference: 'travel', flightClass: 'travel', hotelPreference: 'travel', nationality: 'papers', visaStatus: 'papers',
  passengerName: 'contact', email: 'contact', phoneCountryCode: 'contact', phoneNumber: 'contact',
};

export function doneView(c: Ctx) {
  const r = c.result!;
  return html`
    <section class="done" aria-labelledby="done-title">
      <div class="done-copy">
        <p class="eyebrow">Received${r.environment === 'test' ? html` <span class="test-flag">test environment</span>` : nothing}</p>
        <h2 id="done-title" class="done-title serif" tabindex="-1">Thank you${r.name ? `, ${r.name.split(' ')[0]}` : ''}. Your trip brief for ${r.place} is with us.</h2>
        <p>A planner will read it and contact you at <strong>${r.email}</strong> or by phone to talk it through and put a price to it. When you agree on a plan, they can send you an invoice link.</p>
        <p><strong>Nothing has been booked, and you haven’t paid anything.</strong></p>
        <p class="done-ref">Reference <span class="serif">${r.reference}</span></p>
        <div class="done-actions">
          <button type="button" class="btn btn--quiet" @click=${c.a.restart}>Plan another trip</button>
          <button type="button" class="btn--text" @click=${c.a.close}>Back to the homepage</button>
        </div>
      </div>
    </section>`;
}

export { STEPS };
