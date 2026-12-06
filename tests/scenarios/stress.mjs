import { seed, seedDraft, seedContact } from './seed.mjs';
export default async (api) => { const { page, shot, wait, BASE } = api;
  if (process.env.ONLY === 'interruptions') return interruptions(api);
  const residue = () => page.evaluate(() => ({
    ghosts: document.querySelectorAll('.stage-ghost').length, echoes: document.querySelectorAll('.ask-echo').length,
    title: document.querySelector('.place-title-inner, .folio-title')?.textContent, mode: document.getElementById('journey').dataset.mode,
    titleTransform: document.querySelector('.place-title-inner')?.style.transform || '', url: location.search,
  }));
  await page.goto(BASE + '/', { waitUntil: 'networkidle' });
  await page.evaluate(() => { localStorage.clear(); sessionStorage.clear(); });
  await page.reload({ waitUntil: 'networkidle' });
  // a) rapid: select, back, forward, choose another, select again - all inside the transitions
  await page.click('#ask-input'); await page.keyboard.type('Japan'); await page.keyboard.press('Enter');
  await wait(250); await page.goBack(); await wait(150); await page.goForward(); await wait(200);
  await page.click('.place-change').catch(() => {}); await wait(120);
  await page.keyboard.type('Italy'); await page.keyboard.press('Enter'); await wait(180);
  await page.goBack(); await wait(100); await page.goBack(); await wait(100); await page.goForward(); await wait(100); await page.goForward();
  await wait(4000);
  console.error('rapid: settled state', JSON.stringify(await residue()));
  await shot('rapid-settled');
  // b) image failure: the place photograph cannot load
  await page.route('**/img/**', (r) => r.abort());
  await page.goto(BASE + '/?d=greece#journey', { waitUntil: 'domcontentloaded' });
  await wait(5200);
  await shot('image-failed');
  console.error('image failure', JSON.stringify(await residue()));
  await page.unroute('**/img/**');
  // c) change destination in the builder: other answers stay, experiences from the old place go
  await seed(page, BASE, seedDraft({ activities: ['3fdbda9a-a31c-4c81-a903-f82390ff0871', '6be0dd5a-0000-0000-0000-000000000000'.replace('6be0dd5a-0000-0000-0000-000000000000', '6be0dda7-5660-4a11-8df2-ae4c6e2c570e')] }), seedContact('change@example.com'));
  await page.goto(BASE + '/?d=japan&q=place#journey', { waitUntil: 'networkidle' }); await wait(1600);
  await shot('change-before');
  await page.fill('#build-place-input', 'Ital'); await wait(300);
  await page.keyboard.press('ArrowDown'); await page.keyboard.press('Enter'); await wait(2200);
  await shot('change-after');
  console.error('after change', JSON.stringify(await page.evaluate(() => { const d = JSON.parse(localStorage.getItem('site2.trip.v1')); return { dest: d.destination, acts: d.activities.length, origin: d.origin, dates: [d.startDate, d.endDate], notice: document.querySelector('.notice')?.textContent }; })));
};
// d) interruptions with known expectations: each line prints what the screen and the URL say
export async function interruptions({ page, wait, BASE }) {
  const st = () => page.evaluate(() => ({ url: location.search, mode: document.getElementById('journey').dataset.mode, title: document.querySelector('.place-title-inner, .folio-title')?.textContent, ghosts: document.querySelectorAll('.stage-ghost, .ask-echo').length, cards: document.querySelectorAll('.branch').length, revealed: !!document.querySelector('.place.is-revealed'), stray: [...document.querySelectorAll('.branch, .place-head, .qpanel, .folio')].filter((n) => getComputedStyle(n).opacity !== '1' && !n.closest('.stage-ghost')).length }));
  await page.goto(BASE + '/', { waitUntil: 'networkidle' });
  await page.evaluate(() => { localStorage.clear(); sessionStorage.clear(); });
  await page.reload({ waitUntil: 'networkidle' });
  await page.click('#ask-input'); await page.keyboard.type('Japan'); await page.keyboard.press('Enter');
  await wait(300); await page.goBack(); await wait(150); await page.goForward(); await wait(2500);
  console.error('back+forward mid-reveal  ', JSON.stringify(await st()), 'expect ?d=japan place Japan, 3 cards revealed, no stray');
  await page.click('.place-build'); await page.click('.place-build', { timeout: 500 }).catch(() => {}); await page.click('.place-build', { timeout: 500 }).catch(() => {});
  await wait(1500);
  console.error('triple Build my trip     ', JSON.stringify(await st()), 'expect one builder step (q=experiences or origin)');
  await page.goBack(); await wait(80); await page.goBack(); await wait(80); await page.goForward(); await wait(2500);
  console.error('back,back,forward in build', JSON.stringify(await st()), 'expect ?d=japan place');
  await page.click('#ask-input').catch(() => {});
  await page.setViewportSize({ width: 390, height: 844 }); await wait(400); await page.setViewportSize({ width: 1440, height: 900 }); await wait(800);
  console.error('resize narrow and back    ', JSON.stringify(await st()), 'expect place unchanged');
}
