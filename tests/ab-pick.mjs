// A/B of one interaction: add/remove an experience in the destination scene, 12 presses per build,
// builds alternated, CPU 4x. Prints median and p90 input-to-next-paint (Event Timing). Lab only.
import { chromium } from 'playwright';
const builds = { before: 'http://127.0.0.1:4332', after: 'http://127.0.0.1:4331' };
const res = { before: [], after: [] };
const b = await chromium.launch({ channel: 'chromium', args: ['--enable-gpu', '--use-angle=metal', '--ignore-gpu-blocklist'] });
for (let round = 0; round < 3; round++) for (const [k, base] of Object.entries(builds)) {
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } });
  const p = await ctx.newPage();
  await p.addInitScript(() => { window.__ev = []; new PerformanceObserver((l) => { for (const e of l.getEntries()) if (e.interactionId && e.name === 'pointerup' || e.name === 'click') window.__ev.push(e.duration); }).observe({ type: 'event', durationThreshold: 16, buffered: true }); });
  await p.goto(base + '/?d=japan#journey', { waitUntil: 'networkidle' }); await p.waitForTimeout(3500);
  const cdp = await ctx.newCDPSession(p); await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  await p.evaluate(() => (window.__ev = []));
  for (let i = 0; i < 4; i++) { await p.locator('.branch .pick').nth(i % 3).click(); await p.waitForTimeout(700); }
  res[k].push(...(await p.evaluate(() => window.__ev)));
  await ctx.close();
}
const stat = (a) => { a = [...a].sort((x, y) => x - y); return { n: a.length, median: a[a.length >> 1], p90: a[Math.floor(a.length * 0.9)] }; };
console.log(JSON.stringify({ before: stat(res.before), after: stat(res.after) }));
await b.close();
