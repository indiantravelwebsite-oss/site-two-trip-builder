# Site 2: findings before building

Written 2026-12-06, after auditing this folder, Site 1, the AtlasDore app and the live catalogue.

## Where things stood

- **This folder was empty.** There was no framework, brand, component, image pipeline or deployment configuration for Site 2.
- **Site 1** (`../Website 1 - World of Windows`) runs Astro 7 on Cloudflare Workers with `@astrojs/cloudflare`. It uses the Neon serverless HTTP driver behind a server-only `DATABASE_URL`, GSAP for motion, and Fraunces with Instrument Sans for type. Its enquiry endpoint is a deliberate 503 stub. Site 2 reuses the runtime pattern and none of the composition: no photo wall, no carousel and no shared fonts.
- **The admin intake** is the AtlasDore Next.js app (Vercel project `traveldreamss`). Its `POST /api/trip-requests` inserts into the travel-dreams Neon database, and its `/admin` pages read `trip_requests` and `trip_request_activities`. The deployed instance reports 591 activities and 2 trip requests (`GET /api/db-health`).
- **Animation packages:** GSAP 3.15 everywhere (Site 1 and AtlasDore). Motion for React is not used anywhere, so Site 2 uses GSAP with Flip.

## The real data contract

**Destinations** (`destinations`): 51 rows, all active. The id equals the slug. Countries and cities or regions are mixed: `dubai`, `london` and `bali` sit beside `japan` and `france`. The names come from the rows themselves, for example "Türkiye" with country "Turkey".
- The `categories` field cannot tell destinations apart. Site 1 found 49 of 51 share the same four categories.
- `tag`, `highlights` and `best_time` are real, usable text.

**Activities** (`activities`): 589 active rows, each tied to a destination slug through `destination_id`.
- **Text:** `name` often carries a subtitle and an entry note, as in "Dubrovnik City Walls — … (Ticketed Entry)". `description` is structured text with headings: intro, WHAT'S INCLUDED, WHO IT'S FOR, WHAT YOU'LL ACTUALLY DO, REQUIREMENTS & RULES, GOOD TO KNOW and TL;DR.
- **Cleanup needed:**
  - 183 descriptions contain stray `:contentReference[oaicite:N]{index=N}` citation artefacts.
  - Some contain literal `\n` sequences or markdown `**bold**`.
  - 196 carry a `- Location:` line.
- **Prices:** 229 prices are `0.00`.
- **Ranking:** `review_count` is 0 for 588 of 589 rows, so there is no popularity signal.
- **No taxonomy:** there is no category field. "Culture / Nature / Food" cannot be derived honestly, so the stage shows experiences without category labels.
- **Data quirk:** `china` includes Hong Kong attractions such as Victoria Peak and Disneyland. They are shown as the data has them.

**Trip requests:** these are the production columns, taken from AtlasDore `db/schema.ts`. Every column is NOT NULL.

| Column | Type | Values offered by the existing builder and read by the admin |
|---|---|---|
| origin | varchar 160 | 12 suggested cities; free text accepted |
| destination | varchar 160 | a label such as "Bali, Indonesia" |
| nationality | varchar 120 | Indian, NRI, South Asian, American, Other |
| start_date, end_date | date | |
| adults, kids | int, default 1 and 0 | |
| airline_preference | varchar 120 | Any, IndiGo, Air India, Emirates, Qatar Airways, Vistara |
| hotel_preference | varchar 120 | 3 Star, 4 Star, 5 Star |
| flight_class | varchar 60 | Economy, Business, First |
| visa_status | varchar 60 | Available, N/A |
| passenger_name, email, phone_country_code (8), phone_number (32) | varchar | |
| status | enum | new, contacted, quoted, closed, archived (default new) |

Activities link through `trip_request_activities(trip_request_id, activity_id)`. That table is unique per pair and cascades on delete.

**Existing intake behaviour.** The AtlasDore endpoint only checks that required fields are truthy. It does not validate dates, email or vocabulary. Unknown activity ids are dropped silently, and nothing guards against duplicates. Its errors are `400 {error: "Missing required field: x"}` and `500 {error}`.

