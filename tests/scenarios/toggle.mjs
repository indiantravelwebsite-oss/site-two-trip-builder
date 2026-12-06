export default async ({ page, shot, wait, BASE }) => {
  await page.goto(BASE + '/?d=japan#journey', { waitUntil: 'networkidle' });
  await wait(4000);
  await shot('before');
  await page.click('.branch.b0 .pick');
  await wait(700);
  await shot('after');
  console.error(await page.evaluate(() => [...document.querySelectorAll('.branch')].map((b) => { const i = b.querySelector('img'); const s = getComputedStyle(b.querySelector('.branch-img')); return [b.dataset.id.slice(0, 6), i?.complete, i?.naturalWidth, s.opacity, s.visibility, getComputedStyle(b).opacity, b.querySelector('.branch-img').getBoundingClientRect().height]; })));
};
