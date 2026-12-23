import { ARTICLE_LANGUAGES, VERNACULAR_CATEGORY, articleAlternates, orderedArticleVersions, articleLanguage } from "./article-languages.js";

const SITE_URL = "https://dekhocampus.com";

const PRIVATE_PREFIXES = [
  "/admin", "/auth", "/dashboard", "/onboarding", "/target-dashboard",
  "/my-targets", "/target-with-ai", "/s/", "/r/", "/lp",
];

const PUBLIC_ROOTS = [
  "/apply",
  "/colleges", "/courses", "/exams", "/questions", "/pyq-pdfs", "/premium-programs", "/news", "/careers",
  "/jobs", "/vacancies", "/scholarships", "/study-material", "/college-study-material",
  "/resources", "/tools", "/cat-universe", "/compare", "/eligibility-checker",
  "/college-predictor", "/exam-calendar", "/exam-calendar-2026", "/lock-target",
  "/achieve-target", "/roadmap", "/dream-college-roadmap", "/about-us", "/about",
  "/landing", "/author", "/legal",
];

const LISTING_QUERY_KEYS = {
  "/colleges": new Set(["stream", "group", "type", "approval", "naac", "fee", "exam", "state", "city"]),
  "/courses": new Set(["stream", "group", "specialization", "mode", "duration"]),
  "/exams": new Set(["category", "stream", "group", "level"]),
};

const STATIC_METADATA = new Map([
  ["/scholarships", {
    title: "Scholarships for Students in India | DekhoCampus",
    description: "Browse scholarships for Indian students by level and category. Compare eligibility, awards, deadlines and official application details on each programme page.",
  }],
  ["/study-material", {
    title: "Class 8 to 12 Study Material, Notes and Papers | DekhoCampus",
    description: "Find Class 8 to 12 study material by board and subject, including notes, sample papers and previous year questions where available.",
  }],
  ["/college-study-material", {
    title: "College Study Material by Course and Semester | DekhoCampus",
    description: "Browse college study material by programme, university and semester to find available subjects and learning resources.",
  }],
  ["/apply", {
    title: "Top Universities in India by State | Official Links | DekhoCampus",
    description: "Explore handpicked universities on an interactive India map. Browse Delhi NCR by city and open each university's official website.",
  }],
  ["/questions", {
    title: "Previous Year Question Papers by Exam | DekhoCampus",
    description: "Find previous year question papers by exam. Browse the JEE Main PDF collection and explore exam resources for engineering, medical, government and board exams.",
  }],
  ["/ad/jee-main-2027", {
    title: "JEE Main 2027 Application: Dates, Fees & Official Form",
    description: "Apply through NTA's JEE Main 2027 portal. Find Session 1 deadlines, fees, documents and official question papers from 2022 to 2026.",
  }],
  ["/ad/design", {
    title: "B.Des After Class 12: Free Design Stream Guide and UCEED Papers",
    description: "Explore five design streams, try a project in each, and get a free DekhoCampus guide with links to official UCEED previous papers.",
  }],
  ["/ad/aviation-after-12", {
    title: "Aviation Careers After Class 12 | Explore Courses | DekhoCampus",
    description: "Compare cabin crew, airport ground services and travel career paths after Class 12. Explore aviation courses and ask DekhoCampus for guidance.",
    image: `${SITE_URL}/assets/aviation-careers-after-12.webp`,
    imageAlt: "DekhoCampus aviation careers creative showing a cabin crew member welcoming a student aboard an aircraft",
    imageWidth: 1200,
    imageHeight: 1200,
    imageType: "image/webp",
  }],
  ["/ad/jee-main-2027-hi", {
    title: "JEE Main 2027 आवेदन: तारीखें और आधिकारिक फॉर्म",
    description: "JEE Main 2027 Session 1 का आवेदन केवल NTA पोर्टल पर करें। अंतिम तारीख, फीस, पुष्टि पृष्ठ और सुधार के नियम समझें।",
  }],
  ["/cat-universe/cat-2026-preparation-kit", {
    title: "Free CAT 2026 Preparation Kit, Papers and AI Coach | DekhoCampus",
    description: "Download a free CAT 2026 preparation kit with actual papers, solutions, practice banks, short methods and a practical preparation roadmap.",
  }],
  ["/cat-universe/ai-interview-practice", {
    title: "Free AI IIM Interview Practice for CAT 2026 | DekhoCampus",
    description: "Practise IIM and MBA interview questions and improve clarity, structure, relevance, evidence and confidence with immediate guided feedback.",
  }],
  ["/cat-universe/ai-coach", {
    title: "Free AI CAT Coach and Study Planner 2026 | DekhoCampus",
    description: "Build a practical CAT study plan from your target percentile, available time and weakest section, then track daily and weekly checkpoints.",
  }],
]);

const ACRONYMS = new Map([
  ["ai", "AI"], ["aicte", "AICTE"], ["ba", "BA"], ["bba", "BBA"], ["bca", "BCA"],
  ["bcom", "B.Com"], ["btech", "B.Tech"], ["cat", "CAT"], ["cbse", "CBSE"],
  ["cuet", "CUET"], ["gate", "GATE"], ["iit", "IIT"], ["jee", "JEE"], ["llb", "LLB"],
  ["lpu", "LPU"], ["ma", "MA"], ["mba", "MBA"], ["mbbs", "MBBS"], ["mca", "MCA"],
  ["mcom", "M.Com"], ["mtech", "M.Tech"], ["naac", "NAAC"], ["neet", "NEET"],
  ["ncr", "NCR"], ["nit", "NIT"], ["pg", "PG"], ["phd", "Ph.D"], ["ug", "UG"],
  ["ugc", "UGC"], ["upsc", "UPSC"],
]);

function cleanPath(pathname) {
  const value = pathname.replace(/\/{2,}/g, "/").replace(/\/+$/, "");
  return value || "/";
}

const STUDY_SLUG = /^[a-z0-9][a-z0-9-]{0,99}$/;

