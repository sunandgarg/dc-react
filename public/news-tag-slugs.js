// Keep public tag URLs aligned with the sitemap publisher. Stored article tags
// are legacy free text, so a slug alone cannot recover every original value.
export function newsTagSlug(value) {
  const tag = String(value || "").trim();
  if (!tag || tag.length > 80 || /(?:https?:\/\/|\/storage\/|@)/i.test(tag)) return null;
  const slug = tag.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  return slug && slug.length <= 80 ? slug : null;
}

const ACRONYMS = new Set([
  "ai", "bba", "bca", "cbse", "clat", "cuet", "gk", "icse", "iit", "iiit",
  "isc", "jee", "mba", "mbbs", "mca", "neet", "nit", "nta", "pg", "phd",
  "pyq", "ssc", "ug", "ugc", "upsc", "ux",
]);

export function newsTagLabel(value) {
  const slug = newsTagSlug(value);
  if (!slug) return "";
  return slug.split("-").map((word) => ACRONYMS.has(word)
    ? word.toUpperCase()
    : `${word[0].toUpperCase()}${word.slice(1)}`).join(" ");
}

export function newsTagCandidates(value) {
  const slug = newsTagSlug(value);
  if (!slug) return [];
  const words = slug.split("-");
  const titleWords = words.map((word) => `${word[0].toUpperCase()}${word.slice(1)}`);
  const acronymWords = newsTagLabel(slug).split(" ");
  const raw = String(value).trim();
  return [...new Set([
    ...(newsTagSlug(raw) === slug ? [raw] : []),
    slug,
    words.join(" "),
    titleWords.join(" "),
    acronymWords.join(" "),
    words.join(" ").toUpperCase(),
    ...(words.length > 1 ? [`${acronymWords[0]} & ${acronymWords.slice(1).join(" ")}`] : []),
    ...(words.length === 2 ? [`${acronymWords[0]}/${acronymWords[1]}`] : []),
  ])].slice(0, 8);
}

export function newsTagFilter(value) {
  const candidates = newsTagCandidates(value);
  return candidates.length ? `(${candidates.map((tag) => `tags.cs.${JSON.stringify([tag])}`).join(",")})` : null;
}
