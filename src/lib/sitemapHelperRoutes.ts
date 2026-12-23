/**
 * Interactive helper state URLs are shareable presets, not independent
 * editorial landing pages. Keep the preferred tool landing pages in the
 * sitemap and leave these presets accessible to people who have a link.
 */
export const NON_INDEXABLE_HELPER_ROOTS = [
  "/achieve-target",
  "/roadmap",
  "/dream-college-roadmap",
] as const;

export const NON_INDEXABLE_HELPER_DETAIL_ROOTS = [
  "/lock-target",
  ...NON_INDEXABLE_HELPER_ROOTS,
  "/resources",
  "/eligibility-checker",
  "/college-predictor",
] as const;

export function isNonIndexableHelperSitemapPath(rawPath: string): boolean {
  const path = rawPath.split(/[?#]/, 1)[0].replace(/\/+$/, "") || "/";
  if (path === "/tools/lock-target") return true;
  if (NON_INDEXABLE_HELPER_ROOTS.some((root) => path === root)) return true;
  return NON_INDEXABLE_HELPER_DETAIL_ROOTS.some((root) => path.startsWith(`${root}/`));
}
