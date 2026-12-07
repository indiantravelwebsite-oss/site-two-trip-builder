// Before/after boards for the review: the same named state, same viewport, side by side.
// Reads artifacts/compare/{before,after}/<viewport>/ (tests/scenarios/matrix.mjs) and writes docs/evidence/review/.
import sharp from 'sharp';
import { readdirSync, existsSync, mkdirSync } from 'node:fs';
const C = 'artifacts/compare';
// PASS=2 compares the continuity pass with the branch head it started from
const PASS2 = process.env.PASS === '2';
const OUT = PASS2 ? 'docs/evidence/continuity' : 'docs/evidence/review';
const [BEFORE, AFTER] = PASS2 ? ['before2', 'after2'] : ['before', 'after'];
const [HB, HA] = PASS2 ? ['BEFORE (2f812c2)', 'AFTER (continuity pass)'] : ['BEFORE (main)', 'AFTER (review/seamless-journey)'];
mkdirSync(OUT, { recursive: true });
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
/** first file in a viewport folder whose name starts with prefix */
const find = (label, vp, prefix, nth = 0) => {
  const dir = `${C}/${label}/${vp}`;
  if (!existsSync(dir)) return null;
  const f = readdirSync(dir).filter((n) => n.startsWith(prefix)).sort()[nth];
  return f ? `${dir}/${f}` : null;
};
const text = (w, h, s, size = 17, color = '#463f36', weight = 400) => Buffer.from(`<svg width="${w}" height="${h}"><text x="0" y="${Math.round(h * 0.72)}" font-family="Helvetica" font-size="${size}" font-weight="${weight}" fill="${color}">${esc(s)}</text></svg>`);

async function board(file, title, rows, cellW = 760) {
  const W = cellW * 2 + 60, pad = 20;
  const parts = [{ input: text(W, 56, title, 28, '#1c1915'), left: pad, top: 10 }];
  parts.push({ input: text(cellW, 30, HB, 14, '#96391e', 700), left: pad, top: 66 }, { input: text(cellW, 30, HA, 14, '#96391e', 700), left: pad + cellW + 20, top: 66 });
  let y = 100;
  for (const r of rows) {
    const pair = [find(BEFORE, r.vp, r.before ?? r.state, r.nb ?? 0), find(AFTER, r.vp, r.state, r.na ?? 0)];
    if (!pair[1]) { console.warn('missing after', r.vp, r.state); continue; }
    let h = 0;
    for (let i = 0; i < 2; i++) {
      const f = pair[i];
      const x = pad + i * (cellW + 20);
      if (!f) { parts.push({ input: text(cellW, 30, 'not captured in the original build', 15, '#6b6256'), left: x, top: y + 20 }); continue; }
      const m = await sharp(f).metadata();
      const crop = r.maxH && m.height / m.width * cellW > r.maxH ? { left: 0, top: 0, width: m.width, height: Math.round(r.maxH * m.width / cellW) } : null;
      let img = sharp(f); if (crop) img = img.extract(crop);
      const ih = Math.round(((crop ? crop.height : m.height) * cellW) / m.width);
      parts.push({ input: await img.resize(cellW, ih).toBuffer(), left: x, top: y });
      h = Math.max(h, ih);
    }
    parts.push({ input: text(W, 30, `${r.label}  ·  ${r.vp}${r.size ? ' ' + r.size : ''}`, 16), left: pad, top: y + h + 4 });
    y += h + 46;
  }
  await sharp({ create: { width: W, height: y + 10, channels: 3, background: '#f3ede2' } }).composite(parts).jpeg({ quality: 80 }).toFile(`${OUT}/${file}`);
  console.log('wrote', `${OUT}/${file}`);
}
const S = { 'desktop-nowebgl': '1440×900, no WebGL', 'phone-nowebgl': '390×844, no WebGL', wide: '1920×1080', desktop: '1440×900', laptop: '1280×720', tablet: '820×1180', phone: '390×844', 'desktop-reduced': '1440×900, reduced motion', 'phone-reduced': '390×844, reduced motion' };
const R = (vp, state, label, extra = {}) => ({ vp, state, label, size: S[vp], ...extra });

