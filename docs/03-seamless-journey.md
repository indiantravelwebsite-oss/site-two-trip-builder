# Site 2: the seamless-journey pass

Branch `review/seamless-journey`. Written 2026-12-07. This pass reworks the whole journey: from the first keystroke, through the destination scene and the builder, to the sent brief and back through editing, and then the rest of the homepage in the same language. Nothing was merged or deployed.

Evidence: `docs/evidence/review/` (before/after boards) and `docs/evidence/review/journey-desktop.mp4` and `journey-phone.mp4` (pointer and touches drawn on screen). The measurements behind §6 are in `docs/evidence/review/measurements.json`.

## 1. What the audit found in the current build

The audit captured 64–68 named states at five sizes (1920×1080, 1440×900, 1280×720, 820×1180, 390×844), plus reduced motion and an emulated phone keyboard (`tests/scenarios/matrix.mjs`, `artifacts/compare/before/`). Every issue raised in the previous review was confirmed. Each is listed below with its cause.

| Defect | Cause |
|---|---|
| Dark ink behind Japan's lower card and actions | The duotone mapped the photograph's darkest pixels to near-black (0.17), and nothing protected the zones where type sits. Measured over the actual pixels: **83 of 165** lines of text failed WCAG contrast on desktop, the worst at 1.79:1. |
| Left-heavy composition | The "Case A" layout put two cards on the left and one on the right. |
| Primary action near the fold | The actions were pinned 4.5 svh from the bottom, at the same weight as the two text links. |
| Phone: the name overlapped the cards mid-reveal | The lift (0.98–1.83 s) and the card reveal (1.65 s) overlapped. |
| Detail sheet partly covered by the site header | The stage had no z-index above the header's. |
| Oversized folio of seven dotted rows | Every row was rendered from the start, and answers appeared only after Continue. |
| Dense 51-name atlas | One wrap of display-size names, with the preview driven by hover. |
| Arashiyama frame 857 px tall, image 620 px | The card's grid row stretched; the image had the aspect ratio but its frame did not. |
| Small sources upscaled | The 4:5 880×1100 crop was taken from a 1000×600 original. |
| Teaser cut mid-word (Banff) | The first-sentence regex fell back to `slice(0, 200)`. |
| Lower page invisible after a direct jump | Entrances set `autoAlpha: 0` on everything below the fold until it intersected. |
| Failed images showed as blank boxes | There was no fallback plate. |
| Slow destination scene and step changes | All the scene work (render, Flip measurement, clones, texture upload) ran inside the input's own task. At 4× CPU, input-to-paint was 224 ms for choosing a destination, 160 ms for Build my trip and 136 ms for Continue. |

## 2. Decisions, and why each helps

**One motion grammar** (`src/journey/motion.ts`). There are three levels, and only the first is cinematic:

- **Scenes:** naming a destination, and carrying it into the brief.
- **Steps:** the next question, a sheet, review.
- **Feedback:** focus, highlight, selection, the stepper, validation, a press.

Every input paints its own feedback in the same frame; the scene it causes starts on the next frame (`nextFrame()`). The visitor never waits on an animation to see that a press was heard.

**The destination scene is one overlapping timeline, not a queue.** The name leaves the field at once, and the ink begins under it 0.12 s later. As the name settles, the composition opens around it, the paths draw out, and the cards and the action follow. Nothing waits for the 1.5 s wash to finish; it is usable about 1.4 s after the choice, where the old version took about 2.5–3 s.

**A balanced fan.** The name sits on the centre line, with three endpoints below it. The outer two rise toward the name when it leaves room, so they read as branches rather than a row. A long name keeps them below it. A short laptop gets compact row cards rather than cards clipped by the fold.

Positions, card width and path gaps are measured (`layoutWide`), and the layout runs once per scene rather than three times. Each path starts on an ellipse just outside the name block and ends above its own image, with a paper halo so it never disappears into the photograph.

