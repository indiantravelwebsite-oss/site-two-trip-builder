export default async ({ page, shot, wait, BASE, vpName }) => {
  await page.goto(BASE + '/', { waitUntil: 'networkidle' });
  await page.evaluate(() => { localStorage.clear(); sessionStorage.clear(); });
  for (const id of ['destinations', 'experiences', 'how', 'questions']) {
    await page.evaluate((id) => document.getElementById(id).scrollIntoView({ block: 'start' }), id);
    await wait(1300);
    if (id === 'destinations' && vpName !== 'phone') { await page.hover('.atlas-row[data-slug="morocco"] .atlas-link'); await wait(900); }
    if (id === 'questions') await page.click('#questions details >> nth=0 >> summary');
    await wait(200);
    await shot(id);
  }
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight)); await wait(1200);
  await shot('closing-footer');
};
