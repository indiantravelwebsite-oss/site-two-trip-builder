// Seeds an ISOLATED test database with the catalogue snapshot (same ids as production).
// Refuses to run unless INTAKE_ENV=test is set in .dev.vars, so it cannot be pointed at production by accident.
import { readFileSync } from 'node:fs';
import { neon } from '@neondatabase/serverless';
const vars = Object.fromEntries(readFileSync('.dev.vars', 'utf8').split('\n').filter((l) => /^[A-Z_]+=/.test(l)).map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1)]));
if (vars.INTAKE_ENV !== 'test') throw new Error('Refusing: INTAKE_ENV is not "test"');
const sql = neon(vars.DATABASE_URL);
const dest = JSON.parse(readFileSync('src/data/destinations.snapshot.json', 'utf8'));
const acts = JSON.parse(readFileSync('src/data/activities.snapshot.json', 'utf8'));
for (const d of dest) {
  await sql`insert into destinations (id, slug, name, country, tag, tagline, description, image_url, highlights, best_time, currency, language, categories, category_blocks, personas, is_active)
    values (${d.id}, ${d.slug}, ${d.name}, ${d.country}, ${d.tag}, ${d.tagline}, ${d.description}, ${d.image_url}, ${JSON.stringify(d.highlights)}::jsonb, ${d.best_time}, ${d.currency}, ${d.language}, ${JSON.stringify(d.categories)}::jsonb, ${JSON.stringify(d.category_blocks)}::jsonb, ${JSON.stringify(d.personas)}::jsonb, ${d.is_active})
    on conflict (id) do nothing`;
}
for (const a of acts) {
  await sql`insert into activities (id, destination_id, name, description, price, currency, review_count, image_url, is_active)
    values (${a.id}, ${a.destination_id}, ${a.name}, ${a.description}, ${a.price}, ${a.currency}, ${a.review_count}, ${a.image_url}, ${a.is_active})
    on conflict (id) do nothing`;
}
const [c] = await sql`select (select count(*) from destinations)::int d, (select count(*) from activities)::int a`;
console.log('test db catalogue', c);
