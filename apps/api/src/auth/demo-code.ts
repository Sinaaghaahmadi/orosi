/**
 * When may the fixed sign-in code (OTP_DEV_CODE) stand in for a real SMS code?
 *
 * - Development and tests: always (nothing is ever sent).
 * - A production build: only with DEMO_MODE=true, and only for a phone whose every building is a sandbox building
 *   (the sample buildings, slug `demo-…`, and the original Example Tower). A phone that belongs to, or is invited
 *   to, any real building gets a random code like everyone else, so turning DEMO_MODE on for a test drive never
 *   opens real residents' accounts to the published test code.
 */
export const isSandboxSlug = (slug: string) =>
  slug.startsWith('demo-') || slug === 'example-tower';

export function fixedCodeAllowed(
  env: { NODE_ENV?: string; DEMO_MODE?: string; VERCEL_ENV?: string },
  buildingSlugs: string[],
): boolean {
  if (env.VERCEL_ENV === 'production') return env.DEMO_MODE === 'true' && buildingSlugs.length > 0 && buildingSlugs.every(isSandboxSlug);
  if (env.NODE_ENV === 'development' || env.NODE_ENV === 'test') return true;
  // Unknown runtime modes follow the same restrictions as production.
  if (env.DEMO_MODE !== 'true') return false;
  return buildingSlugs.length > 0 && buildingSlugs.every(isSandboxSlug);
}
