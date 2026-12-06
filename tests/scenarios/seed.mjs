// A complete draft, as the journey stores it, for tests that start at review.
export const seedDraft = (overrides = {}) => {
  const d = (n) => { const x = new Date(); x.setDate(x.getDate() + n); return x.toISOString().slice(0, 10); };
  return {
    destination: 'japan', activities: ['3fdbda9a-a31c-4c81-a903-f82390ff0871'], origin: 'Delhi, India', startDate: d(90), endDate: d(99),
    adults: 2, kids: 0, airline: 'Air India', flightClass: 'Business', hotel: '5 Star', nationality: 'Indian', nationalityOther: '', visa: 'Available',
    done: { place: true, experiences: true, origin: true, dates: true, party: true, travel: true, papers: true, contact: true }, ...overrides,
  };
};
export const seedContact = (email) => ({ name: 'Failure Path Test', email, phoneCode: '+91', phone: '9000000001' });
export async function seed(page, BASE, draft, contact) {
  await page.goto(BASE + '/', { waitUntil: 'networkidle' });
  await page.evaluate(([d, c]) => { localStorage.setItem('site2.trip.v1', JSON.stringify(d)); sessionStorage.setItem('site2.contact.v1', JSON.stringify(c)); }, [draft, contact]);
}