// These are the actual React routes, not every path with a study-material prefix.
// Expose the parsed route so the Worker can check the corresponding public row.
export function studyRouteFor(pathname) {
  const parts = cleanPath(pathname).split("/").filter(Boolean);
  const [root, first, second, third, fourth] = parts;
  if (root === "study-material") {
    const classNum = /^class-(?:8|9|10|11|12)$/.test(first || "") ? Number(first.slice(6)) : 0;
    if (!classNum || parts.length < 2 || parts.length > 5 || parts.slice(2).some((part) => !STUDY_SLUG.test(part))) return null;
    return { kind: "school", classNum, boardSlug: second, subjectSlug: third, chapterSlug: fourth };
  }
  if (root === "college-study-material") {
    if (parts.length < 2 || parts.length > 5 || !STUDY_SLUG.test(first) || (second && !STUDY_SLUG.test(second))) return null;
    const semesterNum = third && /^semester-([1-9]\d?)$/.test(third) ? Number(third.slice(9)) : 0;
    if (third && !semesterNum) return null;
    if (fourth && !STUDY_SLUG.test(fourth)) return null;
    return { kind: "college", programSlug: first, universitySlug: second, semesterNum, subjectSlug: fourth };
  }
  return null;
}

function titleCase(value) {
  return String(value || "")
    .replace(/-(?:\d{5,})$/, "")
    .replace(/[-_]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .split(" ")
    .map((word) => ACRONYMS.get(word.toLowerCase()) || `${word.charAt(0).toUpperCase()}${word.slice(1)}`)
    .join(" ");
}

function queryValue(url, key) {
  return titleCase(url.searchParams.get(key) || "");
}

function listingMetadata(url, pathname) {
  if (pathname === "/colleges") {
    const subject = queryValue(url, "group") || queryValue(url, "stream") || queryValue(url, "type") || queryValue(url, "approval") || "Top";
    const place = queryValue(url, "city") || queryValue(url, "state") || "India";
    const title = `${subject} Colleges in ${place} 2027 - Fees, Admissions & Rankings | DekhoCampus`;
    return { title, description: `Explore ${subject.toLowerCase()} colleges in ${place}. Compare fees, courses, placements, rankings and 2027 admission details.` };
  }
  if (pathname === "/courses") {
    const subject = queryValue(url, "group") || queryValue(url, "specialization") || queryValue(url, "stream") || "Top Courses";
    const mode = queryValue(url, "mode");
    const title = `${subject}${mode ? ` ${mode}` : ""} 2027 - Eligibility, Fees & Colleges | DekhoCampus`;
    return { title, description: `Explore ${subject} courses${mode ? ` in ${mode} mode` : ""}. Compare eligibility, duration, fees, specializations and top colleges.` };
  }
  if (!url.search) {
    return {
      title: "Top Entrance Exams in India | DekhoCampus",
      description: "Explore entrance exams in India, including eligibility, application dates, syllabus and preparation resources.",
    };
  }
  const subject = queryValue(url, "group") || queryValue(url, "stream") || queryValue(url, "category") || "Entrance Exams";
  const level = queryValue(url, "level");
  const examLabel = /\b(?:exams?|examinations?)$/i.test(subject) ? subject : `${subject} Exams`;
  const title = `${examLabel}${level ? ` ${level}` : ""} 2027 - Dates, Eligibility & Syllabus | DekhoCampus`;
  return { title, description: `Explore ${subject} exams${level ? ` for ${level} level` : ""}, including 2027 dates, eligibility, applications, syllabus and preparation resources.` };
}

function detailMetadata(pathname) {
  const segments = pathname.split("/").filter(Boolean);
  const root = segments[0] || "";
  const labels = {
    colleges: "College", courses: "Course", exams: "Exam", news: "Education News",
    careers: "Career", jobs: "Job", vacancies: "Vacancy", scholarships: "Scholarship",
    "premium-programs": "Program", author: "Author", legal: "DekhoCampus",
  };
  const raw = root === "news" && segments[1] === "tag" ? segments[2] : segments[1];
  let decodedName = raw || root;
  try { decodedName = decodeURIComponent(decodedName); } catch { /* An invalid encoded path is handled as a 404. */ }
  const name = titleCase(decodedName);
  const section = labels[root] || "DekhoCampus";
  const tab = segments.length > 2 && !(root === "news" && segments[1] === "tag") ? titleCase(segments.at(-1)) : "";
  const title = `${name}${tab ? ` - ${tab}` : ""} | ${section} | DekhoCampus`;
  return { title, description: `Read verified ${section.toLowerCase()} information about ${name}, including the latest details available on DekhoCampus.` };
}

function isPublicPath(pathname) {
  if (pathname === "/") return true;
  const parts = pathname.split("/").filter(Boolean);
  const root = `/${parts[0]}`;
  if (!PUBLIC_ROOTS.includes(root)) return false;
  if (parts.length === 1) return !["/landing", "/author", "/legal"].includes(root);
  if (root === "/news") return parts.length === 2 || (parts.length === 3 && parts[1] === "tag");
  if (root === "/study-material" || root === "/college-study-material") return Boolean(studyRouteFor(pathname));
  if (root === "/pyq-pdfs") return /^\/pyq-pdfs\/past-years\/(?:year-wise\/)?(?:jee|medical|gate|civil-services|defence|ssc|cbse)\/[a-z0-9-]+$/.test(pathname);
  if (["/colleges", "/courses", "/exams"].includes(root)) return parts.length <= 3;
  return parts.length === 2 && [
    "/premium-programs", "/careers", "/jobs", "/vacancies", "/scholarships",
    "/resources", "/tools", "/cat-universe", "/eligibility-checker",
    "/college-predictor", "/lock-target", "/achieve-target", "/roadmap",
    "/dream-college-roadmap", "/landing", "/author", "/legal",
  ].includes(root);
}

function isIndexableQuery(url, pathname) {
  if (!url.search) return true;
  if (pathname === "/news") {
    const keys = [...url.searchParams.keys()];
    const page = url.searchParams.get("page") || "";
    if (url.searchParams.get("category") === VERNACULAR_CATEGORY) {
      const language = url.searchParams.get("language");
      return keys.every((key) => ["category", "language", "page"].includes(key))
        && (!url.searchParams.has("page") || /^(?:[2-9]|[1-9]\d{1,2})$/.test(page))
        && (!url.searchParams.has("language") || ARTICLE_LANGUAGES.some(({ code }) => code !== "en" && code === language));
    }
    return keys.length === 1 && keys[0] === "page" && /^(?:[2-9]|[1-9]\d{1,2})$/.test(page);
  }
  const allowed = LISTING_QUERY_KEYS[pathname];
  if (!allowed) return false;
  const keys = [...url.searchParams.keys()];
  return keys.length > 0 && keys.every((key) => allowed.has(key)) && [...url.searchParams.values()].every((value) => value.trim());
}

export function edgeSeoFor(input) {
  const url = input instanceof URL ? input : new URL(input);
  const pathname = cleanPath(url.pathname);
  const landingPath = pathname === "/ad/jee-main-2027-application" ? "/ad/jee-main-2027" : pathname;
  const examAdPath = /^\/ad\/(?:jee-main|jee-advanced|srmjeee|clat|cuet|viteee)-2027$/.test(landingPath);
  const privatePath = examAdPath || landingPath === "/ad/jee-main-2027-hi" || landingPath === "/ad/design" || landingPath === "/ad/aviation-after-12" || PRIVATE_PREFIXES.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`));
  const publicPath = isPublicPath(pathname);
  const seedStudyPath = /^\/(?:college-study-material|study-material)\//.test(pathname)
    && pathname.split("/").some((segment) => /^seed-(?:prog|univ|subj)-/.test(segment));
  const indexable = !privatePath && !seedStudyPath && publicPath && isIndexableQuery(url, pathname) && (!pathname.startsWith("/pyq-pdfs/") || pathname === "/pyq-pdfs/past-years/year-wise/jee/jee-main");
  const fullPageAlias = pathname.match(/^\/(colleges|courses)\/([^/]+)\/[^/]+$/);
  const examStrategyRoute = pathname.match(/^\/exams\/([^/]+)\/([^/]+)$/);
  const examStrategyBase = examStrategyRoute && EXAM_GENERATED_STRATEGY_SLUGS.has(examStrategyRoute[2])
    ? `/exams/${examStrategyRoute[1]}` : "";
  const tagAlias = pathname.match(/^\/news\/tag\/([^/]+)$/);
  const studyRoute = studyRouteFor(pathname);
  const studyParent = studyRoute?.kind === "school" && studyRoute.chapterSlug
    ? pathname.slice(0, pathname.lastIndexOf("/"))
    : studyRoute?.kind === "college" && studyRoute.semesterNum && !studyRoute.subjectSlug
      ? `/college-study-material/${studyRoute.programSlug}/${studyRoute.universitySlug}` : "";
  const canonicalBase = fullPageAlias ? `/${fullPageAlias[1]}/${fullPageAlias[2]}` : examStrategyBase || studyParent || (tagAlias ? `/news/tag/${tagAlias[1].toLowerCase()}` : landingPath);
  const canonicalPath = indexable && url.search ? `${canonicalBase}${url.search}` : canonicalBase;
  const canonical = `${SITE_URL}${canonicalPath === "/" ? "" : canonicalPath}`;

  if (pathname === "/") {
    return {
      canonical: SITE_URL,
      description: "Compare colleges, courses, fees and entrance exams across India. Explore scholarships, admission updates and practical guidance to plan your next step with DekhoCampus.",
      indexable: true,
      title: "DekhoCampus - Find Your College, Course & Career",
    };
  }

  const metadata = pathname === "/news"
    ? {
      title: `${url.searchParams.get("category") === VERNACULAR_CATEGORY ? `Vernacular Education News${url.searchParams.get("language") ? ` · ${articleLanguage(url.searchParams.get("language")).label}` : ""}` : "Latest Education News"}${url.searchParams.has("page") ? ` - Page ${url.searchParams.get("page")}` : ""} | DekhoCampus`,
      description: url.searchParams.get("category") === VERNACULAR_CATEGORY ? "Read exam, admission and college updates in Hindi, Tamil, Telugu, Kannada, Malayalam, Gujarati, Marathi, Bengali and Punjabi." : "Read the latest verified exam, admission, college and education updates for students in India.",
    }
    : pathname.startsWith("/pyq-pdfs/past-years/") ? {
      title: `${titleCase(pathname.split("/").at(-1))} ${pathname.includes("/year-wise/") ? "Year-Wise Question Papers" : "Chapter-Wise Questions"} | DekhoCampus`,
      description: pathname === "/pyq-pdfs/past-years/year-wise/jee/jee-main" ? "Browse 171 JEE Main papers from 2017 to 2026 by year, date and shift." : "Find available chapter and previous-year resources for this exam.",
    } : STATIC_METADATA.get(landingPath) || (LISTING_QUERY_KEYS[pathname] ? listingMetadata(url, pathname) : detailMetadata(pathname));
  return { ...metadata, canonical, indexable, notFound: !privatePath && !publicPath };
}

function escapeHtml(value) {
  return String(value).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

export function newsListingEdgeSeo(articles, url, page = 1, hasNextPage = false) {
  const metadata = edgeSeoFor(url);
  const items = articles
    .filter((article) => article?.slug && article?.title)
    .map((article) => `<li><a href="/news/${encodeURIComponent(article.slug)}">${escapeHtml(article.title)}</a></li>`)
    .join("");
  const vernacular = url.searchParams.get("category") === VERNACULAR_CATEGORY;
  const pageHref = (number) => {
    const params = new URLSearchParams(url.searchParams);
    if (number <= 1) params.delete("page"); else params.set("page", String(number));
    const query = params.toString();
    return `/news${query ? `?${query}` : ""}`;
  };
  const previous = page > 1 ? `<a href="${escapeHtml(pageHref(page - 1))}">Newer articles</a>` : "";
  const next = hasNextPage ? `<a href="${escapeHtml(pageHref(page + 1))}">Older articles</a>` : "";
  const languages = vernacular ? `<nav aria-label="Article languages">${ARTICLE_LANGUAGES.filter(({ code }) => code !== "en").map(({ code, label }) => `<a lang="${code}" href="/news?category=Vernacular&amp;language=${code}">${label}</a>`).join(" · ")}</nav>` : "";
  return {
    ...metadata,
    prerenderHtml: `<main data-dc-edge-prerender style="max-width:1000px;margin:32px auto;padding:0 20px;font-family:var(--font-site,sans-serif);line-height:1.6;color:#111827"><nav aria-label="News sections"><a href="/news">All News</a> · <a href="/news?category=Vernacular">Vernacular</a></nav><h1>${vernacular ? "Vernacular education news" : "Latest education news"}${page > 1 ? ` - Page ${page}` : ""}</h1><p>${escapeHtml(metadata.description)}</p>${languages}<ul>${items}</ul><nav aria-label="News pages">${previous}${previous && next ? " | " : ""}${next}</nav></main>`,
  };
}

function replaceOrInsert(html, pattern, replacement) {
  if (pattern.test(html)) return html.replace(pattern, replacement);
  return html.replace(/<\/head>/i, `    ${replacement}\n  </head>`);
}

function articlePlainText(value) {
  return String(value || "")
    .replace(/<(script|style|iframe|object|embed|form)\b[\s\S]*?<\/\1>/gi, " ")
    .replace(/<[^>]*>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

const ARTICLE_TAGS = new Set("h1 h2 h3 h4 h5 h6 p br hr span div section article strong b em i u s sub sup mark small ul ol li blockquote q cite a figure figcaption img table thead tbody tfoot tr th td caption colgroup col code pre kbd samp var".split(" "));
const ARTICLE_VOID_TAGS = new Set(["br", "hr", "img", "col"]);
const ARTICLE_BLOCKED_TAGS = new Set(["script", "style", "iframe", "object", "embed", "form", "svg", "math", "template", "textarea", "title", "noscript"]);

function decodeArticleAttribute(value) {
  const named = { amp: "&", quot: '"', apos: "'", lt: "<", gt: ">", colon: ":", tab: "\t", newline: "\n" };
  return String(value).replace(/&(#x[\da-f]+|#\d+|amp|quot|apos|lt|gt|colon|tab|newline);/gi, (entity, name) => {
    if (name[0] !== "#") return named[name.toLowerCase()];
    const code = name[1].toLowerCase() === "x" ? parseInt(name.slice(2), 16) : parseInt(name.slice(1), 10);
    return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : entity;
  });
}

function articleSafeUrl(value) {
  try {
    const decoded = decodeArticleAttribute(value).replace(/[\u0000-\u001f\u007f]/g, "").trim();
    if (!decoded) return "";
    const parsed = new URL(decoded, SITE_URL);
    if (!/^https?:$/.test(parsed.protocol) || parsed.username || parsed.password) return "";
    return decoded.startsWith("#") ? decoded : parsed.href;
  } catch { return ""; }
}

function isRetiredArticleImageUrl(value) {
  try { return new URL(value, SITE_URL).hostname === "cms.dekhocampus.com"; }
  catch { return false; }
}

function articlePrerenderBlocks(value, missingImageAlt = "") {
  // Rebuild allowlisted markup; Workers have no DOMParser and cannot trust authored attributes.
  let source = String(value || "");
  // Some older CMS imports encoded the complete HTML fragment more than once.
  for (let pass = 0; pass < 3 && /&(?:amp;)?(?:lt|#0*60|#x0*3c);/i.test(source); pass += 1) {
    source = decodeArticleAttribute(source);
  }
  source = source.replace(/<[^>]+>/g, (tag) => tag.replace(/\\+(["'])/g, "$1"));
  const tokens = /<!--[\s\S]*?(?:-->|$)|<\/?[a-z][\w:-]*(?:[^<>"']|"[^"]*"|'[^']*')*>/gi;
  const text = (part) => escapeHtml(part).replace(/&amp;((?:#\d+|#x[\da-f]+|[a-z][a-z\d]+);)/gi, "&$1");
  const output = [];
  const stack = [];
  const citationIds = new Set();
  let blocked = "";
  let last = 0;
  let token;
  while ((token = tokens.exec(source))) {
    if (!blocked) output.push(text(source.slice(last, token.index)));
    last = tokens.lastIndex;
    const match = token[0].match(/^<(\/)?([a-z][\w:-]*)\b([\s\S]*?)>$/i);
    if (!match) continue;
    const [, closing, rawTag, rawAttributes] = match;
    const name = rawTag.toLowerCase();
    if (blocked) {
      if (closing && name === blocked) blocked = "";
      continue;
    }
    if (ARTICLE_BLOCKED_TAGS.has(name)) {
      if (!closing && !/\/\s*>$/.test(token[0]) && !["embed"].includes(name)) blocked = name;
      continue;
    }
    if (!ARTICLE_TAGS.has(name)) continue;
    const tag = name === "h1" ? "h2" : name;
    if (closing) {
      const index = stack.lastIndexOf(tag);
      if (index !== -1) while (stack.length > index) output.push(`</${stack.pop()}>`);
      continue;
    }
    const attributes = new Map();
    const attributePattern = /([^\s"'<>/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;
    let attribute;
    while ((attribute = attributePattern.exec(rawAttributes))) {
      const key = attribute[1].toLowerCase();
      if (!attributes.has(key)) attributes.set(key, attribute[2] ?? attribute[3] ?? attribute[4] ?? "");
    }
    let safeAttributes = "";
    const add = (key, val) => { safeAttributes += ` ${key}="${escapeHtml(val)}"`; };
    if (attributes.has("title")) add("title", decodeArticleAttribute(attributes.get("title")).slice(0, 200));
    if (tag === "a" && attributes.has("href")) {
      const href = articleSafeUrl(attributes.get("href"));
      if (href) { add("href", href); add("rel", "noopener noreferrer"); }
    }
    if (tag === "img") {
      const src = articleSafeUrl(attributes.get("src") || "");
      if (!src) continue;
      if (isRetiredArticleImageUrl(src)) {
        output.push('<span role="note">Image unavailable</span>');
        continue;
      }
      const alt = attributes.get("alt") || (missingImageAlt ? attributes.get("title") || missingImageAlt : "");
      add("src", src); add("alt", decodeArticleAttribute(alt || ""));
      add("loading", "lazy"); add("decoding", "async");
    }
    for (const key of ["colspan", "rowspan", "width", "height", "start"]) {
      const val = attributes.get(key) || "";
      if (/^\d{1,4}$/.test(val) && (Number(val) > 0 || key === "rowspan")) add(key, val);
    }
    if (["row", "col", "rowgroup", "colgroup"].includes(attributes.get("scope"))) add("scope", attributes.get("scope"));
    const id = decodeArticleAttribute(attributes.get("id") || "");
    // Namespace citation targets so authored IDs cannot clobber application IDs.
    if (/^[a-z][a-z\d_.:-]{0,199}$/i.test(id)) {
      add("id", `dc-article-${id}`);
      citationIds.add(id);
    }
    output.push(`<${tag}${safeAttributes}>`);
    if (!ARTICLE_VOID_TAGS.has(tag)) stack.push(tag);
  }
  if (!blocked) output.push(text(source.slice(last)));
  while (stack.length) output.push(`</${stack.pop()}>`);
  return output.join("").trim().replace(/ href="#([^"<>]*)"/g, (attribute, fragment) => {
    try {
      const id = decodeURIComponent(fragment);
      return citationIds.has(id) ? ` href="#dc-article-${id}"` : attribute;
    } catch { return attribute; }
  });
}

function addCbseSamplePaperLinks(title, content) {
  if (!/CBSE Sample Papers 2027/i.test(String(title || "")) || /SQP_CLASSX(?:II)?_2026-27\.html/i.test(String(content || ""))) return content;
  const links = '<p>Download the official <a href="https://cbseacademic.nic.in/SQP_CLASSX_2026-27.html">CBSE Class 10 sample papers and marking schemes</a> or the <a href="https://cbseacademic.nic.in/SQP_CLASSXII_2026-27.html">CBSE Class 12 sample papers and marking schemes</a>. Choose your subject on the CBSE page.</p>';
  const heading = /(<h[2-4]\b[^>]*>\s*Click here to Download SQPs\s*<\/h[2-4]>)/i;
  return heading.test(content) ? content.replace(heading, `$1${links}`) : `${links}${content}`;
}

function absoluteMediaUrl(value) {
  const raw = String(value || "").trim();
  if (!raw) return "";
  try {
    const url = new URL(raw, SITE_URL);
    if (url.pathname.startsWith("/storage/v1/object/public/")) {
      return `${SITE_URL}${url.pathname}${url.search}`;
    }
    return /^https?:$/.test(url.protocol) ? url.href : "";
  } catch {
    return "";
  }
}

function socialImageUrl(value) {
  const image = absoluteMediaUrl(value);
  if (!image) return `${SITE_URL}/og-image.jpg`;
  const url = new URL(image);
  if (url.origin === SITE_URL && /^\/storage\/v1\/object\/public\/(?:admin-uploads|ad-images|legacy-public-assets)\/.+\.(?:webp|avif|png|jpe?g)$/i.test(url.pathname)) {
    return `${SITE_URL}/share-image/${url.pathname.slice("/storage/v1/object/public/".length)}.jpg`;
  }
  return image;
}

function youtubeEmbedUrl(value) {
  const raw = String(value || "").trim();
  if (!raw) return "";
  try {
    const url = new URL(raw);
    let videoId = "";
    if (url.hostname === "youtu.be") videoId = url.pathname.split("/").filter(Boolean)[0] || "";
    if (/(^|\.)youtube\.com$/i.test(url.hostname)) {
      videoId = url.searchParams.get("v") || url.pathname.match(/^\/(?:embed|shorts)\/([^/?#]+)/)?.[1] || "";
    }
    return /^[A-Za-z0-9_-]{6,20}$/.test(videoId) ? `https://www.youtube.com/embed/${videoId}` : "";
  } catch {
    return "";
  }
}

