# Site 2: visual design map for the continuity pass

Written 2026-12-07, before implementation, from the state of `review/seamless-journey` at `2f812c2`.

**The problem.** The journey reads as three different things: a cinematic destination scene, a long activity form, and a cream summary card.

**The idea.** One sheet of paper on which a trip is drawn. The destination name is the source. Lines grow out of it to three possibilities. A chosen possibility travels along its line into the trip brief. The brief is the same sheet, gathering what was chosen, and every later answer is drawn onto it in the same ink.

## 1. Destination scene (wide)

```
                         ┌───────────────────────┐
                         │       J A P A N       │  name: display serif, dominant; nothing within its clear zone
                         │ TRADITION & TECHNOLOGY│  subtitle: small caps
                         └───────────┬───────────┘
                    ╭────────────────●────────────────╮     ● = the source: one point under the subtitle
                    │                │                 │     paths: single-weight ink, drawn outward from ●
                    ●                │                 ●     endpoint dots, then a short lead into each image
               ┌────────┐            │            ┌────────┐
               │ photo  │            ●            │ photo  │   outer images sit higher, the middle one lower:
               └────────┘       ┌────────┐        └────────┘   a fan, mirrored about the name's axis
               Name             │ photo  │        Name
               one line         └────────┘        one line
               (+) Add  Details  Name             (+) Add  Details
                                 one line
                                 (+) Add  Details
                          ┌─────────────────────────┐
                          │ [Build my trip  ②  →]   │  attached under the middle branch
                          │ See all 15 · Choose another place │
                          └─────────────────────────┘
```

**Layout relationships**

- **The source point.** The name's axis is the composition's axis. All three paths leave one source point just below the subtitle, so the lines visibly come from the name.
- **Paths.** Each path ends at an endpoint dot, and a short straight lead joins it to the top centre of its photograph. There are no lines to card edges.
- **The fan.** The outer endpoints sit higher and the middle one lower, all mirrored. Card width and gap are measured from the name block.
- **Long names.** These keep their own measurement. The outer cards drop until they clear the name and its subtitle, and the paths shorten rather than cross anything.
- **Actions.** The action row is anchored a fixed gap below the middle card, centred on the axis.
- **Room.** Margins are generous. The composition fills about 80% of the width at 1440, so it never fills every space.

**Type hierarchy**

| Element | Setting |
|---|---|
| Name | `--t-place` (about 9 rem at 1440) |
| Card title | serif 1.15–1.3 rem |
| Card line | sans 0.82 rem, `--ink-2`, one line, written per experience |
| Actions | Build my trip 1.05 rem semibold; secondary links 0.95 rem `--ink-2` |

**Image treatment**

- **Photographs.** 4:3 crops of the catalogue images, with a fine ink frame.
- **Behind the text.** No boxes. Each card's text sits on an irregular paper clearing: a soft, ink-edged patch of paper that thins the photograph locally. The action row and the subtitle have the same clearing.
- **Fallback.** The clearings are CSS and do not depend on WebGL, so the static fallback is protected by the same shapes. The static photograph is lightened as well.

**Selection.** Adding an experience has three visible effects, all within the move of the travelling thumbnail:

- its path turns madder and a little heavier;
- a small copy of its photograph travels from the card, down through the fan, into "Build my trip";
- the count on the button ticks up.

Removing reverses it: the copy leaves the button and returns to the card, and the path returns to ink. The control stays usable throughout; the travelling copy is decorative and ignores the pointer.

**Wide motion sequence** (unchanged in spirit, timings in `motion.ts`)

| Time | What happens |
|---|---|
| 0 | The field acknowledges the choice. |
| 0–0.72 s | The name travels to the centre; the ink starts under it at 0.12 s. |
| 0.6 s | The name rises to its place. |
| 0.62 s | Paths grow outward from the source point. |
| 0.8 s | The cards settle at their endpoints. |
| 1.0 s | The action row appears. |

## 2. Into the builder

"Build my trip" no longer opens a list of all 15 experiences. Destination and experiences are the first two parts of the journey, already answered in the scene.

