// Small driver for visual checks: node tests/shoot.mjs <scenario> [viewport=desktop|laptop|tablet|phone] [reduced]
import { chromium, firefox, webkit } from 'playwright';
const [, , scenario = 'home', vpName = 'desktop', flag = ''] = process.argv;
const VP = { desktop: [1440, 900], wide: [1920, 1080], laptop: [1280, 720], tablet: [820, 1180], phone: [390, 844] }[vpName];
const BASE = process.env.BASE ?? 'http://127.0.0.1:4322';
const engine = { chromium, firefox, webkit }[process.env.BROWSER ?? 'chromium'];
// NOWEBGL=1: the browser has no WebGL at all, so the stage uses its static (CSS) rendering path
const glArgs = process.env.NOWEBGL ? ['--disable-webgl', '--disable-webgl2', '--disable-3d-apis'] : ['--enable-gpu', '--use-angle=metal', '--ignore-gpu-blocklist'];
const browser = await engine.launch(process.env.BROWSER && process.env.BROWSER !== 'chromium' ? {} : { channel: 'chromium', args: glArgs });
const ctx = await browser.newContext({ viewport: { width: VP[0], height: VP[1] }, deviceScaleFactor: vpName === 'phone' ? 2 : 1, reducedMotion: flag === 'reduced' ? 'reduce' : 'no-preference', hasTouch: vpName === 'phone', recordVideo: process.env.VIDEO ? { dir: 'artifacts/video', size: { width: VP[0], height: VP[1] } } : undefined, isMobile: vpName === 'phone' && (process.env.BROWSER ?? 'chromium') === 'chromium' });
const page = await ctx.newPage();
const t0 = Date.now();
const marks = {};
const mark = (k) => { marks[k] = +((Date.now() - t0) / 1000).toFixed(2); };
const errors = [];
page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') errors.push(m.type() + ': ' + m.text().slice(0, 300)); });
const tag = `${scenario}-${vpName}${flag ? '-' + flag : ''}${process.env.BROWSER ? '-' + process.env.BROWSER : ''}${process.env.NOWEBGL ? '-nowebgl' : ''}`;
let n = 0;
const shot = async (label, opts = {}) => { await page.screenshot({ path: `artifacts/shots/${tag}-${String(++n).padStart(2, '0')}-${label}.jpg`, quality: 72, ...opts }); };
const wait = (ms) => page.waitForTimeout(ms);
const api = { page, shot, wait, ctx, BASE, vpName, mark };
const mod = await import(`./scenarios/${scenario}.mjs`);
try { await mod.default(api); } catch (e) { errors.push('SCENARIO FAILED: ' + e.message.split('\n')[0]); await shot('failure'); }
(await import('node:fs')).writeFileSync(`artifacts/video/${tag}.marks.json`, JSON.stringify(marks));
console.log(JSON.stringify({ tag, shots: n, marks, errors: errors.filter((e) => !/\[vite\]|Download the|DevTools/.test(e)) }, null, 1));
const vid = page.video(); await ctx.close(); if (vid) { const { renameSync } = await import('node:fs'); const p = await vid.path(); renameSync(p, `artifacts/video/${tag}.webm`); console.log('video', `artifacts/video/${tag}.webm`); }
await browser.close();
