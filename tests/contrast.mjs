// Contrast over the actual photograph: for each line of text in the settled destination composition, the
// text is hidden, the page is captured, and the darkest background pixels under that line (5th percentile
// luminance) are compared with the text colour (WCAG 2 contrast ratio). Small text needs 4.5:1; the
// destination name (large) needs 3:1. Usage: BASE=... node tests/contrast.mjs [desktop|laptop|phone]
import { chromium } from 'playwright';
import sharp from 'sharp';
const BASE = process.env.BASE ?? 'http://127.0.0.1:4322';
const vpName = process.argv[2] ?? 'desktop';
const VP = { desktop: [1440, 900], laptop: [1280, 720], wide: [1920, 1080], phone: [390, 844], tablet: [820, 1180] }[vpName];
const PLACES = (process.env.PLACES ?? 'japan,switzerland,dubai,india,morocco,united-states,turkey,new-zealand').split(',');
// NOWEBGL=1 measures the static (CSS) rendering path, which the shader's zones do not protect
const browser = await chromium.launch({ channel: 'chromium', args: process.env.NOWEBGL ? ['--disable-webgl', '--disable-webgl2', '--disable-3d-apis'] : ['--enable-gpu', '--use-angle=metal', '--ignore-gpu-blocklist'] });
const ctx = await browser.newContext({ viewport: { width: VP[0], height: VP[1] }, deviceScaleFactor: 1 });
const page = await ctx.newPage();
const lum = (r, g, b) => { const f = (c) => { c /= 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
const SEL = ['.place-title-inner', '.place-sub', '.branch-title', '.branch-loc', '.branch-more', '.place-secondary .btn--text, .place-more, .place-change', '.place-credit', '.place-credit span'];
const rows = [];
for (const slug of PLACES) {
  await page.goto(`${BASE}/?d=${slug}#journey`, { waitUntil: 'networkidle' });
  await page.waitForTimeout(4200);
  const items = await page.evaluate((SEL) => {
    const out = [];
    for (const sel of SEL) for (const el of document.querySelectorAll(sel)) {
      if (el.closest('.stage-ghost') || !el.getClientRects().length) continue;
      const r = document.createRange(); r.selectNodeContents(el);
      // clipped to the element's own box: line-clamped text reports rects for its hidden lines too
      const eb = el.getBoundingClientRect();
      const rects = [...r.getClientRects()].filter((x) => x.width > 4 && x.height > 4 && x.top >= 0 && x.bottom <= innerHeight && x.top >= eb.top - 1 && x.bottom <= eb.bottom + 1);
      const cs = getComputedStyle(el);
      const m = cs.color.match(/[\d.]+/g).map(Number);
      const size = parseFloat(cs.fontSize);
      const large = size >= 24 || (size >= 18.66 && Number(cs.fontWeight) >= 700);
      for (const x of rects) out.push({ sel: sel.split(',')[0], text: el.textContent.trim().slice(0, 28), color: m.slice(0, 3), large, box: [Math.round(x.left), Math.round(x.top), Math.round(x.width), Math.round(x.height)] });
    }
    return out;
  }, SEL);
  await page.addStyleTag({ content: '.place *, .place-credit { color: transparent !important; text-decoration-color: transparent !important; } .paths { display: none !important; }' });
  await page.waitForTimeout(120);
  const png = await page.screenshot({ type: 'png' });
  const { data, info } = await sharp(png).raw().toBuffer({ resolveWithObject: true });
  for (const it of items) {
    const [x, y, w, h] = it.box;
    const ls = [];
    for (let j = y; j < y + h; j += 2) for (let i = x; i < x + w; i += 2) { const k = (j * info.width + i) * info.channels; ls.push(lum(data[k], data[k + 1], data[k + 2])); }
    ls.sort((a, b) => a - b);
    const bg = ls[Math.floor(ls.length * 0.05)] ?? 1;
    const fg = lum(...it.color);
    const ratio = (Math.max(bg, fg) + 0.05) / (Math.min(bg, fg) + 0.05);
    rows.push({ place: slug, sel: it.sel, text: it.text, ratio: +ratio.toFixed(2), need: it.large ? 3 : 4.5 });
  }
}
const worst = new Map();
for (const r of rows) { const k = `${r.place} ${r.sel}`; if (!worst.has(k) || worst.get(k).ratio > r.ratio) worst.set(k, r); }
const fails = rows.filter((r) => r.ratio < r.need);
console.log(JSON.stringify({ base: BASE, viewport: vpName, webgl: !process.env.NOWEBGL, lines: rows.length, failing: fails.length, minRatio: Math.min(...rows.map((r) => r.ratio)), worstPerElement: [...worst.values()].sort((a, b) => a.ratio - b.ratio).slice(0, 12), failures: fails.slice(0, 20) }, null, 1));
await browser.close();