**On phones, a vertical journey.** The name lands at the exact centre, then lifts. The spine leaves from under the name, and the cards settle along it only once the lift has finished. The actions are pinned to the bottom (with a paper backing and the safe area) only when the composition is taller than the screen, so they never cover the last card.

**The photograph as an ink impression, art-directed rather than dimmed** (`ink-gl.ts`):

- **Tonal range.** The tone map is compressed, so a photograph's darkest pixel becomes a mid-tone sepia.
- **Text-safe zones.** Up to eight rectangles are passed to the shader from the measured layout: the name block, each card, the actions, the credit and the header. Inside them the wash thins to a trace, with noise-perturbed edges so they read as paper the ink did not reach.
- **Order.** The zones fade in only as the wash settles, so the ink still blooms under the arriving name.
- **Small type** on the stage moved from `--ink-3` to `--ink-2`.

Result, measured over the real pixels of eight destinations: **0 of 162 lines fail on desktop and 0 of 135 on phone**, and the weakest line is 6.33:1 (`tests/contrast.mjs`).

**An unmistakable primary action.** "Build my trip" is a 3.5 rem pill with a count badge and an arrow, placed directly under the cards. "See all" and "Choose another place" are quieter text links beside it, or beneath it on phones.

**Selection.** It shows three ways: filled ink with a tick, the words "In your trip", and `aria-pressed`. The card's image gains an ink frame and the count badge pulses. It is a local re-render, not a scene.

**The detail sheet opens from its card.** The card's image flies into the sheet's figure, and the already-loaded thumbnail is used as a placeholder, so it is never empty. Focus goes to the title, and Escape returns focus to the card. "Add to trip" now sits directly under the title instead of below the description. The sheet raises the stage above the site header.

**Into the builder.** The name flies into the folio heading (on phones, into the summary bar), and each chosen photograph flies into its insert, using the file the card already decoded; a photograph that never loaded is not carried. The stage photograph retreats: the wash shrinks and thins away from the question, and the brief's image band carries the place.

**A brief that acquires meaning.** Answered rows are at full weight and editable. The row being answered is marked in the accent and fills in **live as the answer is given**, before Continue. Rows still to come fold into one quiet "Still to come" line. The folio grows with Flip, so a row never jumps in, and the answer itself is inked in left to right.

- **Route:** a dashed route line draws from the departure city to the destination.
- **Dates:** the span appears with a bar proportional to the number of nights.
- **Passport and visa:** repeats the visitor's answer and never infers eligibility.
- **Sent:** a "Received for review" mark appears.

On phones, the summary bar's line follows each answer (for example "1 experience · from Mumbai · 4–16 Feb").

**An editorial atlas.** One destination is featured: a 4:3 photograph, or a ruled, type-only title page for the 20 places without one. It carries a line made from the catalogue's own highlights, the number of experiences, the best time to go, and "Plan a trip to …".

Beside it is an A–Z index grouped by letter: 51 calm entries in three columns. Click, tap, Enter or Space selects an entry, and the arrow keys move through the index; nothing depends on hover. On phones, the feature opens under the chosen name. Without script, every name is a plain link into the journey.

**Featured experiences:**

- **Frames:** each is cropped to what the source can supply (`frame()` never asks Cloudinary to enlarge), with an explicit aspect ratio on the frame itself.
- **Teasers:** five short, complete sentences written from each record's own description (`featured.json`).
- **Entrances:** CSS scroll-driven, starting from a visible state, so a direct jump to an anchor always lands on readable content.

**Lower page.** It skips layout while off screen (`content-visibility: auto`), which also takes about 90 ms (at 4× CPU) off each hero scene change. The "How it works" and FAQ copy was tightened, so "nothing is booked or charged" is said once per place rather than repeated.

**Failure states:**

- **Failed images:** a hatched paper plate instead of a broken box.
- **Slow destination photograph:** the current paper stays, a quiet "photograph loading…" appears in the credit after 250 ms, and the paper-only wash runs after 2.5 s. A photograph arriving later cross-fades in.

