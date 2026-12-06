import { seed, seedDraft, seedContact } from './seed.mjs';
export default async ({ page, shot, wait, BASE }) => {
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
