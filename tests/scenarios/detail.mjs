export default async ({ page, shot, wait, BASE }) => {
  await page.goto(BASE + '/?d=japan#journey', { waitUntil: 'networkidle' }); await wait(3800);
  await page.click('.branch.b0 .branch-open'); await wait(900);
  await shot('detail');
  await page.click('.sheet-panel .pick'); await wait(400);
  await shot('detail-added');
  await page.keyboard.press('Escape'); await wait(600);
  await page.click('.place-more'); await wait(900);
  await shot('all-experiences');
};
