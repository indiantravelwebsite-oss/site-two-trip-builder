// Read-only snapshot of the live catalogue through the AtlasDore app's public GET endpoints
// (the deployed Next.js app that reads the travel-dreams Neon database). Writes nothing anywhere
// except src/data/*.snapshot.json. Run: node scripts/snapshot-catalogue.mjs
import { writeFileSync } from 'node:fs';
const BASE = process.env.CATALOGUE_BASE ?? 'https://traveldreamss.vercel.app';
const get = async (p) => {
  const r = await fetch(BASE + p, { headers: { 'user-agent': 'site2-catalogue-snapshot' } });
  if (!r.ok) throw new Error(`${p} ${r.status}`);
  return r.json();
};
const toSnake = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k.replace(/[A-Z]/g, (c) => '_' + c.toLowerCase()), v]));
const { destinations } = await get('/api/destinations');
const dest = destinations.map(toSnake).map(({ created_at, updated_at, ...d }) => d);
const acts = [];
for (const d of dest) {
  const { activities } = await get(`/api/activities?destinationId=${encodeURIComponent(d.slug)}&limit=48`);
  for (const a of activities) { const { created_at, updated_at, ...rest } = toSnake(a); acts.push(rest); }
  process.stdout.write(`${d.slug}:${activities.length} `);
}
writeFileSync('src/data/destinations.snapshot.json', JSON.stringify(dest, null, 1));
writeFileSync('src/data/activities.snapshot.json', JSON.stringify(acts, null, 1));
writeFileSync('src/data/snapshot.meta.json', JSON.stringify({ source: BASE, fetchedAt: new Date().toISOString(), destinations: dest.length, activities: acts.length }, null, 1));
console.log(`\n${dest.length} destinations, ${acts.length} activities`);
