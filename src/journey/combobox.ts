/**
 * Destination combobox (WAI-ARIA APG editable combobox, list autocomplete, manual selection).
 * Focus stays in the input; the highlighted option is exposed through aria-activedescendant.
 * Only canonical destination records can be selected: typed text never stands in for a selection.
 *
 * Keys: Down/Up move (and open), Alt+Down opens, Alt+Up / Escape close (Escape on a closed list
 * clears the text), Enter selects the highlighted option, or the single/exact match, or explains why
 * nothing was selected; Home/End and printable keys stay with the text field.
 */
import type { Place } from '../lib/catalogue';

export type ComboboxOptions = {
  input: HTMLInputElement;
  list: HTMLUListElement;
  /** visually hidden polite live region */
  status: HTMLElement;
  /** visible guidance under the field (errors, ambiguity) */
  hint?: HTMLElement;
  places: () => Place[];
  onSelect: (p: Place) => void;
  /** a place is highlighted or uniquely matched: prefetch its image and experiences */
  onIntent?: (p: Place) => void;
  max?: number;
};

const fold = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();

export function rank(q: string, places: Place[]): Place[] {
  const f = fold(q);
  if (!f) return [];
  const scored: [number, Place][] = [];
  for (const p of places) {
    const name = fold(p.name), country = fold(p.country), tag = fold(p.tag ?? ''), slug = p.slug;
    let s = 0;
    if (name === f || slug === f) s = 100;
    else if (name.startsWith(f)) s = 80;
    else if (name.split(/[\s-]+/).some((w) => w.startsWith(f))) s = 60;
    else if (country.startsWith(f)) s = 50;
    else if (name.includes(f)) s = 40;
    else if (f.length >= 3 && (tag.includes(f) || country.includes(f))) s = 20;
    // common alternative names in the catalogue's own records
    else if (f.length >= 3 && ALIASES[slug]?.some((a) => a.startsWith(f))) s = 55;
    if (s) scored.push([s, p]);
  }
  return scored.sort((a, b) => b[0] - a[0] || a[1].name.localeCompare(b[1].name)).map((x) => x[1]);
}

/** Alternative names that map to a catalogue record (the record's own country/name differ). */
const ALIASES: Record<string, string[]> = {
  turkey: ['turkey', 'turkiye', 'istanbul'],
  london: ['uk', 'united kingdom', 'england', 'britain'],
  dubai: ['uae', 'united arab emirates'],
  'united-states': ['usa', 'america', 'us'],
  bali: ['indonesia'],
  czechia: ['czech republic', 'prague'],
  'south-korea': ['korea', 'seoul'],
  netherlands: ['holland', 'amsterdam'],
};

export class Combobox {
  private o: ComboboxOptions;
  private items: Place[] = [];
  private active = -1;
  private open = false;
  private id: string;

  constructor(o: ComboboxOptions) {
    this.o = o;
    this.id = o.list.id;
    const { input } = o;
    input.setAttribute('role', 'combobox');
    input.setAttribute('aria-autocomplete', 'list');
    input.setAttribute('aria-expanded', 'false');
    input.setAttribute('aria-controls', this.id);
    input.setAttribute('autocomplete', 'off');
    input.setAttribute('autocapitalize', 'words');
    input.setAttribute('spellcheck', 'false');
    o.list.setAttribute('role', 'listbox');
    input.addEventListener('input', () => this.update(true));
    input.addEventListener('keydown', (e) => this.key(e));
    input.addEventListener('focus', () => { if (input.value.trim()) this.update(false); });
    input.addEventListener('blur', () => setTimeout(() => this.close(), 120));
    o.list.addEventListener('pointerdown', (e) => e.preventDefault()); // keep focus in the input
    o.list.addEventListener('click', (e) => {
      const li = (e.target as HTMLElement).closest<HTMLLIElement>('[role=option]');
      if (li) this.choose(Number(li.dataset.i));
    });
    o.list.addEventListener('pointermove', (e) => {
      const li = (e.target as HTMLElement).closest<HTMLLIElement>('[role=option]');
      if (li && Number(li.dataset.i) !== this.active) this.highlight(Number(li.dataset.i));
    });
  }

