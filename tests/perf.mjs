// Load metrics and transition smoothness against a served build.
// Simulated slow phone: 390x844, CPU throttled 4x, network ~1.6 Mbps / 150 ms RTT (CDP). This is an emulation,
// not a real device. Usage: BASE=http://127.0.0.1:4330 node tests/perf.mjs
import { chromium } from 'playwright';
const BASE = process.env.BASE ?? 'http://127.0.0.1:4330';
const browser = await chromium.launch({ channel: 'chromium', args: ['--enable-gpu', '--use-angle=metal', '--ignore-gpu-blocklist'] });
const out = [];
for (const prof of [
  { name: 'desktop', vp: { width: 1440, height: 900 }, cpu: 1, net: null, dsf: 1 },
  { name: 'slow phone (emulated)', vp: { width: 390, height: 844 }, cpu: 4, net: { latency: 150, downloadThroughput: 200_000, uploadThroughput: 90_000 }, dsf: 2 },
]) {
  const ctx = await browser.newContext({ viewport: prof.vp, deviceScaleFactor: prof.dsf, isMobile: prof.name !== 'desktop', hasTouch: prof.name !== 'desktop' });
  const page = await ctx.newPage();
  const cdp = await ctx.newCDPSession(page);
  await cdp.send('Network.enable');
  await cdp.send('Network.setCacheDisabled', { cacheDisabled: true });
  if (prof.net) await cdp.send('Network.emulateNetworkConditions', { offline: false, ...prof.net });
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: prof.cpu });
  await page.addInitScript(() => {
    window.__m = { cls: 0, lcp: 0, lcpEl: '' };
    new PerformanceObserver((l) => { for (const e of l.getEntries()) if (!e.hadRecentInput) window.__m.cls += e.value; }).observe({ type: 'layout-shift', buffered: true });
    new PerformanceObserver((l) => { const e = l.getEntries().at(-1); window.__m.lcp = e.startTime; window.__m.lcpEl = e.element?.className || e.element?.tagName; }).observe({ type: 'largest-contentful-paint', buffered: true });
  });
  await page.goto(BASE + '/', { waitUntil: 'load' });
  await page.waitForTimeout(2500);
  const nav = await page.evaluate(() => { const n = performance.getEntriesByType('navigation')[0]; const fcp = performance.getEntriesByName('first-contentful-paint')[0]; return { ttfb: Math.round(n.responseStart), fcp: Math.round(fcp?.startTime ?? 0), load: Math.round(n.loadEventEnd), lcp: Math.round(window.__m.lcp), lcpEl: window.__m.lcpEl, cls: +window.__m.cls.toFixed(3), js: performance.getEntriesByType('resource').filter((r) => r.initiatorType === 'script').reduce((a, r) => a + r.transferSize, 0), transferred: performance.getEntriesByType('resource').reduce((a, r) => a + r.transferSize, 0) + n.transferSize }; });
  // transition smoothness: frames during hero -> destination (image fetched on intent, like a visitor typing)
  await page.click('#ask-input'); await page.keyboard.type('Japan', { delay: 80 }); await page.waitForTimeout(600);
  const frames = await page.evaluate(async () => {
    const t = []; let last = performance.now(), run = true;
    const tick = (now) => { t.push(now - last); last = now; if (run) requestAnimationFrame(tick); };
    requestAnimationFrame(tick);
    document.querySelector('#ask-input').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    await new Promise((r) => setTimeout(r, 3500)); run = false;
    const s = t.slice(1).sort((a, b) => a - b);
    return { frames: s.length, p50: +s[s.length >> 1].toFixed(1), p95: +s[Math.floor(s.length * 0.95)].toFixed(1), over33: s.filter((x) => x > 33.4).length, worst: +s.at(-1).toFixed(0) };
  });
  out.push({ profile: prof.name, ...nav, transition: frames });
  await ctx.close();
}
console.log(JSON.stringify(out, null, 1));
await browser.close();
