/**
 * Brand label. No brand identity exists for Site 2 yet (the folder was empty; Site 1 uses the same
 * convention with "Site One"). Every template reads the name from here, so the real name replaces it
 * in one place. Nothing is designed around these letters.
 */
export const BRAND = {
  name: 'Site Two',
  legalName: 'Site Two (company name pending)',
  /** What the service is, in one line, used in meta description and footer. */
  promise: 'Tell us where you want to go. A planner shapes the trip and prices it for you.',
} as const;
