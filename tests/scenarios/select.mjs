// Hero -> destination -> builder, with marks for frame extraction (window.__marks)
export default async ({ page, shot, wait, BASE, mark }) => {
  await page.goto(BASE + '/', { waitUntil: 'networkidle' });
  await page.evaluate(() => { localStorage.clear(); sessionStorage.clear(); });
  await page.reload({ waitUntil: 'networkidle' });
  await wait(600);
  await page.click('#ask-input');
  await page.keyboard.type(process.env.PLACE ?? 'Japan', { delay: 50 });
  await wait(400);
  mark('enter');
  await page.keyboard.press('Enter');
  await wait(4200);
  await shot('place-settled');
  await page.click('.branch.b0 .pick');
  await wait(500);
  mark('build');
  await page.click('.place-build');
  await wait(2200);
  await shot('build-settled');
};