  private update(fromTyping: boolean) {
    this.flag('', false);
    const q = this.o.input.value;
    this.items = rank(q, this.o.places()).slice(0, this.o.max ?? 7);
    this.active = -1;
    if (!q.trim()) { this.close(); this.say(''); return; }
    this.render();
    this.setOpen(true);
    if (!this.items.length) this.say(`No destination matches “${q.trim()}”. Try a country or city, or browse the list below.`);
    else this.say(`${this.items.length} destination${this.items.length === 1 ? '' : 's'} found. Use the arrow keys to choose.`, fromTyping);
    if (this.items.length === 1 || fold(this.items[0]?.name ?? '') === fold(q)) this.o.onIntent?.(this.items[0]);
  }

  private render() {
    const { list } = this.o;
    list.replaceChildren(...this.items.map((p, i) => {
      const li = document.createElement('li');
      li.id = `${this.id}-o${i}`;
      li.setAttribute('role', 'option');
      li.setAttribute('aria-selected', 'false');
      li.dataset.i = String(i);
      const name = document.createElement('span'); name.className = 'opt-name'; name.textContent = p.name;
      const meta = document.createElement('span'); meta.className = 'opt-meta';
      meta.textContent = [p.country !== p.name ? p.country : null, p.experienceCount ? `${p.experienceCount} experience${p.experienceCount === 1 ? '' : 's'}` : null].filter(Boolean).join(' · ');
      li.append(name, meta);
      return li;
    }));
    if (!this.items.length) {
      const li = document.createElement('li');
      li.className = 'opt-empty';
      li.setAttribute('aria-disabled', 'true');
      li.textContent = 'No destination matches. Try a country or city.';
      list.append(li);
    }
  }

  private highlight(i: number) {
    const { list, input } = this.o;
    list.querySelectorAll('[aria-selected=true]').forEach((el) => el.setAttribute('aria-selected', 'false'));
    this.active = i;
    const el = i >= 0 ? list.querySelector<HTMLElement>(`#${this.id}-o${i}`) : null;
    if (el) {
      el.setAttribute('aria-selected', 'true');
      input.setAttribute('aria-activedescendant', el.id);
      el.scrollIntoView({ block: 'nearest' });
      this.o.onIntent?.(this.items[i]);
    } else input.removeAttribute('aria-activedescendant');
  }

  private key(e: KeyboardEvent) {
    const n = this.items.length;
    switch (e.key) {
      case 'ArrowDown':
        e.preventDefault();
        if (!this.open) { this.update(false); if (e.altKey) return; }
        if (n) this.highlight(this.active < n - 1 ? this.active + 1 : 0);
        break;
      case 'ArrowUp':
        e.preventDefault();
        if (e.altKey) { this.close(); return; }
        if (!this.open) this.update(false);
        if (n) this.highlight(this.active > 0 ? this.active - 1 : n - 1);
        break;
      case 'Enter': {
        e.preventDefault();
        if (this.open && this.active >= 0) { this.choose(this.active); return; }
        const q = this.o.input.value.trim();
        if (!q) { this.flag('Type the name of a country or city first.'); return; }
        const matches = rank(q, this.o.places());
        const exact = matches.find((p) => fold(p.name) === fold(q) || p.slug === fold(q));
        if (exact || matches.length === 1) { this.items = [exact ?? matches[0]]; this.choose(0); return; }
        if (!matches.length) { this.update(false); return; }
        this.update(false);
        this.flag(`${matches.length} destinations match “${q}”. Choose one from the list.`);
        break;
      }
      case 'Escape':
        if (this.open) { e.preventDefault(); this.close(); }
        else if (this.o.input.value) { e.preventDefault(); this.o.input.value = ''; this.say(''); }
        break;
      case 'Tab':
        this.close();
        break;
    }
  }

  private choose(i: number) {
    const p = this.items[i];
    if (!p) return;
    this.o.input.value = p.name;
    this.close();
    this.say(`${p.name} selected.`);
    this.o.onSelect(p);
  }

  private setOpen(v: boolean) {
    this.open = v;
    this.o.input.setAttribute('aria-expanded', String(v));
    this.o.list.hidden = !v;
  }

  close() {
    this.setOpen(false);
    this.active = -1;
    this.o.input.removeAttribute('aria-activedescendant');
  }

  /** Visible guidance, also announced. */
  flag(msg: string, announce = true) {
    if (this.o.hint) { this.o.hint.textContent = msg; this.o.hint.hidden = !msg; }
    if (announce && msg) this.say(msg);
  }

  /** Polite status; typing updates are throttled so screen readers are not flooded. */
  private sayTimer = 0;
  say(msg: string, throttle = false) {
    clearTimeout(this.sayTimer);
    if (throttle) this.sayTimer = window.setTimeout(() => { this.o.status.textContent = msg; }, 600);
    else this.o.status.textContent = msg;
  }
}
