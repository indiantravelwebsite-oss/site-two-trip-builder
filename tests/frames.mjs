// node tests/frames.mjs <video> <start> <count> <step> <out.jpg> [cols=4] [width=480]
// Extracts frames with ffmpeg and tiles them with a time label, for frame-by-frame inspection.
import { execFileSync } from 'node:child_process';
import sharp from 'sharp';
const [, , V, S, N, STEP, OUT, COLS = '4', W = '480'] = process.argv;
const w = +W, cols = +COLS, n = +N;
const tiles = [];
for (let i = 0; i < n; i++) {
  const t = +S + i * +STEP;
  const png = execFileSync('ffmpeg', ['-loglevel', 'error', '-ss', t.toFixed(3), '-i', V, '-frames:v', '1', '-vf', `scale=${w}:-1`, '-f', 'image2pipe', '-vcodec', 'png', '-'], { maxBuffer: 1 << 26 });
  const meta = await sharp(png).metadata();
  const label = Buffer.from(`<svg width="${w}" height="22"><rect width="74" height="20" fill="white" opacity=".85"/><text x="5" y="15" font-size="13" font-family="Helvetica" fill="#c00">${t.toFixed(2)}s</text></svg>`);
  tiles.push({ buf: await sharp(png).composite([{ input: label, left: 0, top: 0 }]).png().toBuffer(), h: meta.height });
}
const h = tiles[0].h, rows = Math.ceil(n / cols);
await sharp({ create: { width: cols * (w + 4), height: rows * (h + 4), channels: 3, background: '#fff' } })
  .composite(tiles.map((t, i) => ({ input: t.buf, left: (i % cols) * (w + 4), top: Math.floor(i / cols) * (h + 4) })))
  .jpeg({ quality: 80 }).toFile(OUT);
console.log('wrote', OUT);