const ENTITY_SEO = {
  colleges: {
    label: "College",
    schemaType: "CollegeOrUniversity",
    imageAlt: (name, isLogo) => `${name} ${isLogo ? "logo" : "campus"}`,
    fallbackTitle: (name) => `${name} 2027: Courses, Fees, Admissions & Placements`,
  },
  courses: {
    label: "Course",
    schemaType: "Course",
    imageAlt: (name) => `${name} course image`,
    fallbackTitle: (name) => `${name} 2027: Eligibility, Fees, Syllabus & Colleges`,
  },
  exams: {
    label: "Exam",
    schemaType: "LearningResource",
    imageAlt: (name, isLogo) => `${name} ${isLogo ? "logo" : "exam image"}`,
    fallbackTitle: (name) => `${name} 2027: Dates, Eligibility, Syllabus & Updates`,
  },
};

const EXAM_TAB_FIELDS = {
  dates: ["dates_content"],
  application: ["application_process"],
  eligibility: ["eligibility"],
  syllabus: [],
  pattern: ["exam_pattern"],
  preparation: ["preparation_tips"],
  "admit-card": ["center_content"],
  "answer-key": ["question_paper"],
  results: ["result_content"],
  counselling: ["counselling_content"],
  cutoff: ["cutoff_content"],
  "sample-paper": ["question_paper", "exam_pattern", "preparation_tips"],
};

