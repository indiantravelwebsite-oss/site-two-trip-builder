export default async ({ page, shot, wait, BASE }) => {
  await page.goto(BASE + '/', { waitUntil: 'networkidle' });
  await page.evaluate(() => localStorage.clear());
  await page.reload({ waitUntil: 'networkidle' });
  await wait(800);
  await shot('untouched');
  await page.click('#ask-input');
  await page.keyboard.type('ja', { delay: 60 });
  await wait(300);
  await shot('autocomplete');
  await page.keyboard.press('ArrowDown');
  await wait(200);
  await shot('autocomplete-highlight');
  await page.fill('#ask-input', 'zzq');
  await wait(300);
  await shot('no-match');
};
