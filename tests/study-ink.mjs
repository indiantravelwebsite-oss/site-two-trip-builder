// Captures start/middle/settled frames of both ink studies (desktop + phone) and measures frame timing
// of the real 1.9 s reveal with and without 4x CPU throttling. Usage: BASE=http://127.0.0.1:4322 node tests/study-ink.mjs
import { chromium } from 'playwright';
const BASE = process.env.BASE ?? 'http://127.0.0.1:4322';
const SLUG = process.env.SLUG ?? 'japan';
const OUT = 'artifacts/studies';
const browser = await chromium.launch({ channel: 'chromium', args: ['--enable-gpu', '--use-angle=metal', '--ignore-gpu-blocklist'] });
const results = [];
for (const [name, vp] of [['desktop', { width: 1440, height: 900 }], ['phone', { width: 390, height: 844 }]]) {
  for (const r of ['a', 'b']) {
    const ctx = await browser.newContext({ viewport: vp, deviceScaleFactor: name === 'phone' ? 3 : 2 });
    const page = await ctx.newPage();
    await page.goto(`${BASE}/studies/ink?r=${r}&slug=${SLUG}`);
    await page.waitForFunction(() => window.__ink?.ready, null, { timeout: 60000 });
    await page.evaluate(() => document.fonts.ready);
    const gpu = await page.evaluate(() => { const g = document.createElement('canvas').getContext('webgl'); const e = g?.getExtension('WEBGL_debug_renderer_info'); return e ? g.getParameter(e.UNMASKED_RENDERER_WEBGL) : 'n/a'; });
    for (const p of [0.12, 0.4, 1]) {
      await page.evaluate((p) => window.__ink.seek(p), p);
      await page.waitForTimeout(150);
      await page.screenshot({ path: `${OUT}/${r}-${name}-${String(Math.round(p * 100)).padStart(3, '0')}.jpg`, quality: 80 });
    }
    for (const cpu of [1, 4]) {
      const cdp = await ctx.newCDPSession(page);
      await cdp.send('Emulation.setCPUThrottlingRate', { rate: cpu });
      await page.evaluate(() => window.__ink.seek(0));
      const t = await page.evaluate(async () => {
        const times = []; let run = true; let last = performance.now();
        const tick = (now) => { times.push(now - last); last = now; if (run) requestAnimationFrame(tick); };
        requestAnimationFrame(tick);
        const t0 = performance.now(); await window.__ink.play(); const dur = performance.now() - t0; run = false;
        const s = times.slice(1).sort((a, b) => a - b);
        return { dur: Math.round(dur), frames: s.length, p50: +s[s.length >> 1].toFixed(1), p95: +s[Math.floor(s.length * 0.95)].toFixed(1), long: s.filter((x) => x > 25).length };
      });
      results.push({ study: r, viewport: name, cpu, gpu: gpu.slice(0, 60), ...t });
      await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
    }
    await ctx.close();
  }
}
console.table(results);
await browser.close();
