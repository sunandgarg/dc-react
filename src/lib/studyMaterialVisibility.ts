// Legacy generated catalogue placeholders are not ready for public discovery.
// Keep their records accessible while editors replace them with real material.
export function isGeneratedStudyPlaceholderSlug(value?: string) {
  return /^seed-(?:prog|univ|subj)-[a-z0-9-]+$/.test(value || "");
}
