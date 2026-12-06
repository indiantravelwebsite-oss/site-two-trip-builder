// Fast iteration: the reveal at a few moments, the settled composition, one add, the builder.
export default async ({ page, shot, wait, BASE }) => {
  await page.goto(BASE + '/', { waitUntil: 'networkidle' });
  await page.evaluate(() => { localStorage.clear(); sessionStorage.clear(); });
  await page.reload({ waitUntil: 'networkidle' });
  await page.click('#ask-input'); await page.keyboard.type(process.env.Q ?? 'Japan', { delay: 50 }); await wait(500);
  const t0 = Date.now(); await page.keyboard.press('Enter');
  for (const t of [250, 600, 1000, 1500]) { const l = t - (Date.now() - t0); if (l > 0) await wait(l); await shot('t' + (Date.now() - t0)); }
  await wait(1800); await shot('settled');
  await page.locator('.branch .pick').first().click(); await wait(300); await shot('picked');
  await page.click('.place-build'); await wait(350); await shot('build-mid'); await wait(1200); await shot('build');
};
