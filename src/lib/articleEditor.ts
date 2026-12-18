import { hasBodyFaqs, translationTextError } from "../../public/article-languages.js";
import { normalizedSlug } from "@/lib/slugify";

type ArticleSaveFields = {
  title?: string | null;
  slug?: string | null;
  description?: string | null;
  content?: string | null;
  status?: string | null;
  language_code?: string;
  english_article_id?: string | null;
  meta_title?: string;
  meta_description?: string;
};

export const normalizeArticleSlug = (value: string | null | undefined) => normalizedSlug(value || "");

export function visibleArticleText(value: string | null | undefined) {
  return String(value || "")
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, " ")
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;|&#160;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;|&#34;/gi, "\"")
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/\s+/g, " ")
    .trim();
}

export function validateArticleSave(article: ArticleSaveFields, canPublish: boolean, isWriter = false) {
  if (!String(article.title || "").trim()) return "Add an article title.";
  if (!normalizeArticleSlug(article.slug)) return "Add a valid article slug.";
  if (normalizeArticleSlug(article.slug).length > 100) return "Keep the article slug within 100 characters.";
  if (article.status === "Published" && !canPublish) return "You do not have permission to publish this article.";
  // Review submissions are published on approval, so they need the same body checks.
  if (article.status !== "Published") return null;
  if (visibleArticleText(article.description).length < 10) return "Add a useful article description before publishing.";
  if (visibleArticleText(article.content).length < 20) return "Add article content before publishing.";
  if (hasBodyFaqs(article.content)) return "Move body FAQs into the dedicated FAQ fields before publishing.";
  if (article.language_code && article.language_code !== "en" && !article.english_article_id) return "Select the English original for this translation.";
  return translationTextError(article);
}
