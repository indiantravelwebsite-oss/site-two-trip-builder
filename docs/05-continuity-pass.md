# Site 2: the continuity pass

Branch `review/seamless-journey`, after `2f812c2`. Written 2026-12-08. Nothing was merged or deployed, and no production enquiry was sent.

The design map written before implementation is [docs/04-design-map.md](04-design-map.md). The evidence is in `docs/evidence/continuity/`: ten before/after boards plus `journey-desktop.mp4` and `journey-phone.mp4`, with the pointer and touches drawn on screen.

## What changed, and why

**The destination is the visible origin.**

- **Paths.** All three now leave one source point under the name: a small madder dot below the subtitle. Each arcs outward and down to an endpoint dot, then drops in a short straight lead into the top of its photograph. Previously each path started on its own point of an ellipse around the name and met its card from the side, so the cards read as independently placed.
- **The fan.** It is mirrored about the name's axis: the outer cards sit higher, and the middle card lower and on the axis. Outer cards never rise above the source point, so no card can meet the name or its subtitle, however long the name. Card width, gaps and drops are measured per screen; at 1280×720 the cards switch to a compact row layout rather than shrinking.
- **Phones.** The same idea as a spine that begins under the subtitle, with rows hanging from it.

**A selection visibly goes somewhere.**

- **Adding.** The branch's path turns madder and heavier, and its endpoint dot fills. A small copy of the photograph lifts off the card and travels down the fan into "Build my trip"; the count badge ticks up and the button gives a small pulse as it arrives. On a phone it travels down the spine.
- **Removing.** The copy comes back out of the button to the card, and the path returns to ink.
- **Never blocking.** The copy ignores the pointer and starts only after the press has painted, so every control stays usable while it moves.
- **Reduced motion.** The path recolours and the count changes, with no travel.

**Each experience is one unit.** A framed photograph, the name, one editorial line and the selection action, with no visible card box.

- **The lines.** The raw location sentences ("Arashiyama district in western Kyoto, centred around the Katsura River and Togetsukyo Bridge, reachable from…") were replaced by short lines: 149 written by hand for every destination's opening three, in `src/data/display-lines.json`. Each is condensed only from that record's own subtitle, location or description: no categories, rankings or prices.
- **The rest of the catalogue** falls back to the record's subtitle or location, trimmed to a complete phrase, never cut mid-word. Full descriptions stay in the detail sheet.
- **Paper clearings.** The text sits on an irregular patch of paper that thins the photograph locally, drawn from a pre-rendered soft mask (`public/ink/clearing*.webp`, `scripts/clearing-mask.mjs`). The same clearings sit behind the name and subtitle, the action row and the photo credit. Because they are CSS, they protect the static no-WebGL path exactly as they protect the shader.

**Hero actions.** "Build my trip" sits in an action row attached under the middle branch, with the count in a madder badge; activities are optional, so with none chosen the action stays valid and the badge is absent. "See all 15 experiences" and "Choose another place" are full-ink text links on the same clearing.

**Choices carry into the builder; it no longer restarts.**

- **The first two parts are already answered.** "Build my trip" treats the destination and its experiences as answered and opens the first new question (departure), with the chosen photographs already in the brief. Choosing none is an answer too.
- **Edit experiences** is in the progress bar ("2 experiences · Edit experiences") and on the brief.
- **The experiences step** still exists, for Edit, Back and links. It now shows what is chosen, then the scene's three, and the full catalogue opens in the drawer. It never opens as a 15-row wall.
- **Back from departure** returns to the destination scene. Featured-experience entries also carry the experience in and open the first new question.
- **Unchanged:** the intake fields, the validation, the URL format and the admin contract. No question was removed.

**The living brief is an editorial sheet.**

- **Destination** anchors the top: the name, the place and the retreated image band.
- **Chosen experiences** are framed 4:3 inserts with captions; they are the photos that just travelled there.
- **The route** is a dashed line across the sheet from the departure city to the destination, with the dates as its span directly beneath (Fri 5 Feb — 12 nights — Wed 17 Feb 2027).
- **Facts.** Travellers, flights and stay, passport and visa, and the contact details join as compact two-column facts, each with its own Edit.
- **Live answers.** Each answer appears as it is given, before Continue, and the brief grows with Flip.
- **What remains** is one quiet line: "· · · 4 more details to come". The sent state keeps a single small "Received for review" mark. There are no perforations or airline styling.

**A quiet builder stage.**

- **The photograph withdraws.** The wash retreats to a faint impression at the far edge behind the brief, with reach 0.26 and strength 0.12, down from 0.36 and 0.16.
- **The question stands on paper.** The question column sits on its own paper clearing.
- **Hierarchy.** The step reads "3 of 8 · Departure". Help text is cut to one short line per question, and the choices have more space.

