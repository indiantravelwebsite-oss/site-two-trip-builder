// Responsive variants of the licensed source photographs (assets/source) into public/img/<file>/.
// Landscape: w960/w1600/w2400 (cover crops are done in CSS/WebGL around the focal point).
// Portrait 4:5 for phones and the index: p720/p1080, cropped around the focal point.
// Writes src/data/image-manifest.json. Usage: node scripts/images.mjs [file ...]
import sharp from 'sharp';
import { mkdirSync, existsSync, writeFileSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
const photos = JSON.parse(readFileSync('src/data/photos.json', 'utf8'));
const MANIFEST = 'src/data/image-manifest.json';
const manifest = existsSync(MANIFEST) ? JSON.parse(readFileSync(MANIFEST, 'utf8')) : {};
const only = process.argv.slice(2);
for (const [slug, p] of Object.entries(photos)) {
  if (only.length && !only.includes(p.file)) continue;
  const input = sharp(join('assets/source', p.file + '.jpg')).rotate();
  const { width, height } = await input.metadata();
  const dir = join('public/img', p.file); mkdirSync(dir, { recursive: true });
  const land = [];
  for (const w of [960, 1600, 2400]) {
    if (w > width) continue;
    land.push(w);
    const pipe = input.clone().resize({ width: w });
    await pipe.clone().avif({ quality: 50, effort: 4 }).toFile(join(dir, `w${w}.avif`));
    await pipe.clone().webp({ quality: 72 }).toFile(join(dir, `w${w}.webp`));
    await pipe.clone().jpeg({ quality: 76, mozjpeg: true, progressive: true }).toFile(join(dir, `w${w}.jpg`));
  }
  // 4:5 portrait crop around the focal point
  const [fx, fy] = p.focal;
  let cw = Math.min(width, Math.round(height * 0.8)), ch = Math.round(cw / 0.8);
  if (ch > height) { ch = height; cw = Math.round(ch * 0.8); }
  const left = Math.max(0, Math.min(width - cw, Math.round(fx * width - cw / 2)));
  const top = Math.max(0, Math.min(height - ch, Math.round(fy * height - ch / 2)));
  const port = [];
  for (const w of [720, 1080]) {
    if (w > cw) continue;
    port.push(w);
    const pipe = input.clone().extract({ left, top, width: cw, height: ch }).resize({ width: w });
    await pipe.clone().avif({ quality: 50, effort: 4 }).toFile(join(dir, `p${w}.avif`));
    await pipe.clone().webp({ quality: 72 }).toFile(join(dir, `p${w}.webp`));
    await pipe.clone().jpeg({ quality: 76, mozjpeg: true, progressive: true }).toFile(join(dir, `p${w}.jpg`));
  }
  // average colour, used as the paper-toned placeholder behind the image
  const { dominant } = await input.clone().resize(32).stats();
  manifest[p.file] = { slug, width, height, landscape: land, portrait: port, tone: `rgb(${dominant.r},${dominant.g},${dominant.b})` };
  process.stdout.write(p.file + ' ');
}
writeFileSync(MANIFEST, JSON.stringify(manifest, null, 1));
console.log('\ndone');
