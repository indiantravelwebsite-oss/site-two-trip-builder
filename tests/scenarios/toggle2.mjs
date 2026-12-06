export default async ({ page, shot, wait, BASE }) => {
  await page.goto(BASE + '/', { waitUntil: 'networkidle' });
  await page.evaluate(() => { localStorage.clear(); sessionStorage.clear(); });
  await page.reload({ waitUntil: 'networkidle' });
  await page.click('#ask-input'); await page.keyboard.type('Japan', { delay: 40 }); await wait(300);
  await page.keyboard.press('Enter');
  await wait(4200);
  const probe = () => page.evaluate(() => [...document.querySelectorAll('.branch')].map((b) => { const bi = b.querySelector('.branch-img'); return [b.dataset.id.slice(0, 6), getComputedStyle(bi).opacity, getComputedStyle(bi).visibility, bi.style.cssText, getComputedStyle(b).opacity, b.style.cssText]; }));
  console.error('before', JSON.stringify(await probe()));
  await page.click('.branch.b0 .pick');
  await wait(500);
  await shot('after500');
  await wait(400);
  await shot('after900');
  console.error('after', JSON.stringify(await probe()));
};
