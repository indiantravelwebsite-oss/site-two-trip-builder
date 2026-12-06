// A paced recording of the whole journey for the handoff video (submits to the configured TEST intake).
export default async ({ page, wait, BASE, mark, vpName }) => {
  const phone = vpName === 'phone';
  await page.goto(BASE + '/', { waitUntil: 'networkidle' });
  await page.evaluate(() => { localStorage.clear(); sessionStorage.clear(); });
  await page.reload({ waitUntil: 'networkidle' }); await wait(1500);
  mark('hero');
  await page.click('#ask-input'); await page.keyboard.type('Japan', { delay: 140 }); await wait(700);
  mark('select'); await page.keyboard.press('Enter'); await wait(4200);
  await page.locator('.branch .pick').nth(0).click(); await wait(700);
  await page.locator('.branch .pick').nth(2).click(); await wait(900);
  mark('build'); await page.click('.place-build'); await wait(2400);
  await page.click('.chip:has-text("Mumbai")'); await wait(500); await page.click('.q-form button[type=submit]'); await wait(1500);
  const d = (n) => { const x = new Date(); x.setDate(x.getDate() + n); return x.toISOString().slice(0, 10); };
  await page.fill('#start-date', d(75)); await page.fill('#end-date', d(86)); await page.dispatchEvent('#end-date', 'change'); await wait(700);
  await page.click('.q-form button[type=submit]'); await wait(1400);
  await page.click('button[aria-label="More children"]'); await wait(600); await page.click('.q-form button[type=submit]'); await wait(1400);
  await page.click('.choice:has-text("No preference")'); await page.click('.choice:has-text("Economy")'); await page.click('.choice:has-text("4-star")'); await wait(600);
  await page.click('.q-form button[type=submit]'); await wait(1400);
  await page.click('.choice:has-text("Indian") >> nth=0'); await page.click('.choice:has-text("don’t hold one yet")'); await wait(600);
  await page.click('.q-form button[type=submit]'); await wait(1400);
  await page.fill('#c-name', 'Asha Rao'); await page.fill('#c-email', `demo-${Date.now()}@example.com`); await page.fill('#c-phone', '98200 00000'); await wait(600);
  await page.click('.q-form button[type=submit]'); await wait(2000);
  if (!phone) { await page.mouse.wheel(0, 500); await wait(900); }
  mark('send'); await page.click('.btn--send'); await page.waitForSelector('#done-title'); await wait(3000);
  mark('end');
};
