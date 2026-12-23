// Legacy generated catalogue placeholders are not ready for public discovery.
// Keep their records accessible while editors replace them with real material.
export function isGeneratedStudyPlaceholderSlug(value?: string) {
  return /^seed-(?:prog|univ|subj)-[a-z0-9-]+$/.test(value || "");
}

type SchoolChapter = { id?: string | null; slug?: string | null; name?: string | null; description?: string | null };
type SchoolResource = {
  chapter_id?: string | null;
  title?: string | null;
  file_url?: string | null;
  description?: string | null;
  content_html?: string | null;
};

// The old school catalogue seeded chapter names and slugs with this exact
// mechanical pattern. A normal chapter with a numbered title remains visible.
export function isGeneratedSchoolChapter(chapter: SchoolChapter, subjectSlug?: string) {
  if (!subjectSlug) return false;
  const prefix = `${subjectSlug}-ch-`;
  const slug = chapter.slug || "";
  return slug.startsWith(prefix)
    && /^\d+$/.test(slug.slice(prefix.length))
    && /^Chapter \d+ - .+ Topic \d+$/i.test(chapter.name || "");
}

export function isGeneratedSchoolResource(resource: SchoolResource) {
  return /^Seed Resource(?:\s+\d+)?(?:\s+-\s+.+)?$/i.test((resource.title || "").trim());
}

export function hasSubstantiveStudyDescription(value?: string | null) {
  return (value || "")
    .replace(/<[^>]*>/g, " ")
    .replace(/&(?:nbsp|#0*160|#x0*a0);/gi, " ")
    .replace(/\s+/g, " ")
    .trim().length >= 160;
}

export function hasActionableStudyUrl(value?: string | null) {
  const url = (value || "").trim();
  if (!/^(?:https?:\/\/[^\s]+|\/(?!\/)[^\s]+)$/i.test(url)) return false;
  try {
    const parsed = new URL(url, "https://dekhocampus.com");
    const host = parsed.hostname.toLowerCase();
    if (["example.com", "example.org", "example.net", "example.edu"].some((domain) => host === domain || host.endsWith(`.${domain}`))) return false;
    if (["placeholder.dekhocampus.com", "localhost", "127.0.0.1"].includes(host)) return false;
    if (["www.africau.edu", "africau.edu"].includes(host) && parsed.pathname === "/images/default/sample.pdf") return false;
    if (/^\/seed\/resource-\d+\.pdf$/i.test(parsed.pathname)) return false;
    return true;
  } catch {
    return false;
  }
}

export function hasMeaningfulSchoolResource(resource: SchoolResource) {
  return !isGeneratedSchoolResource(resource) && (
    hasActionableStudyUrl(resource.file_url)
    || hasSubstantiveStudyDescription(resource.description)
    || hasSubstantiveStudyDescription(resource.content_html)
  );
}

// A chapter needs its own explanation or a usable resource assigned to that
// chapter. Subject-wide resources cannot substantiate every listed chapter.
export function isMeaningfulSchoolChapter(chapter: SchoolChapter, resources: SchoolResource[], subjectSlug?: string) {
  if (isGeneratedSchoolChapter(chapter, subjectSlug)) return false;
  if (hasSubstantiveStudyDescription(chapter.description)) return true;
  return Boolean(chapter.id && resources.some((resource) => resource.chapter_id === chapter.id
    && hasMeaningfulSchoolResource(resource)));
}