function examContentText(value) {
  return articlePlainText(value).replace(/&(?:nbsp|amp);/gi, " ").replace(/\s+/g, " ").trim();
}

function examRealDate(value) {
  const text = String(value || "").trim();
  return Boolean(text && /\d/.test(text) && !/^(?:tba|tbd|n\/?a|not announced|to be announced|coming soon|pending|--?)$/i.test(text));
}

function examStructuredDates(entity) {
  let dates = entity.important_dates;
  if (typeof dates === "string") {
    try { dates = JSON.parse(dates); } catch { dates = []; }
  }
  const entries = Array.isArray(dates) ? dates.filter((item) => item && examContentText(item.event || item.label) && examRealDate(item.date))
    .map((item) => ({ event: item.event || item.label, date: item.date })) : [];
  if (entries.length) return entries;
  return [
    { event: "Application opens", date: entity.application_start_date },
    { event: "Application closes", date: entity.application_end_date },
    { event: "Exam date", date: entity.exam_date },
    { event: "Result date", date: entity.result_date },
  ].filter((item) => examRealDate(item.date));
}

function examSyllabusItems(entity) {
  let syllabus = entity.syllabus;
  if (typeof syllabus === "string") {
    try { syllabus = JSON.parse(syllabus); } catch { syllabus = []; }
  }
  return Array.isArray(syllabus) ? syllabus.filter((item) => typeof item === "string" && examContentText(item)) : [];
}

