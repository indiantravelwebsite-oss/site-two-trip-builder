export default async ({ page, shot, wait, BASE }) => {
  const state = () => page.evaluate(() => ({
    url: location.pathname + location.search, dialog: document.getElementById('journey').classList.contains('is-dialog'),
    role: document.getElementById('journey').getAttribute('role'), modal: document.getElementById('journey').getAttribute('aria-modal'),
    active: (document.activeElement?.textContent ?? '').trim().slice(0, 40), activeInStage: !!document.activeElement?.closest('#journey'),
    inertParts: [...document.querySelectorAll('[data-page-part]')].filter((n) => n.inert).length, locked: document.documentElement.classList.contains('is-locked'), scrollY: Math.round(scrollY),
  }));
  const log = async (label) => console.error(label.padEnd(28), JSON.stringify(await state()));
  await page.goto(BASE + '/', { waitUntil: 'networkidle' });
  await page.evaluate(() => { localStorage.clear(); sessionStorage.clear(); });
  await page.reload({ waitUntil: 'networkidle' });
  // 1. atlas entry -> dialog with the composition
  await page.evaluate(() => document.getElementById('destinations').scrollIntoView());
  await wait(800);
  // keyboard only: choose Morocco in the index (Space), then start from the feature's link (Enter)
  await page.focus('.atlas-pick[data-slug="morocco"]');
  await page.keyboard.press(' '); await wait(300);
  console.error('atlas pressed'.padEnd(28), await page.evaluate(() => [document.querySelector('.atlas-pick[aria-pressed="true"]')?.dataset.slug, document.querySelector('.atlas-cap-name')?.textContent]));
  await page.focus('.atlas-go');
  await page.keyboard.press('Enter');
  await wait(700); await shot('atlas-entry-mid');
  await wait(2900); await shot('atlas-entry-settled');
  await log('atlas entry (dialog)');
  await page.keyboard.press('Tab'); await log('tab moves within stage');
  await page.keyboard.press('Escape'); await wait(800);
  await log('escape closes');
  // 2. featured experience entry -> builder at experiences with it chosen
  await page.evaluate(() => document.getElementById('experiences').scrollIntoView());
  await wait(800);
  await page.click('.begin-card.c1 .begin-link');
  await wait(2400); await shot('experience-entry');
  await log('experience entry');
  console.error('chosen'.padEnd(28), await page.evaluate(() => JSON.parse(localStorage.getItem('site2.trip.v1')).activities));
  await page.goBack(); await wait(900);
  await log('browser back closes dialog');
  // 3. closing CTA -> dialog builder at the first open question
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight)); await wait(700);
  await page.click('.closing-cta'); await wait(1800); await shot('closing-cta');
  await log('closing CTA');
  await page.click('.stage-close'); await wait(900);
  await log('close button');
  // 4. header CTA from the top -> inline builder
  await page.evaluate(() => window.scrollTo(0, 0)); await wait(300);
  await page.click('.head-cta'); await wait(1800); await shot('header-cta');
  await log('header CTA (inline)');
  // 5. back/forward through questions, then refresh
  await page.click('.q-form button[type=submit]'); await wait(1000);
  await page.click('.chip:has-text("Pune")'); await page.click('.q-form button[type=submit]'); await wait(1000);
  await log('after origin -> dates');
  await page.goBack(); await wait(900); await log('back -> origin');
  await page.goForward(); await wait(900); await log('forward -> dates');
  await page.reload({ waitUntil: 'networkidle' }); await wait(2200); await shot('refresh-dates');
  await log('refresh keeps question');
  console.error('folio route after refresh'.padEnd(28), await page.evaluate(() => document.querySelector('.frow[data-row="origin"] .frow-body')?.textContent?.replace(/\s+/g, ' ').trim()));
};