**The brand.** It is still only in `src/config/brand.ts`. "Site Two" is a placeholder awaiting the company name.

## 3. Motion map (as implemented)

The constants live in `src/journey/motion.ts`. Times are seconds from the input.

**Level 3: feedback (same frame as the input)**

| Event | What happens |
|---|---|
| Hover, focus, selected (CSS) | 0.14 s (`--t-feedback`) |
| Press | `scale(0.97)` on `:active` and `.is-pressed`, removed when the action starts the next frame |
| Destination chosen | The field's rule turns accent; the question steps back with a compositor-run CSS fade of 0.24 s |
| Add or remove | The pick changes state at once; mark 0.32 s (back.out); badge 0.22 s |
| A folio answer | Painted one frame after the control (the control first); the row is inked in over 0.32 s; reshaping uses Flip, 0.32 s, power3.inOut |

**Level 2: steps**

| Event | Timing |
|---|---|
| Next question | The outgoing question leaves over 0.16 s (power2.in); the next arrives over 0.24 s from 0.06 (power3.out), overlapping |
| Folio rows reflow | 0.32 s, alongside the question change |
| Enter or leave review | Folio Flip 0.5 s; rows stagger 0.02 s from 0.12 |
| Detail sheet | Scrim 0.24 s; panel 0.18 s; image Flip from the card 0.36 s; close 0.2 s |
| "All experiences" and phone brief | Panel 0.32 s slide or fade; close 0.2 s |
| Dialog (entry from a lower section) | Open 0.24 s; close 0.22 s; opacity only, so focus works from the first frame |

**Level 1: scenes**

| Destination scene, wide (narrow adds 0.18 s after 0.6) | Start | Duration |
|---|---|---|
| Name flies from the field (Flip, power3.inOut) | next frame | 0.72 |
| Ink wash under the arriving name (power2.out) | 0.12 | 1.5 |
| Pull-back scale of the image (power2.inOut) | 0.62 | 1.2 |
| Name settles from 1.035 to 1 | 0.30 | 0.9 |
| Composition opens: the name rises from the centre to its place | 0.60 | 0.55 (narrow 0.5) |
| Subtitle | 0.70 | 0.4 |
| Paths draw out (stagger 0.035) | 0.62 | 0.5 |
| Cards settle (stagger 0.06) | 0.80 | 0.42 |
| Build my trip and links | 1.00 | 0.4 |
| Usable and settled | ≈1.4 (≈1.6 narrow) | |

| Into the brief | Start | Duration |
|---|---|---|
| Name to the folio heading, photographs to their inserts (Flip) | next frame | 0.7 |
| Outgoing composition | 0 | 0.26 |
| Folio paper wipes in | 0.04 | 0.5 |
| Rows ink in (stagger 0.03) | 0.20 | 0.3 |
| Question arrives; focus moves to it | 0.22 | 0.42 (focus at 0.3) |
| Wash retreats (strength and reach) | 0 | 0.7 |

**Success.** Folio Flip 0.6 s; the copy follows at 0.15 s with a 0.04 s stagger; the review mark lands over 0.45 s from 0.45.

**Reduced motion.** The same states, with direct changes and 0.18 s fades. There is no travel, the wash appears settled, and the paths are drawn at once.

**Interruption:**

- **A new input completes the running timeline** (`progress(1)`), so nothing is stranded half-way.
- **Deferred scenes carry a token.** One superseded by a newer input or a history event never runs.
- **Late data and images are discarded.** Experiences or a decoded photograph arriving for a place the visitor has left never repaint the current scene. Late experiences for the current place join its running timeline.
- **Disruptions re-lay out the scene.** Resize, a breakpoint change and a change of reduced-motion preference complete the scene and lay it out again.
- **Checked** in Chromium, Firefox and WebKit (`ONLY=interruptions node tests/shoot.mjs stress`):
  - Back and Forward mid-reveal;
  - triple-clicking Build my trip;
  - Back, Back, Forward from the builder;
  - crossing the breakpoint and back.

  Each ends coherent, with no ghost layers, no stray opacity and the right URL.

