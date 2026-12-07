# Site 2

Site 2's homepage and its trip builder. A place appears as ink on paper, its experiences branch out from the name, and the visitor's answers build a trip brief. A person replies with a plan and a price; nothing is booked or paid online.

It runs on Astro 7 and Cloudflare Workers. It reads the travel-dreams catalogue in Neon and writes trip requests to the same tables the existing AtlasDore admin reads. Motion uses GSAP with Flip; the ink reveal is a small WebGL shader with a static fallback.

- `docs/01-findings.md`: the data contract, imagery, integration path, and the gaps between design and schema.
- `docs/02-implementation.md`: the ink study and choice, motion, entry points, data mapping, what was tested, and the limitations.
- `docs/03-seamless-journey.md`: the seamless-journey pass: audit, decisions, motion map, measurements, remaining limits.
- `docs/04-design-map.md`: the visual design map for the continuity pass (scene, hand-off, living brief, atlas, phones).
- `docs/05-continuity-pass.md`: the continuity pass: changes, motion additions, evidence, observations, measurements, open issues. Boards and recordings in `docs/evidence/continuity/`.
- `docs/evidence/`: journey videos (desktop and phone) and labelled key frames; `docs/evidence/review/` holds the before/after boards and recordings for the seamless-journey pass.

## Run

```bash
npm install
cp .dev.vars.example .dev.vars   # point DATABASE_URL at an ISOLATED branch or test project, never production
npm run dev                      # http://localhost:4321
npm run build && npx astro preview   # the production Worker in workerd
```

- **Without `DATABASE_URL`:** the catalogue comes from `src/data/*.snapshot.json`, and the intake answers 503 ("nothing was sent").
- **With `INTAKE_ENV=test`:** confirmations show a "test environment" label.

## Deploy

```bash
npx wrangler login                       # to the hosting account
npx wrangler secret put DATABASE_URL     # travel-dreams; a role limited to catalogue SELECT and trip_request INSERT/SELECT
npm run deploy
```

## Data and assets

| Command | What it does |
|---|---|
| `npm run snapshot` | Refreshes the read-only catalogue snapshot from the AtlasDore app's public GET endpoints |
| `node scripts/activity-image-sizes.mjs` | Records the native size of each activity image (Cloudinary `fl_getinfo`) |
| `npm run images` | Builds responsive variants of `assets/source/*.jpg` (records in `assets/source/PROVENANCE.md`) |
| `node scripts/ink-masks.mjs` | Pre-renders the static ink masks used by the no-WebGL fallback and the folio band |
| `node scripts/seed-test-db.mjs` | Seeds an isolated test database with the snapshot. It refuses unless `INTAKE_ENV=test` |

## Checks

Run these against a running server. `BASE` defaults to `http://127.0.0.1:4322`.

```bash
node tests/shoot.mjs <scenario> [desktop|wide|laptop|tablet|phone] [reduced]
```

- **Scenarios:** `home`, `select`, `journey` (`SUBMIT=1` sends to the configured intake), `failures`, `entries`, `stress`, `keyboard`, `lower`, `states`, `detail` and `demo`.
- **Other browsers:** add `BROWSER=firefox|webkit`.
- **Video:** add `VIDEO=1`, then `node tests/frames.mjs <video> <start> <count> <step> <out.jpg>` tiles frames for inspection.
- **Load metrics and transition smoothness:** `node tests/perf.mjs`. The phone profile is an emulation, not a device.
- **Before/after evidence:** `LABEL=before|after node tests/shoot.mjs matrix <viewport> [reduced]`, then `node tests/compare-boards.mjs` (`PASS=2` for the continuity boards). Add `NOWEBGL=1` to capture the static rendering path.
- **Input responsiveness (lab):** `CPU=4 [VP=phone] node tests/perf-interact.mjs`. **Contrast over the photographs:** `[NOWEBGL=1] node tests/contrast.mjs desktop|phone`. **One interaction A/B:** `node tests/ab-pick.mjs`.
- **Recordings with the pointer drawn:** `VIDEO=1 node tests/shoot.mjs record desktop|phone`.
- **The renderer study:** `node tests/study-ink.mjs`.
- **Type check:** `npx astro check`.

## Brand

The company name for Site 2 is pending. The label lives in `src/config/brand.ts` and nowhere else.
