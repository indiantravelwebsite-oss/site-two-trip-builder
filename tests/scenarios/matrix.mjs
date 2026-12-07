// Before/after evidence: the same named states at one viewport, written to artifacts/compare/<LABEL>/<viewport>/.
// LABEL=before|after. PART=journey|places|lower|edge (default: all). SUBMIT=1 sends one brief to the configured
// intake (the isolated TEST database in .dev.vars).
import { mkdirSync } from 'node:fs';
import { seed, seedDraft, seedContact } from './seed.mjs';

export default async ({ page, wait, BASE, vpName, ctx }) => {
  const label = process.env.LABEL ?? 'after';
  const reduced = process.argv[4] === 'reduced';
  const dir = `artifacts/compare/${label}/${vpName}${reduced ? '-reduced' : ''}${process.env.NOWEBGL ? '-nowebgl' : ''}`;
  mkdirSync(dir, { recursive: true });
  const snap = async (name, opts = {}) => { try { await page.screenshot({ path: `${dir}/${name}.jpg`, quality: 70, ...opts }); } catch (e) { console.error('shot failed', name, e.message); } };
  const step = async (name, fn) => { try { await fn(); } catch (e) { console.error('STEP FAILED', name, e.message.split('\n')[0]); await snap('x-fail-' + name); } };
  const parts = (process.env.PART ?? 'journey,places,lower,edge').split(',');
  const fresh = async (url = '/') => {
    await page.goto(BASE + '/', { waitUntil: 'networkidle' });
    await page.evaluate(() => { localStorage.clear(); sessionStorage.clear(); });
    await page.goto(BASE + url, { waitUntil: 'networkidle' });
  };
  const cont = () => page.click('.q-form button[type=submit]');
  const d = (n) => { const x = new Date(); x.setDate(x.getDate() + n); return x.toISOString().slice(0, 10); };

  if (parts.includes('journey')) {
    await step('hero', async () => { await fresh(); await wait(700); await snap('01-hero'); });
    await step('suggest', async () => {
      await page.click('#ask-input'); await page.keyboard.type('Ja', { delay: 60 }); await wait(350); await snap('02-hero-suggestions');
      await page.keyboard.press('ArrowDown'); await page.keyboard.press('ArrowDown'); await wait(200); await snap('03-hero-keyboard-highlight');
      await page.fill('#ask-input', ''); await page.keyboard.type('zzqx', { delay: 40 }); await wait(400); await snap('04-hero-no-match');
      await page.fill('#ask-input', ''); await page.keyboard.type('Japan', { delay: 40 }); await wait(300);
    });
    if (vpName === 'phone') await step('keyboard', async () => {
      // software keyboard emulation: the visual viewport shrinks while the field has focus
      await page.setViewportSize({ width: 390, height: 470 }); await wait(400); await snap('05-phone-keyboard-open');
      await page.setViewportSize({ width: 390, height: 844 }); await wait(300);
    });
    await step('reveal', async () => {
      const t0 = Date.now();
      await page.keyboard.press('Enter');
      for (const t of [150, 450, 900, 1400, 2000, 2800]) {
        const left = t - (Date.now() - t0); if (left > 0) await wait(left);
        await snap(`06-reveal-${String(Date.now() - t0).padStart(4, '0')}ms`);
      }
      await wait(2600); await snap('07-place-final');
      if (vpName !== 'phone') await snap('07b-place-final-full', { fullPage: false });
    });
    await step('detail', async () => {
      await page.locator('.branch-open').first().click(); await wait(700); await snap('08-detail-sheet');
      await page.keyboard.press('Escape'); await wait(600);
      console.error('focus after Escape:', await page.evaluate(() => document.activeElement?.className));
    });
    await step('select', async () => {
      await page.locator('.branch .pick').first().click(); await wait(120); await snap('09a-selecting-in-flight'); await wait(500); await snap('09-experience-selected');
      await page.locator('.branch .pick').nth(2).click(); await wait(650); await snap('09b-two-selected');
    });
    await step('seeall', async () => {
      const more = page.locator('.place-more'); if (await more.count()) { await more.click(); await wait(700); await snap('10-see-all'); await page.keyboard.press('Escape'); await wait(600); }
    });
    if (vpName === 'phone') await step('phone-scroll', async () => { await page.evaluate(() => window.scrollBy(0, 600)); await wait(400); await snap('11-place-scrolled'); await page.evaluate(() => window.scrollTo(0, 0)); await wait(200); });
    await step('build', async () => {
      const t0 = Date.now();
      await page.click('.place-build');
      for (const t of [120, 300, 520]) { const left = t - (Date.now() - t0); if (left > 0) await wait(left); await snap(`12-to-builder-${String(Date.now() - t0).padStart(4, '0')}ms`); }
      await wait(1400); await snap('13-q-origin');
    });
    await step('origin', async () => {
      await cont(); await wait(400); await snap('14-origin-error');
      await page.click('.chip:has-text("Mumbai")'); await wait(450); await snap('15-origin-answered');
      await cont(); await wait(900); await snap('16-q-dates');
    });
    await step('dates', async () => {
      await page.fill('#start-date', d(60)); await page.fill('#end-date', d(72)); await page.dispatchEvent('#end-date', 'change'); await wait(450); await snap('17-dates-answered');
      await cont(); await wait(900); await snap('18-q-party');
    });
    await step('party', async () => { await page.click('button[aria-label="More children"]'); await wait(450); await snap('19-party-answered'); await cont(); await wait(900); await snap('20-q-travel'); });
    await step('travel', async () => {
      await page.click('.choice:has-text("No preference")'); await page.click('.choice:has-text("Economy")'); await page.click('.choice:has-text("4-star")'); await wait(450); await snap('21-travel-answered');
      await cont(); await wait(900); await snap('22-q-papers');
    });
    await step('papers', async () => {
      await page.click('.choice:has-text("Indian, living abroad")'); await page.click('.choice:has-text("hold one yet")'); await wait(450); await snap('23-papers-answered');
      await cont(); await wait(900); await snap('24-q-contact');
    });
    if (vpName === 'phone') await step('brief-sheet', async () => { await page.click('.folio-bar'); await wait(700); await snap('25-phone-brief-open'); await page.keyboard.press('Escape'); await wait(600); });
    if (vpName === 'phone') await step('keyboard-contact', async () => {
      // software keyboard emulation over a text question: the visual viewport shrinks while a field has focus
      await page.click('#c-name'); await page.setViewportSize({ width: 390, height: 470 }); await wait(500); await snap('24b-phone-keyboard-contact');
      await page.setViewportSize({ width: 390, height: 844 }); await wait(300);
    });
    await step('contact', async () => {
      await page.fill('#c-name', 'Matrix Test'); await page.fill('#c-email', 'not-an-email'); await page.fill('#c-phone', '98765 43210'); await cont(); await wait(400); await snap('26-contact-error');
      await page.fill('#c-email', `site2-matrix-${vpName}@example.com`); await cont(); await wait(1500); await snap('27-review');
      await snap('27b-review-full', { fullPage: true });
    });
    await step('edit', async () => { await page.click('.review .frow[data-row="party"] .edit'); await wait(900); await snap('28-edit-from-review'); await page.click('button[aria-label="More adults"]'); await cont(); await wait(1300); await snap('29-review-after-edit'); });
    await step('send-error', async () => {
      await page.route('**/api/trip-requests', (r) => r.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ ok: false, message: 'We couldn’t save your request just now. Your answers are still here; please try again.' }) }));
      await page.click('.btn--send'); await wait(700); await snap('30-send-error');
      await page.unroute('**/api/trip-requests');
    });
    if (process.env.SUBMIT === '1') await step('done', async () => {
      await page.route('**/api/trip-requests', async (r) => { await new Promise((res) => setTimeout(res, 900)); await r.continue(); });
      await page.click('.btn--send'); await wait(200); await snap('31-sending');
      await page.waitForSelector('#done-title', { timeout: 20000 }); await wait(1300); await snap('32-done');
      await page.unroute('**/api/trip-requests');
    });
  }

  if (parts.includes('places')) {
    for (const [slug, tag] of [['switzerland', 'light-photo'], ['dominican-republic', 'long-name-no-photo'], ['united-states', 'catalogue-image'], ['belize', 'one-experience'], ['japan', 'dark-photo']]) {
      await step('place-' + slug, async () => { await fresh(`/?d=${slug}#journey`); await wait(4800); await snap(`40-place-${tag}-${slug}`); });
    }
  }

  if (parts.includes('lower')) {
    await step('lower', async () => {
      await fresh('/');
      for (const [id, name] of [['destinations', '50-atlas'], ['experiences', '52-featured'], ['how', '54-how'], ['questions', '55-faq']]) {
        await page.evaluate((id) => document.getElementById(id).scrollIntoView({ block: 'start' }), id);
        await wait(250); await snap(name + '-on-arrival');
        await wait(1200); await snap(name);
      }
      await page.evaluate(() => document.getElementById('destinations').scrollIntoView({ block: 'start' })); await wait(800);
      await page.screenshot({ path: `${dir}/51-atlas-full.jpg`, quality: 70, clip: await page.evaluate(() => { const r = document.getElementById('destinations').getBoundingClientRect(); return { x: 0, y: r.top + scrollY, width: innerWidth, height: Math.min(r.height, 4000) }; }), fullPage: true });
      await page.evaluate(() => document.getElementById('experiences').scrollIntoView({ block: 'start' })); await wait(1500);
      await page.screenshot({ path: `${dir}/53-featured-full.jpg`, quality: 70, clip: await page.evaluate(() => { const r = document.getElementById('experiences').getBoundingClientRect(); return { x: 0, y: r.top + scrollY, width: innerWidth, height: Math.min(r.height, 5000) }; }), fullPage: true });
      await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight)); await wait(1300); await snap('56-closing-footer');
      // anchor jump straight to FAQ from the top: nothing may be invisible on arrival
      await page.evaluate(() => window.scrollTo(0, 0)); await wait(300);
      await page.click('.site-nav a[href="#questions"]').catch(() => page.evaluate(() => { location.hash = '#questions'; }));
      await wait(150); await snap('57-anchor-jump-faq');
    });
    await step('atlas-entry', async () => {
      await page.evaluate(() => document.getElementById('destinations').scrollIntoView({ block: 'start' })); await wait(900);
      if (await page.locator('.atlas-pick').count()) {
        // the editorial atlas: choose a name, see the feature, then start the journey from it
        const pick = page.locator('.atlas-pick[data-slug="morocco"]');
        await pick.scrollIntoViewIfNeeded(); await pick.click(); await wait(700); await snap('58a-atlas-chosen');
        await page.locator('.atlas-go').click(); await wait(4500); await snap('58-atlas-entry-dialog');
      } else {
        const link = page.locator('#destinations a[data-journey="place"]').filter({ hasText: 'Morocco' }).first();
        await link.scrollIntoViewIfNeeded(); await link.click(); await wait(4500); await snap('58-atlas-entry-dialog');
      }
      await page.keyboard.press('Escape'); await wait(900); await snap('59-after-close');
    });
    await step('featured-entry', async () => {
      await page.evaluate(() => document.getElementById('experiences').scrollIntoView({ block: 'start' })); await wait(1200);
      await page.locator('#experiences a[data-journey="experience"]').first().click(); await wait(2600); await snap('60-featured-entry-dialog');
      await page.keyboard.press('Escape'); await wait(900);
    });
    await step('closing-entry', async () => {
      await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight)); await wait(900);
      await page.locator('.closing a[data-journey]').click(); await wait(1800); await snap('61-closing-entry-dialog');
      await page.keyboard.press('Escape'); await wait(900);
    });
  }

  if (parts.includes('edge')) {
    await step('image-failure', async () => {
      await page.route(/\/img\/|res\.cloudinary\.com/, (r) => r.abort('failed'));
      await fresh('/?d=japan#journey'); await wait(5000); await snap('70-image-failure-place');
      await page.locator('.branch .pick').first().click().catch(() => {}); await page.click('.place-build'); await wait(1800); await snap('71-image-failure-builder');
      await page.unroute(/\/img\/|res\.cloudinary\.com/);
    });
    await step('late-image', async () => {
      // the place photograph arrives 3 s late: the composition must not wait for it, nor look broken meanwhile
      await page.route(/\/img\//, async (r) => { await new Promise((res) => setTimeout(res, 3000)); await r.continue(); });
      await fresh('/?d=switzerland#journey'); await wait(1500); await snap('70c-late-image-waiting'); await wait(4000); await snap('70d-late-image-arrived');
      await page.unroute(/\/img\//);
    });
    await step('resume', async () => {
      await seed(page, BASE, seedDraft({ done: { place: true, experiences: true, origin: true, dates: true } }), seedContact('matrix-resume@example.com'));
      await page.goto(BASE + '/', { waitUntil: 'networkidle' }); await wait(700); await snap('72-resume-hero');
      await page.goto(BASE + '/?d=japan&q=party#journey', { waitUntil: 'networkidle' }); await wait(2000); await snap('73-resume-refresh-party');
      await page.goBack(); await wait(1500); await snap('74-history-back');
      await page.goForward(); await wait(1500); await snap('75-history-forward');
    });
    await step('change-destination', async () => {
      await page.goto(BASE + '/?d=japan&q=place#journey', { waitUntil: 'networkidle' }); await wait(1800);
      await page.fill('#build-place-input', ''); await page.keyboard.type('Swit', { delay: 50 }); await wait(300); await page.keyboard.press('Enter'); await wait(1600); await snap('76-changed-destination');
    });
  }
  void ctx; void reduced;
};