/** Keep existing exam tabs with mapped content indexable; consolidate only empty or duplicate aliases. */
export function isSubstantiveExamTab(entity, tab) {
  if (!entity || !tab) return false;
  // These sections may read separate linked-college and FAQ records after hydration.
  if (tab === "colleges" || tab === "faq") return true;
  // Both routes only repeat sections already present on the canonical exam root.
  if (tab === "overview" || tab === "highlights") return false;
  if (tab === "sample-paper") return Boolean(examPaperLinks(entity));
  if (tab === "dates") return Boolean(examContentText(entity.dates_content)) || examStructuredDates(entity).length > 0;
  if (tab === "syllabus") return examSyllabusItems(entity).length > 0;
  const fields = EXAM_TAB_FIELDS[tab];
  if (!fields?.length) return false;
  return fields.some((field) => Boolean(examContentText(entity[field])));
}
const EXAM_GENERATED_STRATEGY_SLUGS = new Set([
  "tips-and-tricks", "last-1-month-preparation-strategy", "last-2-minute-preparation-tips",
  ...[15, 7, 3, 2, 1].map((days) => `${days}-day${days === 1 ? "" : "s"}-preparation-strategy`),
  ...[18, 12, 8, 6, 3, 1].map((hours) => `${hours}-hour${hours === 1 ? "" : "s"}-preparation-strategy`),
  ...[30, 15, 10, 5].map((minutes) => `${minutes}-minute-preparation-tips`),
]);