## 4. Evidence and widths

Boards are in `docs/evidence/review/`. Each pairs the original build (main) with this branch, in the same named state at the same size.

| Board | Contents | Widths |
|---|---|---|
| 01 | Hero, suggestions, keyboard highlight, no match | 1440 |
| 02 | Phone suggestions; software keyboard (emulated by a 390×470 viewport) | 390 |
| 03 | The reveal sampled through time, then settled | 1440 |
| 04 | Settled composition | 1920, 1440, 1280×720, 820, 390 |
| 05 | Light photo, dark photo, long name without a photo, catalogue image, one experience | 1440 |
| 06 | Detail sheet, selected, all experiences | 1440, 390 |
| 07 | Into the builder (three moments and settled) | 1440, 390 |
| 08 | Each answer and the brief it changes; phone summary and brief | 1440, 390 |
| 09 | Validation, review, edit, server error, success | 1440, 390 |
| 10 | Atlas, chosen place, atlas entry | 1440, 390 |
| 11 | Featured experiences, direct jump to the FAQ, closing, featured entry | 1440, 390 |
| 12 | Short laptop, tablet, reduced motion, images blocked, resume, Back, destination changed | 1280×720, 820, 1440 |

**Videos.** `journey-desktop.mp4` (1440×900) and `journey-phone.mp4` (390×844) cover, in order:

- typing, a keyboard choice and the reveal;
- detail, add, Escape, a second add;
- the builder and every question;
- on the phone, the brief sheet;
- review, edit from review, and sending to the test intake;
- the confirmation;
- the atlas, a chosen place and its journey.

The pointer is drawn as a madder dot with a ring on each press, and keys appear bottom right.

All raw captures are in `artifacts/compare/{before,after}/<size>/`.

## 5. Browser and device coverage

**Browsers (Playwright 1.65):**

- **Chromium 159:** every scenario.
- **Firefox 159:** the journey (desktop and phone), the lower page, entries, keyboard-only and interruptions.
- **WebKit 27.2:** the same as Firefox, except the keyboard-only run. WebKit's default focus model skips buttons and links on Tab, as Safari does unless "Press Tab to highlight each item" is turned on. The original build fails the same check, so keyboard-only coverage is Chromium and Firefox.

**Not tested:**

- Safari itself.
- Any real phone or tablet. The phone is a 390×844 emulation; touch is Playwright's touchscreen.
- A real software keyboard. It was approximated by shrinking the viewport.
- Screen readers. Not used this pass; the semantics are unchanged from the audited build.

## 6. Measurements: lab, this workstation, not field data

**Interaction responsiveness** (`tests/perf-interact.mjs`). These are input-to-next-paint times from the Event Timing API, the median of three runs, compared on production builds (main on 4330, this branch on 4331). "Good" INP is 200 ms at the 75th percentile *in the field*; these are lab numbers.

| | Desktop 1× | Desktop 4× CPU | Phone 390×844, 4× CPU |
|---|---|---|---|
| p75 of all interactions | 40 → 48 ms | 72 → 40 ms | 72 → 40 ms |
| Worst interaction | 80 → 56 ms | 208 → 56 ms | 224 → 64 ms |
| Choosing a destination | 80 → 16 | 208 → 16 | 224 → 16 |
| Build my trip | 48 → 24 | 144 → 16 | 160 → 40 |
| Continue | 40 → 16 | 128 → 16 | 152 → 40 |
| Open detail | 24 → 32 | 72 → 32 | 80 → 32 |
| Choose a departure city | 24 → 40 | 24 → 56 | 40 → 56 |

The departure-city choice is the one action that got slower: the brief now updates live and reflows with Flip, one frame after the control.

