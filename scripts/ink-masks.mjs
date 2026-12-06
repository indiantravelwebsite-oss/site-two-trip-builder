// Pre-renders settled ink-blot alpha masks (same field as the WebGL shader: distance + two fbm octaves,
// soft noisy edge) for the no-WebGL fallback and for small image bands. Output: public/ink/*.png
import sharp from 'sharp';
const N = 256; const rnd = new Float32Array(N * N); let x = 1234567;
for (let i = 0; i < rnd.length; i++) { x = (Math.imul(x, 1103515245) + 12345) >>> 0; rnd[i] = (x >>> 24) / 255; }
const tex = (u, v) => { // bilinear, repeat
  u = ((u % N) + N) % N; v = ((v % N) + N) % N; const i = Math.floor(u), j = Math.floor(v), fu = u - i, fv = v - j;
  const g = (a, b) => rnd[(b % N) * N + (a % N)];
  return (g(i, j) * (1 - fu) + g(i + 1, j) * fu) * (1 - fv) + (g(i, j + 1) * (1 - fu) + g(i + 1, j + 1) * fu) * fv;
};
const n = (px, py) => { const i = Math.floor(px), j = Math.floor(py); let fx = px - i, fy = py - j;
  fx = fx * fx * fx * (fx * (fx * 6 - 15) + 10); fy = fy * fy * fy * (fy * (fy * 6 - 15) + 10); return tex(i + fx, j + fy); };
const fbm = (px, py) => { let s = 0, a = 0.5; for (let k = 0; k < 5; k++) { s += a * n(px, py); px = px * 2.03 + 17.1; py = py * 2.03 + 17.1; a *= 0.5; } return s; };
const smooth = (e0, e1, v) => { const t = Math.min(1, Math.max(0, (v - e0) / (e1 - e0))); return t * t * (3 - 2 * t); };
async function blot(name, W, H, reach, seed, ox = 0.5, oy = 0.5) {
  const out = Buffer.alloc(W * H); const m = Math.min(W, H); const aspect = W / H;
  for (let y = 0; y < H; y++) for (let xx = 0; xx < W; xx++) {
    const qx = (xx - ox * W) / m, qy = (y - oy * H) / m;
    const d = Math.hypot(qx * (aspect > 1 ? 0.78 : 1.05), qy * (aspect > 1 ? 1.18 : 0.82));
    const big = fbm(qx * 1.9 + seed, qy * 1.9 + seed), fine = fbm(qx * 6.5 + seed * 1.3 + 31.7, qy * 6.5 + seed * 1.3 + 31.7);
    const at = d + (big - 0.5) * 0.62 + (fine - 0.5) * 0.15; const soft = 0.035 + 0.05 * fine;
    const wet = 1 - smooth(reach - soft, reach + 0.008, at);
    const density = 0.76 + 0.36 * fbm(qx * 3.1 + seed * 2.7 + 11.3, qy * 3.1 + seed * 2.7 + 11.3);
    out[y * W + xx] = Math.round(255 * Math.min(1, wet * density));
  }
  // CSS mask-image reads the alpha channel: ink black, alpha = density
  const rgba = Buffer.alloc(W * H * 4); for (let i = 0; i < W * H; i++) rgba[i * 4 + 3] = out[i];
  await sharp(rgba, { raw: { width: W, height: H, channels: 4 } }).webp({ quality: 80, alphaQuality: 70 }).toFile(`public/ink/${name}.webp`);
}
await blot('stage-wide', 800, 500, 0.62, 3.2);
await blot('stage-tall', 400, 760, 0.62, 5.1, 0.5, 0.45);
await blot('band', 600, 260, 0.75, 7.7);
await blot('card', 400, 500, 0.7, 2.3);
console.log('ink masks written');
