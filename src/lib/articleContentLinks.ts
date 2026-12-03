import { isPdfUrl } from "@/lib/documentViewer";
import { isAmityNoidaPage } from "@/lib/amityNoida";

export type ArticleLinkMode = "default" | "require" | "direct";
export type ArticleContentLink = { index: number; text: string; href: string; mode: ArticleLinkMode };

const SOCIAL_HOSTS = ["x.com", "twitter.com", "facebook.com", "instagram.com", "youtube.com", "youtu.be", "linkedin.com", "tiktok.com", "pinterest.com", "snapchat.com", "threads.net", "reddit.com", "whatsapp.com", "wa.me", "telegram.me", "t.me", "discord.com", "discord.gg", "bsky.app", "mastodon.social"];

export function isSocialArticleLink(href: string) {
  try {
    const { hostname } = new URL(href, "https://dekhocampus.com");
    return SOCIAL_HOSTS.some((host) => hostname === host || hostname.endsWith(`.${host}`));
  } catch { return false; }
}

export function normalizeArticleLinkUrl(value: string) {
  const href = String(value || "").trim();
  if (!href || href === "https://") return "";
  if (/^(?:https?:|mailto:|tel:|\/|#|\.\.?\/)/i.test(href)) return href;
  if (/^[a-z0-9.-]+\.[a-z]{2,}(?:[/?#].*)?$/i.test(href)) return `https://${href}`;
  return "";
}

export function listArticleContentLinks(html: string): ArticleContentLink[] {
  if (typeof document === "undefined") return [];
  const root = document.createElement("div");
  root.innerHTML = html;
  return Array.from(root.querySelectorAll<HTMLAnchorElement>("a[href]"), (anchor, index) => ({
    index,
    text: anchor.textContent?.replace(/\s+/g, " ").trim() || anchor.querySelector("img")?.alt || "Image or icon link",
    href: anchor.getAttribute("href") || "",
    mode: anchor.hasAttribute("data-no-lead-gate") ? "direct" : anchor.getAttribute("data-lead-capture") === "true" ? "require" : "default",
  }));
}

export function defaultArticleLinkLeadForm(href: string, articlePath = "") {
  if (isAmityNoidaPage(articlePath) || articlePath === "/news/icse-isc-2027-specimen-papers-revision-check") return false;
  try {
    const url = new URL(href, "https://dekhocampus.com");
    if (!["http:", "https:"].includes(url.protocol)) return false;
    if (isSocialArticleLink(href)) return false;
    return isPdfUrl(url.href) || (url.hostname !== "dekhocampus.com" && !url.hostname.endsWith(".dekhocampus.com"));
  } catch { return false; }
}

export function applyArticleContentLinks(html: string, links: ArticleContentLink[]) {
  if (typeof document === "undefined") return html;
  const root = document.createElement("div");
  root.innerHTML = html;
  const anchors = Array.from(root.querySelectorAll<HTMLAnchorElement>("a[href]"));
  if (anchors.length !== links.length) throw new Error("Article links changed. Refresh the list before applying edits.");
  for (const [index, link] of links.entries()) {
    if (link.index !== index) throw new Error("Article links changed. Refresh the list before applying edits.");
    const href = normalizeArticleLinkUrl(link.href);
    if (!href || /^(?:javascript|data|vbscript):/i.test(href)) throw new Error(`Enter a valid URL for “${link.text}”.`);
    try {
      const url = new URL(href, "https://dekhocampus.com");
      if (!["http:", "https:", "mailto:", "tel:"].includes(url.protocol) || url.username || url.password) throw new Error();
    } catch { throw new Error(`Enter a valid URL for “${link.text}”.`); }
    anchors[index].setAttribute("href", href);
    anchors[index].removeAttribute("data-lead-capture");
    anchors[index].removeAttribute("data-no-lead-gate");
    if (link.mode === "require") anchors[index].setAttribute("data-lead-capture", "true");
    if (link.mode === "direct") anchors[index].setAttribute("data-no-lead-gate", "true");
  }
  return root.innerHTML;
}