**Frames during the scenes** (gaps between animation frames, measured the same way for both builds):

| | Worst frame, destination scene | Worst frame, builder scene |
|---|---|---|
| Desktop 1× | 50 → 33 ms | 17 → 17 ms |
| Desktop 4× | 183 → 117 ms | 117 → 117 ms |
| Phone 4× | 183 → 117 ms | 100 → 83 ms |

At 4× CPU the destination scene still has two frames over 50 ms at its start: setting up the scene, then the photograph's texture upload. It was one 305 ms frame before this pass split it.

**Load** (`tests/perf.mjs`; desktop, then an emulated slow phone at 4× CPU, 200 KB/s and 150 ms RTT):

| | Desktop | Slow phone |
|---|---|---|
| LCP | 516 → 396 ms | 1.62 → 1.52 s |
| CLS | 0 → 0 | 0.002 → 0.002 |
| Transferred | 754 → 677 KB | 1033 → 697 KB |
| JavaScript (uncompressed) | 194.6 → 204.5 KB | |

**Contrast over the photographs** (`tests/contrast.mjs`; eight destinations, settled composition):

| | Desktop | Phone |
|---|---|---|
| Lines failing | 83/165 → 0/162 | 73/147 → 0/135 |
| Weakest line | 1.79 → 6.33 | 1.94 → 6.40 |

## 7. Remaining defects, rights gaps and launch dependencies

**Defects and limits:**

- **The first frames of the destination scene** cost up to about 117 ms each at 4× CPU, as above. A real low-end phone should be checked before launch.
- **Folio reshaping** (the first answer to a question) costs 40–56 ms input-to-paint at 4× CPU, against 24–40 ms before. This is the price of the live brief. It is within budget, but it is not free.
- **WebKit keyboard-only** coverage is incomplete (see §5), and Safari, real devices and screen readers were not tested.
- **The rapid Back/Forward stress sequence** in `tests/scenarios/stress.mjs` (a choice, Back, Forward, a new place, then four history steps a few milliseconds apart) ends on the question with an empty URL in both the original build and this branch. Screen and URL agree and nothing is stranded, but the scripted path does not end on Italy as the sequence implies; the cause was not isolated. The slower interruption checks above all end where expected.

**Photograph rights:**

- **No new photographs were added this pass.**
- **Featured experiences:** re-cropped from the same catalogue originals.
- **Atlas:** uses the 22 licensed place photographs (records in `assets/source/PROVENANCE.md`) and the nine catalogue stand-ins already in use.
- **Unlicensed sources.** The nine stand-ins, and every activity image (cards, inserts, featured), are the business's own published catalogue images with **no licence record in this repository**. This needs confirming before launch.
- **Places without a photograph** get the type-only state rather than a borrowed image.

**Launch dependencies (unchanged):**

- **Database secret.** The owner sets `DATABASE_URL` as a Worker secret, for the travel-dreams database.
- **Deploy.** Deploy from the hosting Cloudflare account; this workstation's login is a different account.
- **Abuse protection.** Rate limiting or bot protection on the intake.
- **Brand.** The company name replaces "Site Two" in `src/config/brand.ts`.

**Integration in this pass.** Submissions went only to the isolated Neon test project `site2-intake-test`. Nothing was sent to production, and the schema and contracts are unchanged.

## 8. How to reproduce

```bash
npx astro build && npx astro preview --port 4331          # this branch
LABEL=after BASE=http://127.0.0.1:4331 node tests/shoot.mjs matrix desktop   # also wide|laptop|tablet|phone, [reduced]
node tests/compare-boards.mjs                             # boards from artifacts/compare/{before,after}
BASE=http://127.0.0.1:4331 CPU=4 [VP=phone] node tests/perf-interact.mjs
BASE=http://127.0.0.1:4331 node tests/contrast.mjs desktop|phone
VIDEO=1 BASE=http://127.0.0.1:4331 node tests/shoot.mjs record desktop|phone
```