function examPaperLinks(entity) {
  let papers = entity.question_papers;
  if (typeof papers === "string") {
    try { papers = JSON.parse(papers); } catch { papers = []; }
  }
  const links = [
    ...(entity.sample_paper_url ? [{ label: "Sample paper PDF", url: entity.sample_paper_url }] : []),
    ...(Array.isArray(papers) ? papers : []),
  ].filter((paper) => paper && String(paper.label || "").trim() && articleSafeUrl(paper.url) && paper.url !== "#");
  if (!links.length) return "";
  return `<section><h2>Available question papers</h2><ul>${links.map((paper) => `<li>${escapeHtml(String(paper.label || "Question paper"))}</li>`).join("")}</ul></section>`;
}

function examPrerenderBody(entity, tab) {
  if (!tab) return ["summary_content", "dates_content", "syllabus_content", "result_content"].map((field) => articlePrerenderBlocks(entity[field])).join("");
  const fields = EXAM_TAB_FIELDS[tab];
  if (!fields) return articlePrerenderBlocks(entity.summary_content);
  const papers = tab === "sample-paper" ? examPaperLinks(entity) : "";
  const syllabus = tab === "syllabus" && examSyllabusItems(entity).length
    ? `<ul>${examSyllabusItems(entity).map((item) => `<li>${articlePrerenderBlocks(item)}</li>`).join("")}</ul>` : "";
  const dates = tab === "dates" && examStructuredDates(entity).length
    ? `<section><h2>Important dates</h2><ul>${examStructuredDates(entity).map((item) => `<li>${escapeHtml(String(item.event))}: ${escapeHtml(String(item.date))}</li>`).join("")}</ul></section>` : "";
  const content = fields.map((field) => articlePrerenderBlocks(entity[field])).filter(Boolean).join("");
  return `${papers}${syllabus}${dates}${content}`;
}

export function entityEdgeSeo(entity, url, entityType) {
  const config = ENTITY_SEO[entityType];
  if (!config) return edgeSeoFor(url);
  const segments = cleanPath(url.pathname).split("/").filter(Boolean);
  // College/course section routes display the same full entity page, not separate content.
  const fullPageEntity = entityType === "colleges" || entityType === "courses";
  const canonicalSlug = entity.slug ? `${entity.slug}${entity.short_id ? `-${entity.short_id}` : ""}` : segments[1];
  const examTabSlug = entityType === "exams" ? segments.at(-1) : "";
  const examStrategyAlias = entityType === "exams" && segments.length > 2
    && (EXAM_GENERATED_STRATEGY_SLUGS.has(examTabSlug) || (examTabSlug === "sample-paper" && !examPaperLinks(entity)));
  const examTabIndexable = entityType !== "exams" || segments.length <= 2 || isSubstantiveExamTab(entity, examTabSlug);
  const canonical = `${SITE_URL}${fullPageEntity || examStrategyAlias || !examTabIndexable ? `/${entityType}/${canonicalSlug}` : cleanPath(url.pathname)}`;
  const tab = segments.length > 2 ? titleCase(segments.at(-1)) : "";
  const name = String(entity.name || entity.full_name || titleCase(segments[1])).trim();
  const rawTitle = articlePlainText(entity.meta_title) || config.fallbackTitle(name);
  const titleWithTab = tab ? `${name} ${tab}` : rawTitle;
  const title = titleWithTab.includes("DekhoCampus") ? titleWithTab : `${titleWithTab} | DekhoCampus`;
  const tabContent = entityType === "exams" && tab ? EXAM_TAB_FIELDS[segments.at(-1)]?.map((field) => articlePlainText(entity[field])).find(Boolean) : "";
  const description = (tabContent ? tabContent.slice(0, 180) : "") || (entityType === "exams" && segments.at(-1) === "sample-paper"
    ? `Browse available sample and previous year papers for ${name}. Check the exam authority for the current pattern and dates.` : "")
    || articlePlainText(entity.page_summary || entity.meta_description || entity.description)
    || `Explore verified ${config.label.toLowerCase()} information for ${name} on DekhoCampus.`;
  const image = absoluteMediaUrl(entityType === "exams" ? entity.logo || entity.image : entity.image || entity.logo);
  const imageAlt = config.imageAlt(name, entityType === "exams" ? Boolean(entity.logo) : !entity.image && Boolean(entity.logo));
  const modifiedAt = entity.updated_at;
  const videoEmbedUrl = youtubeEmbedUrl(entity.youtube_video_url);
  const imageObject = image ? {
    "@type": "ImageObject",
    "@id": `${canonical}#primaryimage`,
    url: image,
    contentUrl: image,
    caption: imageAlt,
  } : null;
  const entitySchema = {
    "@type": config.schemaType,
    "@id": `${canonical}#entity`,
    name,
    url: canonical,
    description,
    ...(image ? { image: { "@id": `${canonical}#primaryimage` } } : {}),
    ...(entityType === "colleges" && (entity.city || entity.state) ? {
      address: {
        "@type": "PostalAddress",
        ...(entity.city ? { addressLocality: String(entity.city) } : {}),
        ...(entity.state ? { addressRegion: String(entity.state) } : {}),
        addressCountry: "IN",
      },
    } : {}),
    ...(entityType === "courses" ? {
      provider: { "@id": `${SITE_URL}/#organization` },
    } : {}),
  };
  const breadcrumbItems = [
    { "@type": "ListItem", position: 1, name: "Home", item: SITE_URL },
    { "@type": "ListItem", position: 2, name: `${config.label}s`, item: `${SITE_URL}/${entityType}` },
    { "@type": "ListItem", position: 3, name, item: fullPageEntity ? canonical : `${SITE_URL}/${entityType}/${segments[1]}` },
  ];
  if (tab && !fullPageEntity) breadcrumbItems.push({ "@type": "ListItem", position: 4, name: tab, item: canonical });

  return {
    canonical,
    description,
    image,
    imageAlt,
    indexable: examTabIndexable && !examStrategyAlias,
    title,
    structuredData: {
      "@context": "https://schema.org",
      "@graph": [
        {
          "@type": "Organization",
          "@id": `${SITE_URL}/#organization`,
          name: "DekhoCampus",
          url: SITE_URL,
          logo: { "@type": "ImageObject", url: `${SITE_URL}/logo.png` },
        },
        ...(imageObject ? [imageObject] : []),
        ...(videoEmbedUrl && image && modifiedAt ? [{
          "@type": "VideoObject",
          "@id": `${canonical}#video`,
          name: `${name} video guide`,
          description,
          thumbnailUrl: [image],
          uploadDate: modifiedAt,
          embedUrl: videoEmbedUrl,
        }] : []),
        entitySchema,
        {
          "@type": "WebPage",
          "@id": `${canonical}#webpage`,
          url: canonical,
          name,
          description,
          mainEntity: { "@id": `${canonical}#entity` },
          breadcrumb: { "@id": `${canonical}#breadcrumb` },
          ...(image ? { primaryImageOfPage: { "@id": `${canonical}#primaryimage` } } : {}),
          ...(modifiedAt ? { dateModified: modifiedAt } : {}),
        },
        {
          "@type": "BreadcrumbList",
          "@id": `${canonical}#breadcrumb`,
          itemListElement: breadcrumbItems,
        },
      ],
    },
    prerenderHtml: `<article data-dc-edge-prerender style="max-width:1180px;margin:24px auto;padding:0 20px;font-family:var(--font-site,sans-serif);line-height:1.6;color:#111827">${image ? `<img src="${escapeHtml(image)}" alt="${escapeHtml(imageAlt)}" width="${entityType === "exams" ? 96 : 1200}" height="${entityType === "exams" ? 96 : 675}" style="display:block;${entityType === "exams" ? "width:96px;height:96px;aspect-ratio:1;object-fit:contain" : "width:100%;height:auto;aspect-ratio:16/9;object-fit:cover"}" loading="eager" fetchpriority="high" decoding="async">` : ""}<h1>${escapeHtml(entityType === "exams" && tab ? `${name} ${tab}` : name)}</h1><p>${escapeHtml(description)}</p>${entityType === "exams" ? examPrerenderBody(entity, segments.length > 2 ? segments.at(-1) : "") : (entityType === "colleges" ? ["admission_process", "course_fee_content", "placement_content", "facilities_content"] : ["about_content", "subjects_content", "scope_content", "placements_content"]).map((field) => articlePrerenderBlocks(entity[field], /placement/.test(field) ? `${name} placements` : "")).join("")}</article>`,
  };
}

