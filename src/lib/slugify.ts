/**
 * Slug utilities - produce human-readable, URL-safe identifiers.
 *
 * Used when creating new colleges / courses / exams / articles so the
 * primary key in URLs and the database is something like
 *   "iit-delhi-7f3a"  instead of  "65b90f6e-4547-4a60-88ff-b2b5e8308a3a"
 *
 * - Stable, predictable casing (lowercase, kebab-case)
 * - Strips Indian punctuation, ampersands, accents
 * - Appends a 4-char base36 suffix to avoid collisions while keeping it short
 */

export function normalizedSlug(input: string): string {
  return (input || "")
    .toString()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")  // strip accents
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

export function slugify(input: string): string {
  return normalizedSlug(input).slice(0, 60).replace(/-+$/, "");
}

/** Article titles need room for a complete search intent, ending at a word. */
export function articleSlugify(input: string): string {
  const normalized = normalizedSlug(input);
  if (normalized.length <= 100) return normalized;
  const boundary = normalized.lastIndexOf("-", 100);
  return normalized.slice(0, boundary > 40 ? boundary : 100).replace(/-+$/, "");
}

/** Keep a slug in sync with its source until an editor manually changes it. */
export function syncAutoSlug(currentSlug: string | null | undefined, previousSource: string | null | undefined, nextSource: string): string {
  const current = (currentSlug || "").trim();
  const previousAutoSlug = slugify(previousSource || "");
  return !current || current === previousAutoSlug ? slugify(nextSource) : current;
}

/** Preserve an editor's chosen article URL while updating untouched auto slugs. */
export function syncArticleAutoSlug(currentSlug: string | null | undefined, previousSource: string | null | undefined, nextSource: string): string {
  const current = (currentSlug || "").trim();
  const previousAutoSlug = articleSlugify(previousSource || "");
  return !current || current === previousAutoSlug ? articleSlugify(nextSource) : current;
}

/** Slug + 4-char random suffix (base36). Falls back to "item" if name empty. */
export function readableSlug(name: string): string {
  const base = slugify(name) || "item";
  const suffix = Math.random().toString(36).slice(2, 6);
  return `${base}-${suffix}`;
}
