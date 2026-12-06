/**
 * One motion grammar for the whole page. Three levels, and only the first is cinematic:
 *
 *   1. SCENE    naming or changing a destination; carrying it (and the chosen experiences) into the brief
 *   2. STEP     next question, detail sheet, mobile brief, entering review
 *   3. FEEDBACK focus, highlight, selection, add/remove, stepper, validation, button response
 *
 * Feedback is applied in the same frame as the input (CSS state, no waiting); scenes and steps start on the
 * next frame so the input's own paint is never held up by layout work. Every timeline can be completed or
 * reversed by the next input. Reduced motion keeps the same states with direct changes and short fades.
 */
export const T = {
  // level 3: feedback, mostly CSS transitions (see --t-feedback in global.css)
  feedback: 0.14,
  // level 2: steps
  step: 0.24,
  stepOverlap: 0.06,
  row: 0.32,
  sheet: 0.32,
  // level 1: scenes
  flight: 0.72, // the name travelling from the field to the centre, or from the centre into the brief
  build: 0.7,
  inkSpread: 1.5,
  // reduced motion: one short fade for everything
  fade: 0.18,
} as const;

/** moves between layouts: prompt start, soft landing */
export const EASE_MOVE = 'power3.inOut';
/** arrivals: decisive, decelerating */
export const EASE_IN = 'power3.out';
/** departures */
export const EASE_OUT = 'power2.in';

/** Destination scene timetable (seconds from the visitor's choice). Overlapping, not concatenated. */
export const PLACE_TIMES = {
  askOut: 0, // the question and its support text step back at once
  flight: 0, // the name leaves the field immediately
  ink: 0.12, // the wash begins under the arriving name
  open: 0.5, // the name settles and the composition opens around it
  paths: 0.62, // connections draw out from the name
  cards: 0.8, // experiences settle at the ends of the paths (stagger below)
  cardStagger: 0.06,
  actions: 1.0, // the next action appears within the finished composition
  settled: 1.45, // everything usable
} as const;

/** Yield to the browser so the input's feedback paints before heavier work runs. */
export function nextFrame(): Promise<void> {
  return new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0)));
}