if (PASS2) {
  const all = (state, label) => ['wide', 'desktop', 'laptop', 'tablet', 'phone'].map((vp) => R(vp, state, `${label}`));
  await board('01-hero-and-reveal.jpg', 'Initial hero, mid-reveal, settled destination', [
    R('desktop', '01-hero', 'Initial hero'), R('desktop', '06-reveal', 'Mid-reveal (about 0.9 s)', { nb: 2, na: 2 }), R('desktop', '07-place-final', 'Settled'),
    R('phone', '06-reveal', 'Phone, mid-reveal', { nb: 3, na: 3 }), R('phone', '07-place-final', 'Phone, settled'),
  ], 640);
  await board('02-settled-at-five-widths.jpg', 'Settled destination (Japan), each size checked individually', all('07-place-final', 'Settled'), 640);
  await board('03-zero-one-many.jpg', 'Zero, one and two experiences chosen; a choice in flight toward Build my trip', [
    R('desktop', '07-place-final', 'None chosen'), R('desktop', '09a-selecting', 'One, mid-flight (about 0.12 s after the press)', { before: '09-experience-selected' }),
    R('desktop', '09-experience-selected', 'One chosen'), R('desktop', '09b-two-selected', 'Two chosen', { before: '09-experience-selected' }),
    R('phone', '09b-two-selected', 'Phone, two chosen', { before: '09-experience-selected' }), R('laptop', '09b-two-selected', 'Short laptop, two chosen', { before: '09-experience-selected' }),
  ], 640);
  await board('04-names-and-photos.jpg', 'Short and long names; light, dark, catalogue and absent photographs; one experience', [
    R('desktop', '40-place-light', 'Light photograph (Switzerland)'), R('desktop', '40-place-dark', 'Dark photograph (Japan)'),
    R('desktop', '40-place-long-name', 'Long name, no photograph (Dominican Republic)'), R('desktop', '40-place-catalogue', 'Catalogue image (United States)'),
    R('desktop', '40-place-one', 'Short name, one experience (Belize)'), R('laptop', '40-place-long-name', 'Long name at 1280×720'), R('phone', '40-place-long-name', 'Long name on a phone'),
  ], 640);
  await board('05-hero-to-builder.jpg', 'Hero to builder with the chosen experiences carried into the brief', [
    R('desktop', '12-to-builder', 'About 0.12 s', { nb: 0, na: 0 }), R('desktop', '12-to-builder', 'About 0.3 s', { nb: 1, na: 1 }), R('desktop', '12-to-builder', 'About 0.5 s', { nb: 2, na: 2 }),
    R('desktop', '13-q-origin', 'Settled: the first new question', { before: '13-q-origin' }), R('phone', '12-to-builder', 'Phone, about 0.3 s', { nb: 1, na: 1 }), R('phone', '13-q-origin', 'Phone, settled'),
  ], 640);
  await board('06-questions-and-brief.jpg', 'Every question and the brief after each answer (shown before Continue)', [
    R('desktop', '15-origin-answered', 'Departure: the route'), R('desktop', '17-dates-answered', 'Dates: the route gets its span'), R('desktop', '19-party-answered', 'Travellers'),
    R('desktop', '21-travel-answered', 'Flights and stay'), R('desktop', '23-papers-answered', 'Passport and visa'), R('desktop', '26-contact-error', 'Contact, with a validation error'),
    R('desktop', '27-review', 'Review'), R('desktop', '28-edit', 'Edit from review'), R('desktop', '32-done', 'Received for review (test environment)'),
  ], 640);
  await board('07-phone-builder.jpg', 'Phone builder: live summary, keyboard, full brief, review, sent', [
    R('phone', '15-origin-answered', 'Live summary follows the answer'), R('phone', '24b-phone-keyboard', 'Keyboard open (emulated 390×470)', { before: '05-phone-keyboard' }),
    R('phone', '25-phone-brief', 'Full brief'), R('phone', '27-review', 'Review'), R('phone', '32-done', 'Sent'),
  ], 420);
  await board('08-atlas.jpg', 'Atlas: bounded index with letter waypoints, chosen place, type-led feature', [
    R('desktop', '50-atlas', 'Desktop'), R('desktop', '58a-atlas-chosen', 'Chosen (Morocco)'), R('desktop', '51-atlas-full', 'Whole section', { maxH: 1200 }),
    R('phone', '58a-atlas-chosen', 'Phone, chosen'), R('phone', '51-atlas-full', 'Phone, whole section', { maxH: 1600 }),
  ], 640);
  await board('09-without-webgl.jpg', 'No WebGL: the static photograph with the same paper clearings', [
    R('desktop-nowebgl', '07-place-final', 'Settled'), R('desktop-nowebgl', '09b-two-selected', 'Two chosen', { before: '09-experience-selected' }), R('desktop-nowebgl', '13-q-origin', 'Builder'),
    R('desktop-nowebgl', '40-place-light', 'Light photograph'), R('desktop-nowebgl', '40-place-catalogue', 'Catalogue image'),
    R('phone-nowebgl', '07-place-final', 'Phone, settled'), R('phone-nowebgl', '40-place-dark', 'Phone, dark photograph'),
  ], 640);
  await board('10-failure-late-reduced.jpg', 'Failed images, a late photograph, reduced motion, history and destination change', [
    R('desktop', '70-image-failure-place', 'Every image blocked'), R('desktop', '71-image-failure-builder', 'Images blocked, builder'),
    R('desktop', '70c-late-image-waiting', 'Photograph 3 s late: waiting'), R('desktop', '70d-late-image-arrived', 'Photograph arrived'),
    R('desktop-reduced', '07-place-final', 'Reduced motion, settled'), R('desktop-reduced', '09-experience-selected', 'Reduced motion, chosen'),
    R('desktop', '74-history-back', 'Browser Back'), R('desktop', '76-changed-destination', 'Destination changed in the builder'),
  ], 640);
  process.exit(0);
}
await board('01-hero-and-autocomplete.jpg', 'Hero: untouched, suggestions, keyboard highlight, no match', [
  R('desktop', '01-hero', 'Untouched hero'), R('desktop', '02-hero-suggestions', 'Typing "Ja": suggestions'),
  R('desktop', '03-hero-keyboard', 'Keyboard highlight'), R('desktop', '04-hero-no-match', 'No match'),
], 640);
await board('02-hero-phone-keyboard.jpg', 'Phone hero, suggestions and software keyboard (emulated: visual viewport 390×470)', [
  R('phone', '02-hero-suggestions', 'Suggestions on a phone'), R('phone', '05-phone-keyboard', 'Keyboard open (emulated by shrinking the viewport)'),
], 420);
await board('03-reveal-sequence.jpg', 'Destination reveal, sampled after Enter (timestamps are approximate; see the videos for timing)', [
  R('desktop', '06-reveal', 'About 0.15 s', { nb: 0, na: 0 }), R('desktop', '06-reveal', 'About 0.45 s', { nb: 1, na: 1 }),
  R('desktop', '06-reveal', 'About 0.9 s', { nb: 2, na: 2 }), R('desktop', '06-reveal', 'About 1.4 s', { nb: 3, na: 3 }),
  R('desktop', '07-place-final', 'Settled'),
], 640);
await board('04-composition-by-size.jpg', 'Settled destination composition (Japan) at every size', [
  R('wide', '07-place-final', 'Wide'), R('desktop', '07-place-final', 'Desktop'), R('laptop', '07-place-final', 'Short laptop'),
  R('tablet', '07-place-final', 'Portrait tablet'), R('phone', '07-place-final', 'Phone'),
], 640);
await board('05-destination-edge-cases.jpg', 'Light photo, dark photo, long name without a photo, catalogue image, one experience', [
  R('desktop', '40-place-light', 'Light photograph (Switzerland)'), R('desktop', '40-place-dark', 'Dark photograph (Japan)'),
  R('desktop', '40-place-long-name', 'Long name, no photograph (Dominican Republic)'), R('desktop', '40-place-catalogue', 'Catalogue stand-in image (United States)'),
  R('desktop', '40-place-one', 'One experience (Belize)'),
], 640);
await board('06-experiences.jpg', 'Experience detail, selected state, all experiences', [
  R('desktop', '08-detail-sheet', 'Detail sheet from a card'), R('desktop', '09-experience-selected', 'Selected (In your trip)'),
  R('desktop', '10-see-all', 'See all'), R('phone', '08-detail-sheet', 'Detail on a phone'), R('phone', '09-experience-selected', 'Selected on a phone'),
], 640);
await board('07-into-the-builder.jpg', 'Destination into the trip brief: title and photos carried into the folio', [
  R('desktop', '12-to-builder', 'About 0.12 s after Build my trip', { nb: 0, na: 0 }), R('desktop', '12-to-builder', 'About 0.3 s', { nb: 1, na: 1 }),
  R('desktop', '12-to-builder', 'About 0.5 s', { nb: 2, na: 2 }), R('desktop', '13-q-origin', 'Settled: first question'),
  R('phone', '12-to-builder', 'Phone, about 0.3 s', { nb: 1, na: 1 }), R('phone', '13-q-origin', 'Phone, settled'),
], 640);
await board('08-questions-and-brief.jpg', 'Each answer and the brief it changes (answers shown before Continue)', [
  R('desktop', '15-origin-answered', 'Departure chosen: the route appears'), R('desktop', '17-dates-answered', 'Dates chosen: the span appears'),
  R('desktop', '19-party-answered', 'Travellers'), R('desktop', '21-travel-answered', 'Flights and stay'), R('desktop', '23-papers-answered', 'Passport and visa'),
  R('phone', '19-party-answered', 'Phone: the summary bar follows each answer'), R('phone', '25-phone-brief', 'Phone: the brief opened from the bar'),
], 640);
await board('09-review-edit-error-success.jpg', 'Validation, review, edit, failure and success (test environment)', [
  R('desktop', '14-origin-error', 'Validation error'), R('desktop', '27-review', 'Review'), R('desktop', '28-edit', 'Edit from review'),
  R('desktop', '30-send-error', 'Server error, answers kept'), R('desktop', '32-done', 'Accepted by the server'), R('phone', '32-done', 'Accepted, phone'),
], 640);
await board('10-atlas.jpg', 'Destination atlas', [
  R('desktop', '50-atlas', 'Desktop on arrival'), R('desktop', '51-atlas-full', 'Desktop, whole section', { maxH: 1100 }),
  R('desktop', '58a-atlas-chosen', 'A place chosen in the index', { before: '58-atlas-entry' }), R('desktop', '58-atlas-entry', 'Its journey, opened as a dialog'),
  R('phone', '51-atlas-full', 'Phone, whole section', { maxH: 1400 }), R('phone', '58a-atlas-chosen', 'Phone: the feature opens under the name', { before: '58-atlas-entry' }),
], 640);
await board('11-featured-faq-closing.jpg', 'Begin with an experience, practical questions, closing invitation', [
  R('desktop', '53-featured-full', 'Featured experiences (whole section; later cards fade in on scroll)', { maxH: 1300 }),
  R('phone', '53-featured-full', 'Phone', { maxH: 1500 }), R('desktop', '57-anchor-jump', 'Direct jump to the questions'),
  R('desktop', '56-closing', 'Closing and footer'), R('desktop', '60-featured-entry', 'Featured experience entry'),
], 640);
await board('12-sizes-motion-failure.jpg', 'Short laptop, tablet, phone, reduced motion, failed images, resume and history', [
  R('laptop', '13-q-origin', 'Short laptop builder'), R('tablet', '13-q-origin', 'Tablet builder'),
  R('desktop-reduced', '07-place-final', 'Reduced motion: same states, direct changes'), R('desktop', '70-image-failure-place', 'Every image blocked'),
  R('desktop', '71-image-failure-builder', 'Images blocked, builder'), R('desktop', '72-resume', 'Returning visitor'),
  R('desktop', '74-history-back', 'Browser Back'), R('desktop', '76-changed-destination', 'Destination changed in the builder'),
], 640);