**Phones.**

- **Summary bar.** It shows the latest answer ("from Mumbai · Fri 5 Feb – Wed 17 Feb 2027") and opens the full brief in a sheet.
- **Typing.** While a field has focus, the bar stops sticking. When the visible viewport shrinks (a software keyboard), the field being typed in is scrolled to the middle of the screen.

**Atlas.**

- **On desktop, the feature stays in view** while the index scrolls inside a bounded panel (at most 68% of the viewport height, with faded edges). A letter rail (A … V) jumps to each waypoint.
- **One letter, one row.** Each letter is a single row of places instead of a long column.
- **Chosen state.** Madder italic, a madder rule beneath, and an arrow pointing to the feature.
- **Type-led feature.** Places without licensed photography get a feature on ruled deep paper: country in small caps, the name large, the tag in italic, three highlights as a ruled list, then the number of experiences and the best time. It never borrows a photograph.
- **Counts.** "1 experience" is now singular everywhere.
- **Every way in still works.** Click, tap, Enter, Space, the arrow keys and no-script links all work.

**The no-WebGL path, fixed and measured.** The static photograph is lighter (`contrast(0.7) brightness(1.24)` at a lower opacity). Its clearings are fuller only when WebGL is absent (`.stage[data-webgl='0']`, which the stage already sets). In the builder it is masked back to the far edge.

## Motion (additions to the grammar in `src/journey/motion.ts`)

| Event | Timing |
|---|---|
| Reveal: source dot under the name | `PLACE_TIMES.paths` (0.62 s, wide) |
| Reveal: branches grow outward (stagger 0.03) | +0.04 s, over 0.46 s, power2.out |
| Reveal: endpoint dots | +0.42 s, 0.14 s |
| Reveal: leads drop into the photographs | +0.44 s, 0.16 s |
| Reveal: cards settle at their endpoints | 0.8 s (unchanged) |
| Selection: press and pick state | Same frame |
| Selection: path recolour | 0.24 s, CSS |
| Selection: the token lifts off the photo's centre | Next frame after the paint; fades in over 0.12 s |
| Selection: the token travels (x and y on different eases, so it curves) | 0.56 s |
| Selection: the button pulses as it arrives | 0.24 s |
| Removal | The same travel in reverse |
| Brief update after an answer | Moved past the control's paint: `nextFrame()`, because a `requestAnimationFrame` set inside an input handler runs before that frame's paint |
| Builder hand-off | Unchanged, except that the wash now retreats further |

**Interruption.**

- **Checks that pass** in Chromium (`tests/scenarios/stress.mjs` with `ONLY=interruptions`, desktop and phone):
  - Back and Forward mid-reveal;
  - triple-clicking "Build my trip", which now lands on `q=origin`;
  - Back, Back, Forward from the builder;
  - crossing the breakpoint and back;
  - changing destination in the builder.
- **A travelling copy** belongs to no scene, so finishing a scene never strands it; it removes itself when its 0.56 s travel ends.

## Evidence (`docs/evidence/continuity/`)

All pairs compare the same named state at the same size: `2f812c2` on the left, this pass on the right.

| Board | Contents | Sizes |
|---|---|---|
| 01 | Initial hero, mid-reveal, settled | 1440, 390 |
| 02 | Settled destination, each size individually | 1920, 1440, 1280×720, 820, 390 |
| 03 | Zero, one (and one mid-flight) and two experiences chosen | 1440, 1280×720, 390 |
| 04 | Short and long names; light, dark, catalogue and absent photographs; one experience | 1440, 1280×720, 390 |
| 05 | Hero to builder with the selections carried, three moments and settled | 1440, 390 |
| 06 | Every question and the brief after each answer; error, review, edit, sent | 1440 |
| 07 | Phone: live summary, keyboard open (emulated by a 390×470 viewport), full brief, review, sent | 390 |
| 08 | Atlas: bounded index, chosen place, whole section | 1440, 390 |
| 09 | No WebGL: settled, two chosen, builder, light and catalogue photographs, phone | 1440, 390 |
| 10 | Images blocked, photograph 3 s late, reduced motion, Back, destination change | 1440 |

**Videos.** `journey-desktop.mp4` (1440×900) and `journey-phone.mp4` (390×844) cover the whole journey:

- typing, a keyboard choice and the reveal;
- detail, add, Escape, a second add (the tokens travel into the button);
- the builder carrying the experiences;
- every question;
- on the phone, the brief sheet;
- review, edit from review, and sending to the test intake;
- the atlas.

