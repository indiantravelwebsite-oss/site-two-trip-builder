// Keyboard only, from the top of the page to review. Logs what has focus at each step.
export default async ({ page, shot, wait, BASE }) => {
  await page.goto(BASE + '/', { waitUntil: 'networkidle' });
  await page.evaluate(() => { localStorage.clear(); sessionStorage.clear(); });
  await page.reload({ waitUntil: 'networkidle' });
  const f = () => page.evaluate(() => { const a = document.activeElement; return `${a.tagName.toLowerCase()}${a.id ? '#' + a.id : ''} "${(a.getAttribute('aria-label') || a.textContent || a.value || '').trim().replace(/\s+/g, ' ').slice(0, 48)}"`; });
  const tab = async (n = 1, back = false) => { for (let i = 0; i < n; i++) await page.keyboard.press(back ? 'Shift+Tab' : 'Tab'); return f(); };
  const steps = [];
  steps.push(['tab 1', await tab()]);
  // skip link, brand, 3 nav, CTA, then the destination field
  let guard = 0; while (!(await f()).includes('#ask-input') && guard++ < 10) await tab();
  steps.push(['reach field', await f()]);
  await page.keyboard.type('swi'); await wait(200);
  await page.keyboard.press('ArrowDown'); await wait(100);
  steps.push(['active option', await page.getAttribute('#ask-input', 'aria-activedescendant'), await page.textContent('[aria-selected=true]')]);
  await page.keyboard.press('Enter'); await wait(3300);
  steps.push(['after Enter', await f()]);
  steps.push(['tab', await tab()]); steps.push(['tab', await tab()]);
  await page.keyboard.press('Space'); await wait(300);
  steps.push(['space on pick', await f(), await page.evaluate(() => JSON.parse(localStorage.getItem('site2.trip.v1')).activities.length + ' chosen')]);
  // open details with Enter, check focus is in the sheet and Tab stays there, Escape returns
  await tab(1, true); await page.keyboard.press('Enter'); await wait(700);
  steps.push(['details open', await f()]);
  for (let i = 0; i < 8; i++) await tab();
  steps.push(['8 tabs later', await f(), await page.evaluate(() => !!document.activeElement.closest('.stage-sheet'))]);
  await page.keyboard.press('Escape'); await wait(500);
  steps.push(['escape returns to', await f()]);
  let g2 = 0; while (!(await f()).includes('Build my trip') && g2++ < 12) await tab();
  steps.push(['reach build', await f()]);
  await page.keyboard.press('Enter'); await wait(1600);
  steps.push(['builder focus', await f()]);
  // origin: tab to the first chip radio, arrow to choose, then submit with Enter in the text field
  let g3 = 0; while (!(await f()).startsWith('input') && g3++ < 10) await tab();
  await page.keyboard.press('ArrowRight'); await wait(100);
  steps.push(['radio by arrows', await f(), await page.evaluate(() => JSON.parse(localStorage.getItem('site2.trip.v1')).origin)]);
  let g4 = 0; while (!(await f()).includes('Continue') && g4++ < 6) await tab();
  await page.keyboard.press('Enter'); await wait(1100);
  steps.push(['next question', await f()]);
  await shot('keyboard-dates');
  for (const s of steps) console.error(s.join('  |  '));
  console.error('ARIA', (await page.locator('.qpanel').ariaSnapshot()).split('\n').slice(0, 14).join('\n'));
};
