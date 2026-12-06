// node tests/sheet.mjs <out.jpg> <cols> <cellWidth> <file|dir:pattern>...
// Tiles screenshots with their file names, for inspection and for before/after boards.
import sharp from 'sharp';
import { readdirSync, existsSync } from 'node:fs';
const [, , OUT, COLS = '3', CW = '600', ...inputs] = process.argv;
const cols = +COLS, cw = +CW, labelH = 26, pad = 10;
const files = inputs.flatMap((s) => {
  if (s.includes(':')) { const [dir, pat] = s.split(':'); const re = new RegExp(pat); return readdirSync(dir).filter((f) => re.test(f)).sort().map((f) => `${dir}/${f}`); }
  return existsSync(s) ? [s] : [];
});
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
const tiles = [];
for (const f of files) {
  const m = await sharp(f).metadata();
  const h = Math.round((cw * m.height) / m.width);
  tiles.push({ buf: await sharp(f).resize(cw, h).toBuffer(), h, name: f.split('/').slice(-2).join('/') });
}
const rows = [];
for (let i = 0; i < tiles.length; i += cols) rows.push(tiles.slice(i, i + cols));
const parts = []; let y = pad;
for (const r of rows) {
  const rh = Math.max(...r.map((t) => t.h));
  r.forEach((t, i) => {
    const x = pad + i * (cw + pad);
    parts.push({ input: Buffer.from(`<svg width="${cw}" height="${labelH}"><text x="2" y="18" font-family="Helvetica" font-size="15" fill="#b00">${esc(t.name)}</text></svg>`), left: x, top: y });
    parts.push({ input: t.buf, left: x, top: y + labelH });
  });
  y += rh + labelH + pad;
}
await sharp({ create: { width: cols * (cw + pad) + pad, height: y, channels: 3, background: '#ddd' } }).composite(parts).jpeg({ quality: 80 }).toFile(OUT);
console.log('wrote', OUT, files.length);