Raw captures are in `artifacts/compare/{before2,after2}/`.

## My observations (from inspecting the frames and recordings)

- **The fan.** The source dot and the mirrored arcs make the name read as the origin of the three experiences, at every width. A long name such as "Dominican Republic" keeps its clearance: the outer cards drop below the subtitle and the arcs flatten.
- **Selection.** The token's trip into "Build my trip" makes it obvious where a choice went. On a phone it reads especially well, travelling down the spine.
- **The hand-off.** The photographs that move into the brief are the ones just chosen. The departure question arrives with them already in place, so the step no longer feels like a restart.
- **The brief.** The route across the sheet, with its span beneath, is the clearest single sign of a trip being assembled. The facts below stay compact.
- **No WebGL.** The page now looks designed rather than broken. The static photograph is still heavier than the shader's at the far edges of the stage, but it never sits under type.
- **Still weaker than I'd like:**
  - At 1280×720 the compact row cards fit, but they are small next to the name.
  - The atlas rail is a plain row of letters.

## Lab measurements (this workstation; not field data, not a device)

**Contrast over the real photographs** (`tests/contrast.mjs`; eight destinations, settled composition; WCAG ratio of each line of text against the darkest 5% of the pixels behind it):

| Path | `2f812c2` | This pass |
|---|---|---|
| WebGL, desktop | 0 failing (pass-1 result) | 0 of 175 failing, weakest 7.06 |
| WebGL, phone | 0 failing (pass-1 result) | 0 of 171 failing, weakest 6.78 |
| **No WebGL, desktop** | **127 of 170 failing, weakest 1.04** | **0 of 175, weakest 6.69** |
| **No WebGL, phone** | **121 of 143 failing, weakest 1.0** | **0 of 171, weakest 5.25** |

**Input to next paint** (`tests/perf-interact.mjs`; Event Timing; CPU slowed 4×; median of three runs; the figures move by ±30 ms between runs on this machine):

| | `2f812c2` | This pass |
|---|---|---|
| Desktop p75, all interactions | 40 ms | 48 ms |
| Desktop worst | 80 ms | 104 ms |
| Phone p75 | 48 ms | 56 ms |
| Phone worst | 72 ms | 80 ms |
| Choose a destination | 24 | 24 |
| Build my trip | 16 / 40 (desktop / phone) | 24 / 40 |
| Choose departure city (desktop) | 64 | 32 |
| Choose cabin (desktop) | 80 | 24 |
| Add an experience: focused A/B, 24 presses each (`tests/ab-pick.mjs`) | median 16, p90 96 | median 32, p90 96 |

Adding an experience now costs one more frame, for the path recolour and the badge. The travelling token itself starts after the paint.

**Long frames during the scenes** (Long Animation Frames, 4× CPU). The destination scene's first two frames and the hand-off's first frame were compared in direct alternating runs against `2f812c2`:

| | `2f812c2` | This pass |
|---|---|---|
| Scene, first two frames (three runs) | 135 / 84, 156 / 94, 166 / 88 ms | 150 / 87, 161 / 126, 177 / 95 ms |
| Hand-off, first frame | 179–219 ms | 178–187 ms, plus one 468 ms outlier in three runs |

The three-run worst-frame medians in `perf-interact` were noisier (117 → 167–267 ms). One genuine regression was found and fixed: the shader read `canvas.clientWidth` on every frame, forcing a layout each time. **The scene-start frames remain the main performance debt; a real low-end phone should be checked.**

## Coverage

- **Chromium:** everything here, including the full matrix at five sizes, no WebGL, reduced motion and submissions to the test intake.
- **Firefox and WebKit (Playwright), re-run for this pass:**
  - the journey on desktop and phone;
  - the entry points (atlas, featured experience, closing, header), with dialog focus and return;
  - the interruption checks.

  All pass.
- **Keyboard-only:** passes in Chromium and Firefox. WebKit's default Tab model skips buttons, as noted in the previous pass.
- **Not tested:** Safari itself, real phones and tablets, a real software keyboard (emulated by shrinking the viewport) and screen readers.
- **Intake:** submissions went only to the isolated Neon test project.

## Unresolved

- **Scene-start long frames:** about 150–180 ms at 4× CPU, as above.
- **Adding an experience** costs one more frame than before.
- **1280×720 compact cards** are smaller than ideal.
- **Photograph rights:** the catalogue stand-ins and every activity photograph still have no licence record in the repository. The 149 display lines are editorial copy derived from the business's own records and should be read by the business before launch.
- **Launch dependencies (unchanged):** the database secret, a deploy from the hosting account, rate limiting, and the company name in `src/config/brand.ts` ("Site Two" is a placeholder).
