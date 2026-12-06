# Site 2 homepage and trip builder: implementation note

See `01-findings.md` for the data contract and integration decisions. Evidence (videos and labelled frames) is in `docs/evidence/`.

## What was built

One Astro 7 page on Cloudflare Workers (`src/pages/index.astro`), in this order:

1. **The journey stage** (`#journey`). It is one full-viewport surface with four modes: ask, place, build and done.
2. **The destination atlas.** All 51 active destinations, as large names with a changing image panel.
3. **Begin with an experience.** Five real activity records, chosen by eye (`src/data/featured.json`).
4. **How it works.** Three beats beside a small folio that gains detail as the section is read.
5. **Practical questions, closing call to action, footer.**

| Piece | Where |
|---|---|
| Typed journey state, storage and URL | `src/journey/state.ts` |
| Shared contract and validation (browser and server) | `src/journey/contract.ts` |
| Accessible destination combobox | `src/journey/combobox.ts` |
| Templates for composition, questions, folio and sheets | `src/journey/templates.ts` |
| Controller: scenes, Flip, dialog, history, submission | `src/journey/stage.ts` |
| Ink renderer (WebGL) and its static fallback | `src/journey/ink-gl.ts`, `src/journey/ink.ts`, `public/ink/*.webp` |
| Catalogue (Neon or snapshot) and parsing of records | `src/lib/catalogue.ts` |
| Intake (Neon insert) and endpoint | `src/lib/intake.ts`, `src/pages/api/trip-requests.ts` |
| Experiences endpoint | `src/pages/api/experiences/[slug].json.ts` |
| Lower-page behaviour | `src/scripts/page.ts` |

## The ink reveal: the two studies and the choice

Both studies used the same photograph (Kiyomizu-dera, Kyoto), the same paper and the same 1.9 s GSAP timeline. You can view them at `/studies/ink?r=a` and `/studies/ink?r=b`. Frames are in `docs/evidence/10-ink-study-a-vs-b.jpg` and `artifacts/studies/`, and the script that produced them is `tests/study-ink.mjs`. Timings were measured on this workstation's Intel UHD 630 GPU (ANGLE Metal), with Chromium's CPU throttling as stated.

| | A: SVG mask (turbulence + displacement on blurred blobs) | B: WebGL noise-field shader |
|---|---|---|
| Edge | Soft and blurred, uniform in tone | Irregular absorbing edge, a pooled rim, tonal variation inside |
| Settled state | Floods to nearly full bleed | Settles as an irregular blot with paper at the edges |
| Desktop 1440×900 at 2×, frames over 25 ms, CPU ×1 | 23–29 across four runs (p95 33–50 ms) | 0 with the final shader (p95 16.7 ms) |
| Same, CPU ×4 | 15–35 | 0 |
| Phone 390×844 at 3× | 0 | 0 |
| Cost | No extra code | about 4 KB of code, one texture; renders nothing after it settles |

**Chosen: B.** It is the only study with the organic absorption the direction asks for, and A drops frames on desktop even unthrottled.

How B works:
- The shader is isolated in one `<canvas>`, composited with `mix-blend-mode: multiply` on the stage's ground layer, so the paper grain shows through.
- Frames are drawn only while the progress tween runs, and one frame on resize. Content and controls are all DOM above it.
- **Lost context** switches to a CSS-masked still image (`public/ink/stage-*.webp`), pre-rendered from the same field by `scripts/ink-masks.mjs`. A browser without WebGL uses the same still from the start.
- **Noise texture.** An arithmetic hash produced straight seams on Intel/Metal: fast-math rounding made the same lattice corner hash differently from neighbouring cells. The shader therefore samples value noise from a seeded 256×256 texture, which is exact.
- **Direction.** The wash starts under the name and drifts toward the photograph's subject (its focal point).
- **Strength.** The wash is lighter for catalogue images, and is only a quiet tone when there is no photograph or the image fails. In that paper-and-type state the credit is hidden.
- **Changing place.** The previous place keeps its settled shape and fades while the next spreads, so the screen never shows blank paper.

## Motion system

- **One system:** GSAP 3.15 with Flip. No Motion for React, no ScrollTrigger and no smooth-scroll library; scrolling is native.
- **Interruptible scenes.** Every scene is one timeline. Before the next scene starts, the current one is *completed* rather than killed, so Back, rapid changes and resizing never leave anything stranded. This was checked: no ghosts, echoes or leftover transforms after a burst of selects, Backs and Forwards.
- **What travels:**
  - **Hero → place.** A measured echo of the typed name flies from the field to the exact centre. The ink starts 0.3 s later, under the name, as it arrives. Then comes the pull-back, then the paths draw out and the experiences settle at their ends.
  - **On phones.** The name first lands at the exact centre, then lifts to the upper third, and the experiences hang from a vertical path.
  - **Place → builder.** Flip carries the name into the folio heading (on phones, into the summary bar) and each chosen photograph into its folio insert. The insert reuses the file the card already loaded, so it never flies in empty. The folio paper wipes in while its rows are inked in on the same clock; the rest of the composition fades on that clock too.
  - **Questions.** Each change crossfades in place. The folio row that changed is inked in left to right.
  - **Review.** The folio is carried to the centre and becomes the main surface.