export function articleEdgeSeo(article, url) {
  const language = articleLanguage(article.language_code);
  const languageVersions = orderedArticleVersions(article.language_versions);
  const alternates = articleAlternates(languageVersions);
  const canonical = `${SITE_URL}${cleanPath(url.pathname)}`;
  const title = String(article.meta_title || article.title || "Education News").trim();
  const description = articlePlainText(article.meta_description || article.description || "");
  const coverImage = absoluteMediaUrl(article.featured_image).replace(`${SITE_URL}/storage/v1/object/public/`, "https://aws-origin.dekhocampus.com/storage/v1/object/public/");
  const image = socialImageUrl(article.featured_image);
  const imageAlt = String(article.title || title);
  const excerpt = (articlePlainText(article.description) || description).slice(0, 240);
  const publishedAt = article.published_at || article.created_at;
  const modifiedAt = article.updated_at || publishedAt;
  const authorName = String(article.resolved_author?.name || article.author || "DekhoCampus Editorial");
  const authorSlug = String(article.resolved_author?.slug || "");
  const authorIsOrganization = /dekhocampus/i.test(authorName);
  const author = { "@type": authorIsOrganization ? "Organization" : "Person", name: authorName, ...(authorSlug ? { url: `${SITE_URL}/author/${encodeURIComponent(authorSlug)}` } : authorIsOrganization ? { url: `${SITE_URL}/about-us` } : {}) };
  const publicationLabel = publishedAt && Number.isFinite(new Date(publishedAt).getTime())
    ? new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit", hour12: true }).format(new Date(publishedAt))
    : "";
  return {
    canonical,
    language: language.code,
    alternates,
    description,
    image,
    imageAlt,
    ogType: "article",
    imageWidth: image.includes("/share-image/") ? 1200 : undefined,
    imageHeight: image.includes("/share-image/") ? 675 : undefined,
    imageType: image.includes("/share-image/") ? "image/jpeg" : undefined,
    indexable: true,
    title: title.includes("DekhoCampus") ? title : `${title} | DekhoCampus`,
    structuredData: {
      "@context": "https://schema.org",
      "@graph": [
        {
          "@type": "Organization",
          "@id": `${SITE_URL}/#organization`,
          name: "DekhoCampus",
          url: SITE_URL,
          logo: { "@type": "ImageObject", url: `${SITE_URL}/logo.png` },
        },
        {
          "@type": "WebPage",
          inLanguage: language.code,
          "@id": `${canonical}#webpage`,
          url: canonical,
          name: String(article.title || title),
          description,
          breadcrumb: { "@id": `${canonical}#breadcrumb` },
          ...(image ? { primaryImageOfPage: { "@type": "ImageObject", url: image, contentUrl: image, caption: imageAlt } } : {}),
          ...(publishedAt ? { datePublished: publishedAt } : {}),
          ...(modifiedAt ? { dateModified: modifiedAt } : {}),
        },
        {
          "@type": "BreadcrumbList",
          "@id": `${canonical}#breadcrumb`,
          itemListElement: [
            { "@type": "ListItem", position: 1, name: "Home", item: SITE_URL },
            { "@type": "ListItem", position: 2, name: "News", item: `${SITE_URL}/news` },
            { "@type": "ListItem", position: 3, name: String(article.title || title), item: canonical },
          ],
        },
        {
          "@type": "NewsArticle",
          inLanguage: language.code,
          "@id": `${canonical}#article`,
          headline: String(article.title || title),
          description,
          ...(image ? { image: [image] } : {}),
          ...(publishedAt ? { datePublished: publishedAt } : {}),
          ...(modifiedAt ? { dateModified: modifiedAt } : {}),
          author,
          publisher: { "@id": `${SITE_URL}/#organization` },
          mainEntityOfPage: { "@id": `${canonical}#webpage` },
        },
      ],
    },
    prerenderHtml: `<article data-dc-edge-prerender style="max-width:860px;margin:32px auto;padding:0 20px;font-family:var(--font-site,sans-serif);line-height:1.65;color:#111827"><p>By ${authorSlug ? `<a href="/author/${encodeURIComponent(authorSlug)}">${escapeHtml(authorName)}</a>` : escapeHtml(authorName)}${publicationLabel ? ` · <time datetime="${escapeHtml(publishedAt)}">${escapeHtml(publicationLabel)} IST</time>` : ""}</p><h1>${escapeHtml(article.title || title)}</h1>${languageVersions.length > 1 ? `<nav aria-label="Article languages">${languageVersions.map((version) => `<a href="/news/${escapeHtml(version.slug)}" hreflang="${escapeHtml(version.language_code || "en")}" lang="${escapeHtml(version.language_code || "en")}">${escapeHtml(articleLanguage(version.language_code).label)}</a>`).join(" · ")}</nav>` : ""}${excerpt ? `<p>${escapeHtml(excerpt)}</p>` : ""}${coverImage ? `<img src="${escapeHtml(coverImage)}" alt="${escapeHtml(imageAlt)}" width="1600" height="870" style="display:block;width:100%;height:auto;aspect-ratio:1600/870;object-fit:cover" loading="eager" fetchpriority="high" decoding="async">` : ""}${articlePrerenderBlocks(addCbseSamplePaperLinks(article.title, article.content))}</article>`,
  };
}

