// Builds labelled evidence boards in docs/evidence/ from screenshots and demo-video frames.
import sharp from 'sharp';
import { execFileSync } from 'node:child_process';
import { readFileSync, readdirSync } from 'node:fs';
const S = 'artifacts/shots/';
const find = (prefix) => { const f = readdirSync(S).find((n) => n.startsWith(prefix)); if (!f) throw new Error('missing ' + prefix); return S + f; };
const mk = JSON.parse(readFileSync('artifacts/video/demo-desktop.marks.json', 'utf8'));
const mp = JSON.parse(readFileSync('artifacts/video/demo-phone.marks.json', 'utf8'));
const frame = (video, t) => execFileSync('ffmpeg', ['-loglevel', 'error', '-ss', t.toFixed(2), '-i', video, '-frames:v', '1', '-f', 'image2pipe', '-vcodec', 'png', '-'], { maxBuffer: 1 << 27 });
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
async function board(out, title, rows) {
  const W = 1800, pad = 18, labelH = 34;
  const parts = []; let y = 70;
  parts.push({ input: Buffer.from(`<svg width="${W}" height="60"><text x="${pad}" y="42" font-family="Georgia" font-size="30" fill="#1c1915">${esc(title)}</text></svg>`), left: 0, top: 0 });
  for (const row of rows) {
    const n = row.length; const tall = row.some((p) => p.tall);
    const cellW = Math.floor((W - pad * (n + 1)) / n);
    let rowH = 0;
    for (let i = 0; i < n; i++) {
      const p = row[i];
      const src = typeof p.src === 'string' ? p.src : p.src;
      const meta = await sharp(src).metadata();
      const w = p.tall ? Math.min(cellW, Math.round(cellW * 0.62)) : cellW;
      const h = Math.round(w * meta.height / meta.width);
      const img = await sharp(src).resize(w, h).toBuffer();
      const x = pad + i * (cellW + pad) + Math.round((cellW - w) / 2);
      parts.push({ input: img, left: x, top: y });
      parts.push({ input: Buffer.from(`<svg width="${cellW}" height="${labelH}"><text x="0" y="22" font-family="Helvetica" font-size="17" fill="#463f36">${esc(p.label)}</text></svg>`), left: pad + i * (cellW + pad), top: y + h + 6 });
      rowH = Math.max(rowH, h + labelH + 10);
    }
    y += rowH + 14;
    void tall;
  }
  await sharp({ create: { width: W, height: y + 10, channels: 3, background: '#f3ede2' } }).composite(parts).jpeg({ quality: 78 }).toFile(out);
  console.log('wrote', out);
}
const D = 'artifacts/video/demo-desktop.webm', P = 'artifacts/video/demo-phone.webm';
await board('docs/evidence/01-hero-and-autocomplete.jpg', 'Untouched homepage and the destination field', [
  [{ src: find('home-desktop-01'), label: 'Untouched homepage, desktop' }, { src: find('home-desktop-02'), label: 'Autocomplete: "ja"' }],
  [{ src: find('home-desktop-03'), label: 'Keyboard: highlighted option (aria-activedescendant)' }, { src: find('home-desktop-04'), label: 'No match' }],
  [{ src: find('home-phone-01'), label: 'Phone, untouched', tall: true }, { src: find('home-phone-02'), label: 'Phone, autocomplete', tall: true }, { src: find('home-phone-04'), label: 'Phone, no match', tall: true }],
]);
await board('docs/evidence/02-ink-reveal.jpg', 'Destination selected: the ink reveal, first, middle and settled frames', [
  [0.15, 0.55, 1.0].map((d, i) => ({ src: frame(D, mk.select + d), label: ['First: the typed name lifts out of the field', 'Middle: ink spreads under the name as it lands', 'Name at the exact centre, pull-back under way'][i] })),
  [{ src: frame(D, mk.select + 1.7), label: 'Paths draw out from the name' }, { src: frame(D, mk.select + 3.6), label: 'Settled: three real experiences, actions' }],
  [0.2, 0.8, 1.5, 2.4, 3.6].map((d, i) => ({ src: frame(P, mp.select + d), label: ['Phone: lift-off', 'Ink spreading', 'Name at the centre', 'Lifts to make room', 'Settled: vertical path'][i], tall: true })),
]);
await board('docs/evidence/03-experiences.jpg', 'Sparse composition, experience detail and selection', [
  [{ src: find('states-desktop-02'), label: 'A long name: cards placed around it by measurement' }, { src: find('detail-desktop-01'), label: 'Detail sheet: the record\'s own text, location, entry' }],
  [{ src: find('detail-desktop-02'), label: 'Added: control and count update, announced' }, { src: find('detail-desktop-03'), label: '"See all 15 experiences"' }],
  [{ src: find('detail-phone-01'), label: 'Phone: detail as a bottom sheet', tall: true }, { src: find('detail-phone-03'), label: 'Phone: all experiences', tall: true }],
]);
await board('docs/evidence/04-into-the-folio.jpg', 'From the composition into the builder: first, middle and final frames', [
  [0.12, 0.45, 0.75, 1.8].map((d, i) => ({ src: frame(D, mk.build + d), label: ['First: the composition starts to rearrange', 'Name and chosen photographs travel', 'Landing in the folio heading and inserts', 'Final: question beside the live folio'][i] })),
  [0.15, 0.45, 0.75, 1.8].map((d, i) => ({ src: frame(P, mp.build + d), label: ['Phone: first', 'Name and photographs travel', 'Into the summary bar', 'Final: question first'][i], tall: true })),
]);
await board('docs/evidence/05-questions.jpg', 'One topic at a time; each answer changes the folio', [
  [{ src: find('journey-desktop-01'), label: 'Departure city' }, { src: find('journey-desktop-02'), label: 'Validation: Continue with nothing chosen' }, { src: find('journey-desktop-04'), label: 'Dates: route mark added, nights shown' }],
  [{ src: find('journey-desktop-05'), label: 'Travellers: dates span added' }, { src: find('journey-desktop-06'), label: 'Flights & stay' }, { src: find('journey-desktop-07'), label: 'Passport & visa (late-stage question)' }],
  [{ src: find('journey-desktop-08'), label: 'Contact: field-specific error' }, { src: find('journey-phone-03'), label: 'Phone: dates', tall: true }, { src: find('journey-phone-06'), label: 'Phone: flights & stay', tall: true }],
]);
await board('docs/evidence/06-edit-and-change.jpg', 'Editing an earlier answer; changing the destination', [
  [{ src: find('journey-desktop-10'), label: 'Edited travellers from review (2 -> 3 adults), back at review' }, { src: find('stress-desktop-03'), label: 'Changing destination: the note before choosing' }],
  [{ src: find('stress-desktop-04'), label: 'After: Japan\'s experiences and visa answer removed, the rest kept' }, { src: find('stress-desktop-01'), label: 'After a burst of select/Back/Forward: nothing stranded' }],
]);
await board('docs/evidence/07-review-and-submission.jpg', 'Review, failures and a verified success', [
  [{ src: find('journey-desktop-09'), label: 'Review: the folio is the main surface, every field editable' }, { src: find('failures-desktop-02'), label: 'Server error: answers kept, retry' }, { src: find('failures-desktop-03'), label: 'Connection dropped: retry is safe' }],
  [{ src: find('failures-desktop-04'), label: 'An experience withdrawn (409): removed and explained' }, { src: find('failures-desktop-05'), label: 'Sending: one request for three clicks' }, { src: find('journey-desktop-12'), label: 'Success, only after the server accepted it' }],
  [{ src: 'docs/evidence/admin-detail.jpg', label: 'The same request in the existing AtlasDore admin (test database)' }, { src: find('journey-phone-12'), label: 'Phone: success', tall: true }, { src: find('stress-desktop-02'), label: 'Image failed: paper-and-type state' }],
]);
await board('docs/evidence/08-rest-of-homepage.jpg', 'Destination index, experience-led entry, how it works, questions, closing', [
  [{ src: find('lower-desktop-01'), label: 'Atlas: hover/focus previews the place' }, { src: find('entries-desktop-02'), label: 'Atlas entry opens the stage as a dialog' }, { src: find('lower-desktop-02'), label: 'Begin with an experience' }],
  [{ src: find('entries-desktop-03'), label: 'Experience entry: builder with it chosen' }, { src: find('lower-desktop-03'), label: 'How it works: the folio gains detail' }, { src: find('lower-desktop-04'), label: 'Practical questions' }],
  [{ src: find('lower-desktop-05'), label: 'Closing call to action and footer' }, { src: find('entries-desktop-04'), label: 'Closing CTA opens the builder (dialog)' }, { src: find('lower-phone-01'), label: 'Phone: vertical atlas', tall: true }],
]);
await board('docs/evidence/09-viewports.jpg', 'Wide desktop, small laptop, portrait tablet, phone', [
  [{ src: find('states-wide-02'), label: '1920×1080 composition' }, { src: find('states-wide-03'), label: '1920×1080 builder' }],
  [{ src: find('states-laptop-02'), label: '1280×720 composition (compact)' }, { src: find('states-laptop-03'), label: '1280×720 builder' }],
  [{ src: find('states-tablet-02'), label: '820×1180 composition', tall: true }, { src: find('states-tablet-03'), label: '820×1180 builder', tall: true }, { src: find('states-tablet-05'), label: '820×1180 review', tall: true }, { src: find('journey-phone-09'), label: '390×844 review', tall: true }],
]);
