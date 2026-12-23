import { useMemo } from "react";
import DOMPurify from "isomorphic-dompurify";
import { cn } from "@/lib/utils";
import { splitDocumentViewers } from "@/lib/documentViewer";
import { DocumentViewer } from "./DocumentViewer";
import { renderArticleMath, renderDelimitedArticleMath } from "@/lib/articleMath";
import "katex/dist/katex.min.css";

interface RichTextProps {
  html?: string | null;
  className?: string;
  demoteH1?: boolean;
  imageAltFallback?: string;
}

/**
 * Sanitised admin-authored HTML renderer.
 *
 * - Allowlist via DOMPurify (no <script>, no event handlers, no javascript: URLs).
 * - Tailwind Typography (`prose`) styling for headings, lists, blockquotes, code.
 * - Tables are wrapped in horizontal-scroll containers per-table on mobile.
 * - Images get rounded corners + auto-fit + optional caption from `title`/`alt`.
 */

const ALLOWED_TAGS = [
  "h1","h2","h3","h4","h5","h6",
  "p","br","hr","span","div","section","article",
  "strong","b","em","i","u","s","strike","sub","sup","mark","small",
  "ul","ol","li",
  "blockquote","q","cite",
  "a","img","figure","figcaption","picture","source",
  "table","thead","tbody","tfoot","tr","th","td","caption","colgroup","col",
  "code","pre","kbd","samp","var",
];

const ALLOWED_ATTR = [
  "href","target","rel","title","alt","src","srcset","sizes","loading","decoding",
  "width","height","colspan","rowspan","scope","start","reversed","type",
  "class","style","id","name","data-width","data-align","data-dc-unclosed-anchor","data-lead-capture","data-no-lead-gate",
  "data-title","data-pdf","data-type","data-latex",
];