## Usable imagery

- **Destination images in the catalogue:**
  - 35 point at `atlasdore.com/countries/*` and 16 at Cloudinary.
  - Most are 275–540 px thumbnails; France is 300×168. Hungary's is a 4.6 MB original.
  - None has a licence record.
  - These cannot serve a full-viewport reveal.
- **Activity images:**
  - All 589 are on Cloudinary, which resizes them and sends `Access-Control-Allow-Origin: *`, so they can be WebGL textures.
  - Sizes: 257 are at least 1000 px wide and 291 are under 700 px.
  - They are bright tourist photographs with no licence record. They are the business's own catalogue images, already published on atlasdore.com.
- **Licensed photographs:**
  - Site 1 assembled a provenance-recorded set from Unsplash and Pexels for the same company.
  - Site 2 uses 22 of them, one per destination, preferring the alternate frames Site 1 holds in reserve. Records are in `assets/source/PROVENANCE.md`.

## Integration path

**Where submissions go.** Site 2's Worker writes directly to the same `trip_requests` and `trip_request_activities` tables through `@neondatabase/serverless`, with `DATABASE_URL` as a Worker secret. This is the connection pattern Site 1 and AtlasDore already use. No Hyperdrive is configured anywhere, and there was no concrete problem it would solve. Because the tables are shared, enquiries appear in the existing AtlasDore admin without any change to it.

**Why not proxy.** Proxying to the AtlasDore endpoint was rejected. Site 2 would depend on a Vercel deployment and would inherit its missing validation.

**Access.** The travel-dreams Neon project is not reachable from this workstation's Neon account. Using AtlasDore's stored production credential was not considered; Site 1's session was refused that too. Instead:
- **Catalogue:** a read-only snapshot was taken through AtlasDore's own public GET endpoints (`scripts/snapshot-catalogue.mjs`). It has the same ids as production.
- **Intake verification:** an isolated Neon project, `site2-intake-test`, has the production DDL reproduced from the Drizzle schema (enum, NOT NULLs, foreign keys, unique indexes) and a seeded copy of the catalogue.

## Gaps between the design and the schema, and the decisions taken

1. **One destination per request.** The design keeps one destination per brief. Multiple destinations are not offered.
2. **No category taxonomy.** The stage shows at most three real experiences with no invented category labels. The catalogue's own order is used: records with a photograph large enough to show well, then by name, because the catalogue has no ranking.
3. **`destination` stores a label.** Site 2 sends the slug; the server looks up the canonical record and stores "Name, Country". This matches AtlasDore's builder labels, so the admin reads it unchanged.
4. **Vocabulary.** Site 2 offers exactly the existing values, with three explicit deviations:
   - **Vistara is dropped.** It merged into Air India in November 2024.
   - **"Other" nationality** can carry the visitor's own wording, stored as `Other (Canadian)`. It still reads naturally in the admin's text field.
   - **No hotel "no preference".** The contract has no such value, so none is offered. Airline "Any" is shown as "No preference", which the contract does represent.
5. **`visa_status` is ambiguous.** It holds only `Available` or `N/A`. Site 2 asks "Do you hold a visa for X?" and maps "I don't hold one yet, or I'm not sure if I need one" to `N/A`. It never infers eligibility from nationality. The answer is cleared if the destination changes, because it was about the old place.
6. **No fields without a home.** There is no column for budget, flexible dates, special requests or children's ages, so none is collected.
7. **No idempotency column.** Duplicate protection uses three layers, without changing the schema:
   - the client disables the send button while a request is in flight;
   - the server returns the existing request when the same email, destination and dates arrive within 15 minutes;
   - the request and its activity links go in as a single statement.
8. **No rate limiting.** Neither intake has any; Site 2 adds none yet. See the limitations in `docs/02-implementation.md`.
9. **Brand.** No brand exists for Site 2. A one-place label, "Site Two", follows Site 1's convention (`src/config/brand.ts`).
