// Paced recording of the whole journey for review, with the pointer (desktop) or touches (phone) drawn on
// screen so timing can be judged against the input. Submits once to the configured TEST intake.
// VIDEO=1 node tests/shoot.mjs record desktop|phone   (BASE should be the production preview)
export default async ({ page, wait, BASE, mark, vpName, ctx }) => {
  const phone = vpName === 'phone';
  await ctx.addInitScript(() => {
    addEventListener('DOMContentLoaded', () => {
      const dot = document.createElement('div');
      dot.style.cssText = 'position:fixed;left:0;top:0;width:18px;height:18px;margin:-9px 0 0 -9px;border-radius:50%;background:rgba(150,57,30,.85);box-shadow:0 0 0 3px rgba(255,255,255,.85);z-index:2147483647;pointer-events:none;transition:transform .12s;opacity:0';
      document.documentElement.append(dot);
      const at = (x, y) => { dot.style.left = x + 'px'; dot.style.top = y + 'px'; dot.style.opacity = '1'; };
      addEventListener('pointermove', (e) => at(e.clientX, e.clientY), true);
      addEventListener('pointerdown', (e) => {
        at(e.clientX, e.clientY);
        const r = document.createElement('div');
        r.style.cssText = `position:fixed;left:${e.clientX}px;top:${e.clientY}px;width:44px;height:44px;margin:-22px 0 0 -22px;border-radius:50%;border:3px solid rgba(150,57,30,.9);z-index:2147483647;pointer-events:none;transition:transform .45s ease-out,opacity .45s ease-out`;
        document.documentElement.append(r);
        requestAnimationFrame(() => { r.style.transform = 'scale(1.8)'; r.style.opacity = '0'; });
        setTimeout(() => r.remove(), 600);
        dot.style.transform = 'scale(.7)'; setTimeout(() => (dot.style.transform = ''), 140);
        if (e.pointerType === 'touch') setTimeout(() => (dot.style.opacity = '0'), 450);
      }, true);
      // keys are shown too, so keyboard steps are visible in the recording
      const key = document.createElement('div');
      key.style.cssText = 'position:fixed;right:16px;bottom:16px;padding:6px 10px;border-radius:6px;background:rgba(28,25,21,.85);color:#fff;font:600 13px system-ui;z-index:2147483647;pointer-events:none;opacity:0;transition:opacity .3s';
      document.documentElement.append(key);
      let kt = 0;
      addEventListener('keydown', (e) => { if (['Enter', 'Escape', 'ArrowDown', 'ArrowUp', 'Tab', ' '].includes(e.key)) { key.textContent = e.key === ' ' ? 'Space' : e.key; key.style.opacity = '1'; clearTimeout(kt); kt = setTimeout(() => (key.style.opacity = '0'), 700); } }, true);
    });
  });
  // move the pointer to an element in visible steps, then press it (tap on phone)
  const press = async (sel, pause = 250) => {
    const loc = page.locator(sel).first();
    // scroll directly: Playwright's stability wait can stall while its own video capture is running
    await loc.evaluate((el) => el.scrollIntoView({ block: 'nearest', inline: 'nearest' }));
    const b = await loc.boundingBox();
    const x = b.x + b.width / 2, y = b.y + b.height / 2;
    if (phone) { await wait(pause); await page.touchscreen.tap(x, y); return; }
    await page.mouse.move(x, y, { steps: 14 }); await wait(pause); await page.mouse.down(); await page.mouse.up();
  };
  await page.goto(BASE + '/', { waitUntil: 'networkidle' });
  await page.evaluate(() => { localStorage.clear(); sessionStorage.clear(); });
  await page.reload({ waitUntil: 'networkidle' }); await wait(1200);
  mark('hero');
  await press('#ask-input'); await page.keyboard.type('Jap', { delay: 150 }); await wait(500);
  await page.keyboard.press('ArrowDown'); await wait(500);
  mark('select'); await page.keyboard.press('Enter'); await wait(2600);
  mark('detail'); await press('.branch-open >> nth=0'); await wait(1400);
  await press('.sheet-panel .pick'); await wait(900);
  await page.keyboard.press('Escape'); await wait(900);
  await press('.branch .pick >> nth=2'); await wait(900);
  mark('build'); await press('.place-build'); await wait(1800);
  await press('.chip:has-text("Mumbai")'); await wait(700); await press('.q-form button[type=submit]'); await wait(1100);
  const d = (n) => { const x = new Date(); x.setDate(x.getDate() + n); return x.toISOString().slice(0, 10); };
  await page.fill('#start-date', d(75)); await wait(400); await page.fill('#end-date', d(86)); await page.dispatchEvent('#end-date', 'change'); await wait(900);
  await press('.q-form button[type=submit]'); await wait(1100);
  await press('button[aria-label="More children"]'); await wait(700); await press('.q-form button[type=submit]'); await wait(1100);
  await press('.choice:has-text("No preference")'); await wait(300); await press('.choice:has-text("Economy")'); await wait(300); await press('.choice:has-text("4-star")'); await wait(800);
  await press('.q-form button[type=submit]'); await wait(1100);
  await press('.choice:has-text("Indian") >> nth=0'); await wait(300); await press('.choice:has-text("hold one yet")'); await wait(800);
  if (phone) { mark('brief'); await press('.folio-bar'); await wait(1600); await press('.sheet-foot .btn'); await wait(900); }
  await press('.q-form button[type=submit]'); await wait(1100);
  await page.fill('#c-name', 'Asha Rao'); await page.fill('#c-email', `record-${vpName}@example.com`); await page.fill('#c-phone', '98200 00000'); await wait(700);
  mark('review'); await press('.q-form button[type=submit]'); await wait(1800);
  mark('edit'); await press('.review .frow[data-row="party"] .edit'); await wait(1100);
  await press('button[aria-label="More adults"]'); await wait(600); await press('.q-form button[type=submit]'); await wait(1700);
  mark('send'); await press('.btn--send'); await page.waitForSelector('#done-title'); await wait(2600);
  mark('atlas');
  await press('.done-actions .btn--text'); await wait(800);
  await page.evaluate(() => document.getElementById('destinations').scrollIntoView({ block: 'start' })); await wait(900);
  await press('.atlas-pick[data-slug="morocco"]'); await wait(1200);
  await press('.atlas-go'); await wait(3200);
  mark('end');
};
