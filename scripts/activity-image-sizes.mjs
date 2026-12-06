// Records the native pixel size of every activity image (Cloudinary fl_getinfo, read-only).
import { readFileSync, writeFileSync } from 'node:fs';
const acts = JSON.parse(readFileSync('src/data/activities.snapshot.json', 'utf8'));
const out = {};
const q = [...acts];
await Promise.all(Array.from({ length: 12 }, async () => {
  while (q.length) {
    const a = q.pop();
    try {
      const r = await fetch(a.image_url.replace('/upload/', '/upload/fl_getinfo/'));
      const j = await r.json();
      out[a.id] = [j.input.width, j.input.height];
    } catch { out[a.id] = null; }
  }
}));
writeFileSync('src/data/activity-image-sizes.json', JSON.stringify(out));
const vals = Object.values(out).filter(Boolean);
console.log('measured', vals.length, 'failed', Object.values(out).filter((v) => !v).length);
console.log('>=1600w', vals.filter(([w]) => w >= 1600).length, '>=1000w', vals.filter(([w]) => w >= 1000).length, '<700w', vals.filter(([w]) => w < 700).length);
