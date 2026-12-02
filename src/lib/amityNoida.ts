export const AMITY_NOIDA_APPLY_URL = "https://noida.amity.edu/admission-open/?utm_source=dekhocampus&utm_medium=website&utm_campaign=news";
export const AMITY_NOIDA_ARTICLE_URL = "https://noida.amity.edu/admission-open/";

export function isAmityNoidaCollege(slug?: string | null) {
  return /^amity-university-noida(?:-\d+)?$/.test(String(slug || ""));
}

export function isAmityNoidaArticle(slug?: string | null, title?: string | null) {
  return /^amity-(?:university-)?noida-/.test(String(slug || ""))
    || /\bamity\s+(?:university\s+)?noida\b/i.test(String(title || ""));
}

export function isAmityNoidaPage(pathname?: string) {
  const [, section, slug] = (pathname || "").split("/");
  return (section === "news" && isAmityNoidaArticle(slug)) || (section === "colleges" && isAmityNoidaCollege(slug));
}