function postProcess(html: string, imageAltFallback = ""): string {
  if (typeof window === "undefined") return html;
  const tpl = document.createElement("template");
  tpl.innerHTML = html;

  // Pasted inline !important declarations must not override the site font.
  tpl.content.querySelectorAll<HTMLElement>("[style]").forEach((element) => {
    const style = element.style;
    if (style.getPropertyValue("font")) {
      const properties = ["font-size", "font-style", "font-weight", "font-variant", "font-stretch", "line-height"]
        .map((key) => [key, style.getPropertyValue(key), style.getPropertyPriority(key) || style.getPropertyPriority("font")]);
      style.removeProperty("font");
      properties.forEach(([key, value, priority]) => { if (value) style.setProperty(key, value, priority); });
    }
    style.removeProperty("font-family");
  });

  // The HTML parser clones an unclosed anchor into each later text block.
  // The pre-sanitization pass marks only the unmatched opening tag, so keep
  // its first inline occurrence and unwrap parser-created spillover clones.
  const unclosedAnchorGroups = new Map<string, HTMLAnchorElement[]>();
  tpl.content.querySelectorAll<HTMLAnchorElement>("a[data-dc-unclosed-anchor]").forEach((link) => {
    const marker = link.dataset.dcUnclosedAnchor || "";
    if (!marker) return;
    const links = unclosedAnchorGroups.get(marker) || [];
    links.push(link);
    unclosedAnchorGroups.set(marker, links);
  });
  unclosedAnchorGroups.forEach((links) => {
    links.forEach((link, index) => {
      link.removeAttribute("data-dc-unclosed-anchor");
      if (index > 0) link.replaceWith(...Array.from(link.childNodes));
    });
  });

  // Reuse an authored table wrapper when present; nested scroll regions make
  // horizontal swipes unreliable on phones.
  tpl.content.querySelectorAll("table").forEach((tbl) => {
    // Spreadsheet pastes retain fixed column widths that force a 1,800px table on phones.
    if (tbl.querySelectorAll("col").length >= 8) {
      tbl.classList.add("rt-imported-sheet");
      tbl.querySelectorAll("colgroup").forEach((group) => group.remove());
      [tbl, ...tbl.querySelectorAll<HTMLElement>("th, td")].forEach((cell) => {
        cell.removeAttribute("width");
        (cell as HTMLElement).style.removeProperty("width");
        (cell as HTMLElement).style.removeProperty("min-width");
        (cell as HTMLElement).style.removeProperty("max-width");
        (cell as HTMLElement).style.removeProperty("white-space");
      });
    }
    const existingWrap = tbl.parentElement?.matches(".rt-table-wrap, .table-wrap, .tableWrapper, figure.table")
      ? tbl.parentElement as HTMLElement
      : null;
    const wrap = existingWrap || document.createElement("div");
    if (!existingWrap) {
      wrap.className = "rt-table-wrap";
      tbl.parentNode?.insertBefore(wrap, tbl);
      wrap.appendChild(tbl);
    }
    wrap.setAttribute("role", "region");
    wrap.tabIndex = 0;
    wrap.setAttribute("aria-label", "Scrollable article table");
    wrap.setAttribute("data-scrollable-table", "true");
    if (!wrap.querySelector(".article-table-scroll-hint")) {
      const hint = document.createElement("span");
      hint.className = "article-table-scroll-hint";
      hint.setAttribute("aria-hidden", "true");
      hint.textContent = "Swipe to see all columns →";
      wrap.insertBefore(hint, tbl);
    }
  });

  // Links open external in new tab safely
  tpl.content.querySelectorAll("a[href]").forEach((a) => {
    const href = a.getAttribute("href") || "";
    [a, ...a.querySelectorAll<HTMLElement>("*")].forEach((element) => {
      (element as HTMLElement).style.removeProperty("color");
    });
    if (/^https?:\/\//i.test(href)) {
      a.setAttribute("target", "_blank");
      a.setAttribute("rel", "noopener noreferrer");
    }
  });

  // Images → lazy + decoding async; wrap with figure for caption when title present
  tpl.content.querySelectorAll("img").forEach((img) => {
    try {
      if (new URL(img.getAttribute("src") || "", window.location.href).hostname === "cms.dekhocampus.com") {
        const notice = document.createElement("span");
        notice.setAttribute("role", "note");
        notice.textContent = "Image unavailable";
        img.replaceWith(notice);
        return;
      }
    } catch { /* Leave malformed URLs to the existing sanitizer. */ }
    if (imageAltFallback && !img.getAttribute("alt")?.trim()) {
      const caption = img.closest("figure")?.querySelector("figcaption")?.textContent?.trim();
      img.setAttribute("alt", img.getAttribute("title")?.trim() || caption || imageAltFallback);
    }
    img.setAttribute("loading", "lazy");
    img.setAttribute("decoding", "async");
    const rawWidth = Number.parseFloat(img.getAttribute("data-width") || "");
    const width = Number.isFinite(rawWidth) ? Math.min(100, Math.max(20, Math.round(rawWidth))) : null;
    const rawAlignment = img.getAttribute("data-align");
    const alignment = rawAlignment === "left" || rawAlignment === "right" ? rawAlignment : "center";
    const applyLayout = (element: HTMLElement) => {
      if (width !== null) {
        element.dataset.width = String(width);
        element.style.width = `${width}%`;
      }
      element.dataset.align = alignment;
      element.style.marginLeft = alignment === "left" ? "0" : "auto";
      element.style.marginRight = alignment === "right" ? "0" : "auto";
    };
    const cap = img.getAttribute("title") || "";
    if (cap && img.parentElement?.tagName.toLowerCase() !== "figure") {
      const fig = document.createElement("figure");
      fig.className = "rt-figure";
      const figCap = document.createElement("figcaption");
      figCap.textContent = cap;
      img.parentNode?.insertBefore(fig, img);
      fig.appendChild(img);
      fig.appendChild(figCap);
      applyLayout(fig);
      img.style.width = "100%";
      img.style.marginLeft = "0";
      img.style.marginRight = "0";
    } else if (img.parentElement?.tagName.toLowerCase() === "figure") {
      applyLayout(img.parentElement);
      img.style.width = "100%";
      img.style.marginLeft = "0";
      img.style.marginRight = "0";
    } else {
      applyLayout(img);
    }
  });

  return tpl.innerHTML;
}

/**
 * Some legacy imports contain HTML entities around an entire HTML fragment
 * (and a small number were encoded twice). Decode only when an encoded tag is
 * present, then let DOMPurify apply the allowlist below.
 */