- **Layout boxes, not painted rects.** Positions are measured with layout boxes (offsets), because Flip and entrance tweens may be moving things when layout runs. The three experiences are placed by measurement, not fixed percentages: a long name or a short laptop screen never puts a card over the title.
- **Media queries.** Breakpoint and reduced-motion changes come through `matchMedia` change listeners: complete the scene, repaint, re-measure. `gsap.matchMedia` was not needed, because no animation outlives its scene.
- **Reduced motion is a complete path.** It has the same states with no spatial movement: short opacity cross-fades, the ink shown settled with a fade, the paths already drawn and no Flip travel. It was recorded and checked (`artifacts/video/select-desktop-reduced.webm`).

## Entry points: one journey

| Entry | Result |
|---|---|
| Hero field | In place: ask → place → build |
| Atlas name (`/?d=<slug>`) | The stage opens as a **modal dialog** at the destination composition |
| Featured experience (`/?d=<slug>&a=<id>&q=experiences`) | Dialog at the experiences question, with that experience chosen |
| Header "Plan a trip" | Opens the builder at the first unanswered question (inline when the hero is in view) |
| Closing "Plan a trip" | Same, as a dialog when opened from lower on the page |

**Dialog behaviour:**
- `role="dialog"` and `aria-modal`, with the rest of the page `inert` and scroll locked.
- Focus moves to the heading and returns to the trigger when the dialog closes.
- Escape closes it.
- History entries made inside the dialog are unwound on close, so Back from the first entry closes it.

**Inline behaviour.** The visitor can scroll past the hero at any time; nothing pins or traps.

**URL and refresh.** The URL carries only `?d=<slug>&q=<question>`. Refresh, Back and Forward re-derive the view from it.

**Storage:**
- `localStorage site2.trip.v1` holds the destination, experiences and logistics.
- `sessionStorage site2.contact.v1` holds name, email and phone.
- Both are cleared once the server accepts the request.
- Contact details never enter the URL.

## Data mapping (UI → `trip_requests`)

| Question | Column | Value sent |
|---|---|---|
| Destination | destination | The server stores the canonical record's "Name, Country" (or "Name"); the browser sends the slug |
| Experiences | trip_request_activities | Activity uuids, checked active and belonging to that destination |
| Departure city | origin | A suggested "City, Country" or the visitor's own text (2–160 characters) |
| Dates | start_date, end_date | ISO dates. The start is not in the past (one day of time-zone tolerance on the server) and within two years; the end is not before the start |
| Travellers | adults, kids | 1–20 and 0–20 |
| Airline | airline_preference | Any ("No preference"), IndiGo, Air India, Emirates, Qatar Airways |
| Cabin | flight_class | Economy, Business, First |
| Hotels | hotel_preference | 3 Star, 4 Star, 5 Star |
| Passport | nationality | Indian, NRI, South Asian, American, Other or `Other (…)` |
| Visa | visa_status | Available, or N/A ("don't hold one yet, or not sure if I need one") |
| Contact | passenger_name, email, phone_country_code, phone_number | Validated: name 2–180 characters, a real-looking email, a known code, 6–15 digits |
| (none) | status | The database default, `new` |

**Server responses:**
- `201 {id, reference}`, or `200` with the existing id for a repeat within 15 minutes.
- `400 {errors}`, keyed by field; the review page links each error to its question.
- `409 {unavailable}` for an experience withdrawn meanwhile. The browser removes it and explains.
- `403` for a cross-origin post, `413` too large, `415` not JSON.
- `503` when no database is configured ("nothing was sent").
- `500` with a retry message.

## Assets

**Place photographs.** There are 22 licensed photographs from the Site 1 set, with records in `assets/source/PROVENANCE.md`. Variants come from `scripts/images.mjs`: landscape at 960, 1600 and 2400 px and 4:5 portrait at 720 and 1080 px, each in AVIF, WebP and JPEG. The portrait crop is cut around the focal point in `src/data/photos.json`. The ink texture is at most 1600 px; AVIF is used when the browser decodes it.

**Catalogue stand-ins.** Nine destinations use one hand-picked activity image from their own catalogue as the place image (`src/data/catalogue-picks.json`). These are the business's own images, with no licence on record.

**No place image.** Twenty destinations, including Qatar, have none. They get the paper-and-type state.

