// Lab interaction responsiveness: Event Timing (input -> next paint) for each journey action, long animation
// frames (LoAF) and rAF frame gaps during the two major scenes. Chromium only; CPU throttling via CDP.
// These are LAB numbers on this workstation, not field INP. Usage: BASE=... CPU=4 node tests/perf-interact.mjs
import { chromium } from 'playwright';
const BASE = process.env.BASE ?? 'http://127.0.0.1:4330';
const CPU = +(process.env.CPU ?? 4);
const VP = process.env.VP === 'phone' ? { width: 390, height: 844, dsf: 2, mobile: true } : { width: 1440, height: 900, dsf: 1, mobile: false };
const browser = await chromium.launch({ channel: 'chromium', args: ['--enable-gpu', '--use-angle=metal', '--ignore-gpu-blocklist'] });
const ctx = await browser.newContext({ viewport: { width: VP.width, height: VP.height }, deviceScaleFactor: VP.dsf, isMobile: VP.mobile, hasTouch: VP.mobile });
const page = await ctx.newPage();
await page.addInitScript(() => {
  window.__ev = []; window.__loaf = [];
  new PerformanceObserver((l) => { for (const e of l.getEntries()) if (e.interactionId) window.__ev.push({ name: e.name, d: e.duration, t: e.startTime, proc: e.processingEnd - e.processingStart, delay: e.processingStart - e.startTime }); }).observe({ type: 'event', durationThreshold: 16, buffered: true });
  try { new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__loaf.push({ t: e.startTime, d: e.duration, block: e.blockingDuration }); }).observe({ type: 'long-animation-frame', buffered: true }); } catch {}
});
await page.goto(BASE + '/', { waitUntil: 'networkidle' });
await page.evaluate(() => { localStorage.clear(); sessionStorage.clear(); });
await page.reload({ waitUntil: 'networkidle' });
const cdp = await ctx.newCDPSession(page);
await cdp.send('Emulation.setCPUThrottlingRate', { rate: CPU });
const results = [];
const frameWatch = () => page.evaluate(() => { window.__fr = []; let last = performance.now(); window.__frRun = true; const tick = (n) => { window.__fr.push(n - last); last = n; if (window.__frRun) requestAnimationFrame(tick); }; requestAnimationFrame(tick); });
const frameStop = () => page.evaluate(() => { window.__frRun = false; const s = window.__fr.slice(1).sort((a, b) => a - b); return { frames: s.length, p50: +s[s.length >> 1].toFixed(1), p95: +s[Math.floor(s.length * 0.95)].toFixed(1), over33: s.filter((x) => x > 33.4).length, over50: s.filter((x) => x > 50).length, worst: Math.round(s.at(-1)) }; });
async function act(label, fn, settle = 700) {
  const before = await page.evaluate(() => [window.__ev.length, window.__loaf.length]);
  await fn();
  await page.waitForTimeout(settle);
  const [ev, loaf] = await page.evaluate(([a, b]) => [window.__ev.slice(a), window.__loaf.slice(b)], before);
  const worst = ev.reduce((m, e) => Math.max(m, e.d), 0);
  results.push({ action: label, inputToPaintMs: Math.round(worst), events: ev.length, longFrames: loaf.length, worstLongFrameMs: Math.round(loaf.reduce((m, e) => Math.max(m, e.d), 0)) });
}
const tapOrClick = (sel) => (VP.mobile ? page.tap(sel) : page.click(sel));
await page.click('#ask-input');
await act('type "Japan" (per key)', () => page.keyboard.type('Japan', { delay: 120 }), 500);
// the watcher settles first, so the frames around the input itself are counted (not lost in its first sample)
await frameWatch(); await page.waitForTimeout(250);
await act('Enter: destination scene', () => page.keyboard.press('Enter'), 3200);
const reveal = await frameStop();
await act('add experience', () => tapOrClick('.branch .pick >> nth=0'), 500);
await act('remove experience', () => tapOrClick('.branch .pick >> nth=0'), 500);
await act('add experience again', () => tapOrClick('.branch .pick >> nth=1'), 500);
await act('open detail', () => tapOrClick('.branch-open >> nth=0'), 700);
await act('Escape detail', () => page.keyboard.press('Escape'), 700);
await frameWatch(); await page.waitForTimeout(250);
await act('Build my trip: builder scene', () => tapOrClick('.place-build'), 1600);
const build = await frameStop();
await act('choose departure city', () => tapOrClick('.chip:has-text("Mumbai")'), 500);
await act('Continue (step change)', () => tapOrClick('.q-form button[type=submit]'), 800);
const d = (n) => { const x = new Date(); x.setDate(x.getDate() + n); return x.toISOString().slice(0, 10); };
await page.fill('#start-date', d(60)); await page.fill('#end-date', d(70)); await page.dispatchEvent('#end-date', 'change');
await act('Continue (dates)', () => tapOrClick('.q-form button[type=submit]'), 800);
await act('stepper +', () => tapOrClick('button[aria-label="More adults"]'), 400);
await act('Continue (party)', () => tapOrClick('.q-form button[type=submit]'), 800);
await act('choose cabin', () => tapOrClick('.choice:has-text("Business")'), 400);
await act('Back', () => tapOrClick('.q-actions .btn--text'), 800);
const all = await page.evaluate(() => window.__ev.map((e) => e.d).sort((a, b) => a - b));
const p75 = all.length ? Math.round(all[Math.floor(all.length * 0.75)]) : 0;
console.log(JSON.stringify({ base: BASE, cpu: CPU, viewport: VP, actions: results, interactionsMeasured: all.length, p75InputToPaintMs: p75, maxInputToPaintMs: Math.round(all.at(-1) ?? 0), revealFrames: reveal, builderFrames: build }, null, 1));
await browser.close();