| Time | What happens |
|---|---|
| 0 | The button responds in the same frame. |
| Next frame | The name flies into the head of the brief; each chosen photograph flies into its insert; unchosen cards and paths fade where they are. |
| ≈0.2 s | The question area clears: the large photograph thins away from it, leaving only a faint edge on the far side. The first new question (departure city) arrives. |
| ≈0.7 s | Settled. |

**Progress.** The bar reads "Destination ✓ · Experiences ✓ · then the remaining questions". An "Edit experiences" link sits in the brief and in the progress bar. With none chosen, the brief shows one quiet line, "No experiences yet · Browse 15", which opens the catalogue drawer.

**The experiences step** still exists (Edit, Back, featured entries): the chosen ones as removable inserts, the three from the scene, and the full catalogue in the drawer. It never opens as a 15-row wall.

**The question column** stands on a stable paper surface. The hierarchy is:

1. a step marker in small caps;
2. the question in serif at about 3 rem;
3. one short line of help;
4. the choices, on a more generous grid;
5. Continue and Back.

The help text is cut down; the brief shows what changed.

## 3. The living brief (an editorial sheet, not a card)

```
  TRIP BRIEF · DRAFT                          
  Japan                                        ← destination anchors the top (serif display)
  Kiyomizu-dera, Kyoto · Change               
  ░░░░░░ image band (the place, retreated) ░░░
  ┌────┐ ┌────┐ ┌────┐                         ← chosen experiences: small framed inserts with captions
  └────┘ └────┘ └────┘                           (the photos that just travelled here)
  Mumbai ●───────────────────────────● Japan   ← the route: a full-width line, departure to destination
          Thu 4 Feb ─── 12 nights ─── Tue 16 Feb  ← dates give the route its span, written under it
  Travellers   2 adults, 1 child         edit   ← compact facts in two columns,
  Flights      Economy · no preference   edit     joined as they are answered
  Stay         4-star hotels             edit
  Passport     Indian, living abroad     edit
  Visa         Not held yet              edit
  Prepared for Asha Rao · asha@…         edit
  · · ·  two details to come                    ← unanswered: one quiet line with a count, no inventory
```

- **Live answers.** Every answer appears as it is given, before Continue, and the brief grows with Flip.
- **The current topic.** Marked by a small madder dot beside its label.
- **Restraint.** No perforations, stamps or airline styling. The sent state adds one small "Received for review" mark in ink, nothing more.
- **Phones.** A compact live summary bar (name, thumbnails, the latest answer) opens the full brief in a sheet. The bar stops sticking while the software keyboard is open, so it never covers the question.

## 4. The atlas

- **Desktop.** The feature on the left stays in view while the index on the right scrolls within a bounded panel of about 70% of the viewport height. A letter rail (A … V) jumps to each waypoint.
- **Selected entry.** A madder rule, the name in madder italic, and an arrow toward the feature; not a tinted row.
- **Type-only feature** for places without licensed photography. On deep paper with a ruled frame, it composes the name large, its country and tag, its first three highlights as a short list, the best time to go, and the number of experiences. It never borrows another place's photograph.
- **Counts.** Singular where it applies: "1 experience".
- **Phones.** The feature opens beneath the chosen name, as now. Without script, every name is a link.

## 5. Phone adaptations

- **Scene.** The same idea as a vertical spine. The name lands at the centre, rises, and the spine begins beneath the subtitle. Cards hang from it as rows: photo, name and one line, with the pick control on the right. The action row follows the last card, pinned only when the content is taller than the screen.
- **Selection.** The thumbnail travels down the spine into the Build button.
- **Builder.** The summary bar sits on top and unsticks when the keyboard opens. The brief opens as a sheet.

## 6. Reduced motion and fallbacks

- **Reduced motion.** The same relationships: paths drawn, selections recolour their path, the count updates. There is no travelling copy and no flight; changes are direct, with short fades.
- **No WebGL.** The static photograph is lighter, and every piece of text sits on its paper clearing, as in the shader path. Captured explicitly.
- **Late or failed images.** The paper stays until the photograph arrives. Failed experience photographs leave a hatched paper plate.
