import { seed, seedDraft, seedContact } from './seed.mjs';
export default async ({ page, shot, wait, BASE }) => {
  await seed(page, BASE, seedDraft(), seedContact(`site2-failure-${Date.now()}@example.com`));
  await page.goto(BASE + '/?d=japan&q=review#journey', { waitUntil: 'networkidle' });
  await wait(2000);
  await shot('review');
  // 1. server error
  await page.route('**/api/trip-requests', (r) => r.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ ok: false, message: 'We couldn’t save your request just now. Your answers are still here; please try again.' }) }));
  await page.click('.btn--send'); await wait(700);
  await shot('server-error');
  // 2. network drop
  await page.unroute('**/api/trip-requests');
  await page.route('**/api/trip-requests', (r) => r.abort('connectionreset'));
  await page.click('.btn--send'); await wait(700);
  await shot('network-error');
  // 3. an experience withdrawn between selection and sending (server 409)
  await page.unroute('**/api/trip-requests');
  await page.route('**/api/trip-requests', (r) => r.fulfill({ status: 409, contentType: 'application/json', body: JSON.stringify({ ok: false, message: 'gone', unavailable: ['3fdbda9a-a31c-4c81-a903-f82390ff0871'] }) }));
  await page.click('.btn--send'); await wait(700);
  await shot('withdrawn');
  const kept = await page.evaluate(() => [JSON.parse(localStorage.getItem('site2.trip.v1')).origin, JSON.parse(sessionStorage.getItem('site2.contact.v1')).email]);
  console.error('answers kept after failures:', JSON.stringify(kept));
  // 4. duplicate clicks: a slow server, three rapid clicks, then the real response
  await page.unroute('**/api/trip-requests');
  let posts = 0;
  await page.route('**/api/trip-requests', async (r) => { posts++; await new Promise((res) => setTimeout(res, 1500)); await r.continue(); });
  await page.click('.btn--send'); await page.click('.btn--send', { force: true, timeout: 1000 }).catch(() => {}); await page.click('.btn--send', { force: true, timeout: 1000 }).catch(() => {});
  await wait(300); await shot('sending');
  await page.waitForSelector('#done-title', { timeout: 20000 }); await wait(900);
  await shot('done');
  console.error('POSTs sent for three clicks:', posts, '| reference', await page.textContent('.done-ref'));
};
