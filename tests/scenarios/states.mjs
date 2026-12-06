// Settled states for a viewport: hero, place (after reveal), builder, review.
import { seed, seedDraft, seedContact } from './seed.mjs';
export default async ({ page, shot, wait, BASE }) => {
  await page.goto(BASE + '/', { waitUntil: 'networkidle' });
  await page.evaluate(() => { localStorage.clear(); sessionStorage.clear(); });
  await page.reload({ waitUntil: 'networkidle' }); await wait(500);
  await shot('hero');
  await page.goto(BASE + '/?d=' + (process.env.PLACE ?? 'united-states') + '#journey', { waitUntil: 'networkidle' }); await wait(3800);
  await shot('place');
  await page.locator('.branch .pick').first().click(); await wait(200);
  await page.click('.place-build'); await wait(1800);
  await shot('build');
  await seed(page, BASE, seedDraft(), seedContact('states@example.com'));
  await page.goto(BASE + '/?d=japan&q=dates#journey', { waitUntil: 'networkidle' }); await wait(1800);
  await shot('dates');
  await page.goto(BASE + '/?d=japan&q=review#journey', { waitUntil: 'networkidle' }); await wait(1800);
  await shot('review');
};