export function applyEdgeSeo(html, metadata) {
  const title = escapeHtml(metadata.title);
  const description = escapeHtml(metadata.description);
  const canonical = escapeHtml(metadata.canonical);
  const robots = metadata.indexable
    ? "index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1"
    : "noindex, follow, noarchive";

  let output = replaceOrInsert(html, /<title>[\s\S]*?<\/title>/i, `<title>${title}</title>`);
  output = output.replace(/<html\b[^>]*>/i, (tag) => `${tag.replace(/\s+lang=["'][^"']*["']/i, "").slice(0, -1)} lang="${escapeHtml(metadata.language || "en")}">`);
  output = output.replace(/<link\b(?=[^>]*\bhreflang=)[^>]*>/gi, "");
  output = output.replace(/<\/head>/i, `${(metadata.alternates || []).map(({ language, href }) => `<link rel="alternate" hreflang="${escapeHtml(language)}" href="${escapeHtml(new URL(href, SITE_URL).href)}">`).join("\n")}</head>`);
  output = replaceOrInsert(output, /<meta\s+name=["']description["'][^>]*>/i, `<meta name="description" content="${description}">`);
  output = replaceOrInsert(output, /<meta\s+name=["']robots["'][^>]*>/i, `<meta name="robots" content="${robots}">`);
  output = output.replace(/<link\b(?=[^>]*\brel=["']canonical["'])[^>]*>/gi, "");
  output = output.replace(/<\/head>/i, `    <link rel="canonical" href="${canonical}">\n  </head>`);
  output = replaceOrInsert(output, /<meta\s+property=["']og:title["'][^>]*>/i, `<meta property="og:title" content="${title}">`);
  output = replaceOrInsert(output, /<meta\s+property=["']og:description["'][^>]*>/i, `<meta property="og:description" content="${description}">`);
  output = replaceOrInsert(output, /<meta\s+property=["']og:url["'][^>]*>/i, `<meta property="og:url" content="${canonical}">`);
  output = replaceOrInsert(output, /<meta\s+property=["']og:type["'][^>]*>/i, `<meta property="og:type" content="${escapeHtml(metadata.ogType || "website")}">`);
  output = replaceOrInsert(output, /<meta\s+name=["']twitter:title["'][^>]*>/i, `<meta name="twitter:title" content="${title}">`);
  output = replaceOrInsert(output, /<meta\s+name=["']twitter:description["'][^>]*>/i, `<meta name="twitter:description" content="${description}">`);
  output = replaceOrInsert(output, /<meta\s+name=["']twitter:url["'][^>]*>/i, `<meta name="twitter:url" content="${canonical}">`);
  if (metadata.image) {
    const image = escapeHtml(metadata.image);
    const imageAlt = escapeHtml(metadata.imageAlt || metadata.title);
    output = replaceOrInsert(output, /<meta\s+property=["']og:image["'][^>]*>/i, `<meta property="og:image" content="${image}">`);
    output = replaceOrInsert(output, /<meta\s+property=["']og:image:alt["'][^>]*>/i, `<meta property="og:image:alt" content="${imageAlt}">`);
    if (metadata.imageType) output = replaceOrInsert(output, /<meta\s+property=["']og:image:type["'][^>]*>/i, `<meta property="og:image:type" content="${escapeHtml(metadata.imageType)}">`);
    if (metadata.imageWidth) output = replaceOrInsert(output, /<meta\s+property=["']og:image:width["'][^>]*>/i, `<meta property="og:image:width" content="${Number(metadata.imageWidth)}">`);
    if (metadata.imageHeight) output = replaceOrInsert(output, /<meta\s+property=["']og:image:height["'][^>]*>/i, `<meta property="og:image:height" content="${Number(metadata.imageHeight)}">`);
    output = replaceOrInsert(output, /<meta\s+name=["']twitter:image["'][^>]*>/i, `<meta name="twitter:image" content="${image}">`);
    output = replaceOrInsert(output, /<meta\s+name=["']twitter:image:alt["'][^>]*>/i, `<meta name="twitter:image:alt" content="${imageAlt}">`);
  }
  if (metadata.structuredData) {
    const json = JSON.stringify(metadata.structuredData).replace(/</g, "\\u003c");
    output = output.replace(/<\/head>/i, `    <script type="application/ld+json" data-dc-edge-schema>${json}</script>\n  </head>`);
  }
  if (metadata.initialData) {
    // JSON stays inert even when an editor's text contains a closing script tag.
    const json = JSON.stringify(metadata.initialData).replace(/</g, "\\u003c");
    output = output.replace(/<\/head>/i, `<script id="dc-initial-page-data" type="application/json">${json}</script></head>`);
  }
  if (metadata.prerenderHtml) {
    // The static first-paint shell belongs to the homepage, not to article or archive HTML.
    output = output.replace(/<div id="dc-first-paint-shell"(?: hidden)?>(?:<\/div>|[\s\S]*?<\/main>\s*<\/div>)/i, "");
    output = output.replace(/<div id="dc-edge-fallback" data-dc-home-fallback>[\s\S]*?<\/main>\s*<\/div>/i, "");
    // Keep crawlable content outside React's root so a failed client render cannot erase it.
    output = output.replace(/(<div\s+id=["']root["']\s*>\s*<\/div>)/i, `$1<div id="dc-edge-fallback">${metadata.prerenderHtml}</div>`);
  }
  return output;
}

export function applyHomeCriticalCssDelivery(html) {
  const stylesheetPattern = /<link\b(?=[^>]*\brel=["']stylesheet["'])(?=[^>]*\bhref=["'](\/assets\/index-[^"']+\.css)["'])[^>]*>/i;
  return html.replace(stylesheetPattern, (stylesheet, href) => [
    `<link rel="preload" as="style" href="${href}" crossorigin data-dc-app-style onload="this.onload=null;this.rel='stylesheet'">`,
    `<noscript>${stylesheet}</noscript>`,
  ].join(""));
}