function decodeLegacyHtml(value: string): string {
  if (typeof document === "undefined") return value;

  let decoded = value;
  for (let pass = 0; pass < 3 && /&(?:amp;)?(?:lt|#0*60|#x0*3c);/i.test(decoded); pass += 1) {
    const textarea = document.createElement("textarea");
    textarea.innerHTML = decoded;
    const next = textarea.value;
    if (next === decoded) break;
    decoded = next;
  }
  return decoded;
}

/**
 * Browser HTML parsing carries an unclosed anchor into later paragraphs and
 * headings, cloning that href across the article. Mark only unmatched opening
 * tags before DOMPurify parses the fragment so post-processing can preserve
 * the first intended link and unwrap only its spillover clones.
 */
function markUnclosedAnchorTags(value: string): string {
  const stack: Array<{ start: number; end: number }> = [];
  const tokenPattern = /<a\b[^>]*>|<\/a\s*>/gi;
  let match: RegExpExecArray | null;
  while ((match = tokenPattern.exec(value))) {
    if (/^<\/a/i.test(match[0])) stack.pop();
    else stack.push({ start: match.index, end: tokenPattern.lastIndex });
  }
  if (!stack.length) return value;
  let repaired = value;
  stack.reverse().forEach(({ start, end }, index) => {
    const tag = repaired.slice(start, end);
    const markedTag = tag.replace(/>$/, ` data-dc-unclosed-anchor="${stack.length - index}">`);
    repaired = `${repaired.slice(0, start)}${markedTag}${repaired.slice(end)}`;
  });
  return repaired;
}

export function RichText({ html, className, demoteH1 = false, imageAltFallback = "" }: RichTextProps) {
  const segments = useMemo(() => splitDocumentViewers(decodeLegacyHtml(html || "")), [html]);
  const safe = useMemo(() => {
    if (!html) return "";
    const trimmed = markUnclosedAnchorTags(decodeLegacyHtml(html.trim()));
    if (!trimmed) return "";
    const looksLikeHtml = /<[a-z][\s\S]*>/i.test(trimmed);
    if (!looksLikeHtml) return "";
    const cleaned = DOMPurify.sanitize(trimmed, {
      ALLOWED_TAGS,
      ALLOWED_ATTR,
      FORBID_ATTR: ["onerror","onclick","onload","onmouseover","onfocus","onblur"],
      ALLOWED_URI_REGEXP: /^(?:(?:https?|mailto|tel):|[#./])/i,
    });
    if (!demoteH1) return postProcess(renderDelimitedArticleMath(renderArticleMath(cleaned)), imageAltFallback);
    const singleHeadlineBody = cleaned.replace(/<h1(\s[^>]*)?>/gi, "<h2$1>").replace(/<\/h1\s*>/gi, "</h2>");
    return postProcess(renderDelimitedArticleMath(renderArticleMath(singleHeadlineBody)), imageAltFallback);
  }, [html, demoteH1, imageAltFallback]);

  if (!html) return null;
  const trimmed = decodeLegacyHtml(html.trim());
  if (!trimmed) return null;

  const proseClasses = cn(
    "prose prose-neutral w-full min-w-0 max-w-full overflow-visible [&_*]:max-w-full",
    "text-[15px] leading-[1.75]",
    "prose-p:text-[15px] prose-p:leading-[1.75] prose-p:text-foreground/90 prose-p:my-3 prose-p:whitespace-normal prose-p:break-words",
    "prose-headings:text-foreground prose-headings:font-extrabold prose-headings:tracking-tight",
    "prose-h1:text-[26px] md:prose-h1:text-3xl prose-h1:mt-7 prose-h1:mb-3",
    "prose-h2:text-[22px] md:prose-h2:text-2xl prose-h2:mt-6 prose-h2:mb-3",
    "prose-h3:text-lg md:prose-h3:text-xl prose-h3:mt-5 prose-h3:mb-2",
    "prose-h4:text-base md:prose-h4:text-lg prose-h4:mt-4 prose-h4:mb-2",
    "prose-h5:text-sm prose-h5:font-bold prose-h5:mt-3 prose-h5:mb-1",
    "prose-h6:text-sm prose-h6:font-bold prose-h6:mt-3 prose-h6:mb-1",
    "prose-strong:text-foreground prose-strong:font-bold",
    "prose-em:italic",
    "prose-a:text-primary prose-a:font-semibold prose-a:underline prose-a:decoration-primary/45 prose-a:decoration-[1.5px] prose-a:underline-offset-[3px] hover:prose-a:decoration-primary",
    "prose-blockquote:border-l-4 prose-blockquote:border-primary prose-blockquote:bg-muted/40 prose-blockquote:py-2 prose-blockquote:px-4 prose-blockquote:not-italic prose-blockquote:text-foreground/85 prose-blockquote:rounded-r-md prose-blockquote:my-4",
    "prose-ul:my-3 prose-ol:my-3 prose-li:my-1.5 prose-li:text-foreground/90 prose-li:marker:text-primary prose-li:marker:font-bold",
    "prose-code:bg-muted prose-code:px-1.5 prose-code:py-0.5 prose-code:rounded prose-code:text-sm prose-code:font-mono prose-code:before:content-none prose-code:after:content-none",
    "prose-pre:bg-muted prose-pre:text-foreground prose-pre:rounded-xl prose-pre:p-3",
    "prose-hr:border-border prose-hr:my-6",
    "[&_.article-math.block-math]:my-4 [&_.article-math.block-math]:overflow-x-auto [&_.article-math.block-math]:text-center",
    // Figures / images
    "[&_img]:rounded-xl [&_img]:border [&_img]:border-border [&_img]:max-w-full [&_img]:h-auto [&_img]:my-4 [&_img]:mx-auto [&_img]:block",
    "[&_figure]:my-5 [&_figure]:text-center",
    "[&_figcaption]:mt-2 [&_figcaption]:text-xs [&_figcaption]:text-muted-foreground [&_figcaption]:italic",
    // Tables - modern, appealing styling
    "[&_.rt-table-wrap]:block [&_.rt-table-wrap]:w-full [&_.rt-table-wrap]:min-w-0 [&_.rt-table-wrap]:max-w-full [&_.rt-table-wrap]:overflow-x-auto [&_.rt-table-wrap]:overflow-y-visible [&_.rt-table-wrap]:overscroll-x-contain [&_.rt-table-wrap]:touch-auto [&_.rt-table-wrap]:my-5 [&_.rt-table-wrap]:rounded-xl [&_.rt-table-wrap]:border [&_.rt-table-wrap]:border-border [&_.rt-table-wrap]:shadow-sm [&_.rt-table-wrap]:bg-card [&_.rt-table-wrap]:focus-visible:outline-none [&_.rt-table-wrap]:focus-visible:ring-2 [&_.rt-table-wrap]:focus-visible:ring-primary/30",
    "[&_table]:w-full [&_table]:min-w-full [&_table]:max-w-none [&_table]:text-sm [&_table]:border-collapse [&_table]:m-0",
    "[&_thead]:bg-gradient-to-r [&_thead]:from-primary/10 [&_thead]:to-primary/[0.04]",
    "[&_th]:text-left [&_th]:font-bold [&_th]:text-foreground [&_th]:px-3 [&_th]:py-2.5 md:[&_th]:px-4 md:[&_th]:py-3 [&_th]:border-b [&_th]:border-primary/20 [&_th]:whitespace-normal [&_th]:break-words [&_th]:tracking-tight",
    "[&_td]:px-3 [&_td]:py-2.5 md:[&_td]:px-4 md:[&_td]:py-3 [&_td]:border-b [&_td]:border-border/70 [&_td]:text-foreground/90 [&_td]:align-top [&_td]:whitespace-normal [&_td]:break-words",
    "[&_tbody_tr:last-child_td]:border-b-0",
    "[&_tbody_tr:nth-child(even)]:bg-muted/30",
    "[&_tbody_tr:hover]:bg-primary/[0.04] [&_tbody_tr]:transition-colors",
    className,
  );

  if (segments.some(segment => segment.type === "doc")) return <div className={className}>
    {segments.map((segment, index) => segment.type === "doc"
      ? <DocumentViewer key={index} title={segment.title} images={segment.images} pdf={segment.pdf} />
      : <RichText key={index} html={segment.value} demoteH1={demoteH1} imageAltFallback={imageAltFallback} />)}
  </div>;

  if (!safe) {
    // Plain text fallback - preserve paragraph breaks
    return (
      <p className={cn("text-[15px] leading-[1.75] text-foreground/90 whitespace-pre-line", className)}>
        {trimmed}
      </p>
    );
  }

  return <div className={proseClasses} dangerouslySetInnerHTML={{ __html: safe }} />;
}