**Experience photographs** are the catalogue's Cloudinary files, delivered with `c_fill,g_auto,f_auto,q_auto` at the displayed size. They get one quieter treatment everywhere (saturation 0.68, slight sepia), because they are bright, saturated tourist images.

## What was tested, and how

The Astro dev server and the production build (`astro build`, then `astro preview`, which runs the real Worker in workerd) were driven with Playwright. The scripts are in `tests/` (`shoot.mjs` plus `tests/scenarios/*`, `frames.mjs` and `perf.mjs`).

- **Visual states**, at 1920×1080, 1440×900, 1280×720, 820×1180 and 390×844:
  - the untouched hero and autocomplete (match, highlight, no match);
  - ink reveal frames every 0.1 s;
  - the experience trio and its detail sheet, and "see all";
  - the transition into the folio, frame by frame;
  - every question, validation errors and review;
  - editing from review and returning to review;
  - changing the destination mid-builder, which removes that place's experiences and visa answer and keeps everything else;
  - the atlas, experience-led entry, closing call to action and footer;
  - reduced motion.
- **Keyboard only**, from the skip link to the second question:
  - the APG combobox keys;
  - focus on the name, then on each question heading;
  - add and remove by Space;
  - the detail sheet keeps focus inside and returns it on Escape;
  - radio choices by arrow keys;
  - an accessibility-tree snapshot of a question.
- **History:** Back, Forward and refresh on questions; Back closes a dialog; rapid select, Back and Forward bursts.
- **Failures** (simulated by intercepting the request):
  - a 500, a dropped connection and a 409 withdrawn experience: answers kept, plain explanation, retry offered;
  - three rapid clicks on Send produce one POST;
  - a failed place image gives the paper-and-type state with no credit.
- **Browsers:** Chromium 159, Firefox 159 and WebKit 27.2, all through Playwright. The full journey with a real submission, the dialog entries, Escape, Back and refresh pass in all three. **Safari itself was not tested.** WebKit in Playwright is close to Safari but is not it.
- **Performance:**

  | Profile | TTFB | LCP | CLS | Transition frames over 33 ms |
  |---|---|---|---|---|
  | Desktop 1440×900 | 283 ms | 408 ms (the hero question) | 0 | 0 |
  | Emulated slow phone: 390×844, 4× CPU, ~1.6 Mbps, 150 ms RTT, cache off | 151 ms | 1.54 s | 0.002 | 0 |

  The emulated phone still used this desktop's GPU. **These are not real-device tests.** Initial JavaScript is about 194 KB uncompressed, loaded deferred. The two first-screen font files are preloaded.
- **Integration**, against the isolated `site2-intake-test` Neon project (production DDL, seeded catalogue):
  - submissions from the dev server, from the production Worker build, from Firefox and from WebKit were inserted with the expected values and their activity links;
  - repeats returned the existing reference;
  - `localStorage` and `sessionStorage` were empty afterwards;
  - the request opened, unchanged, in the **real AtlasDore admin** (its own `next dev`, pointed at the test database after checking `/api/db-health` reported the test counts): `docs/evidence/admin-detail.jpg`.

**No submission was sent to the production database.**

## Remaining limitations

1. **Production intake is not connected.** To go live:
   - The owner sets `DATABASE_URL` as a Worker secret, for the travel-dreams database. Ideally use a role limited to `SELECT` on destinations and activities and `INSERT`/`SELECT` on trip_requests and trip_request_activities.
   - Deploy to the hosting account. This workstation's Cloudflare login is a different account that does not hold `atlasdore-travel`, so nothing was deployed.
   - Until the secret is set, the deployed intake answers 503 and says nothing was sent.
2. **No rate limiting or bot protection** on the intake. The existing AtlasDore intake has none either. Turnstile or a Cloudflare rate-limit rule is the natural next step.
3. **The duplicate window is a heuristic.** Same email, destination and dates within 15 minutes is treated as a repeat. A deliberate second identical brief inside that window returns the first reference. There is no idempotency column without a schema change, and the schema was preserved.
4. **Catalogue images have no licence record** in the catalogue. They are the business's own published images, but this should be confirmed. The 22 place photographs are licensed.
5. **No ranking signal.** The three experiences shown first follow the catalogue order (image size, then name), so they are not "most popular" and the page does not say they are.
6. **Safari** (as opposed to Playwright WebKit) and **real phones** were not available for testing.
7. **The catalogue snapshot** (`src/data/*.snapshot.json`) is used only when `DATABASE_URL` is absent. It was taken on 2026-12-06 and can drift from production until the live connection is set.
8. **The renderer study page** `/studies/ink` remains in the build (noindex) as the study's evidence. Delete `src/pages/studies/` to remove it.
