import { randomUUID } from "node:crypto";
import { DeleteObjectsCommand, GetObjectCommand, ListObjectsV2Command, PutObjectCommand } from "@aws-sdk/client-s3";
import { prisma } from "./db.mjs";
import { storageConfig } from "./storage.mjs";
import { queueIndexNowUrls } from "./indexnow.mjs";

const PUBLISH_TARGET = "https://dekhocampus.com";
const SITEMAP_PREFIX = "system-sitemaps";
const BUILD_SEED_PREFIX = `${SITEMAP_PREFIX}/build-seeds`;
const CHUNK_SIZE = 3_000;
const MIN_FILTER_RESULTS = 3;
const GENERATION_RETENTION_MS = 30 * 24 * 60 * 60 * 1000;
const DB_QUERY_CONCURRENCY = 2;
const OBJECT_IO_CONCURRENCY = 4;
const NEWS_WINDOW_MS = 2 * 24 * 60 * 60 * 1000;
const NEWS_SITEMAP_LIMIT = 1_000;
const RECENT_ARTICLE_LIMIT = 1_000;
const RECENT_ENTITY_LIMIT = 1_000;
const RECENT_ENTITY_SOURCES = [
  { table: "colleges", prefix: "/colleges", shortId: true },
  { table: "courses", prefix: "/courses", shortId: true },
  { table: "exams", prefix: "/exams", shortId: true },
  { table: "scholarships", prefix: "/scholarships" },
  { table: "career_profiles", prefix: "/careers" },
  { table: "jobs", prefix: "/jobs" },
  { table: "landing_pages", prefix: "/landing" },
  { table: "promoted_programs", prefix: "/premium-programs" },
  { table: "authors", prefix: "/author" },
];
const COLLEGE_FEE_RANGES = [
  "Less than 1 Lakh", "1 - 2 Lakh", "2 - 3 Lakh", "3 - 5 Lakh", "5 - 7 Lakh",
  "7 - 10 Lakh", "15 - 20 Lakh", "20 - 25 Lakh", "Above 25 Lakh",
];
const COLLEGE_EXAMS = [
  "JEE Main", "GATE", "CAT", "NEET", "CMAT", "XAT", "CUET", "MHT CET", "KCET", "CLAT",
  "NATA", "COMEDK UGET", "WBJEE", "JEE Advanced", "BITSAT", "VITEEE", "SRMJEEE", "MAH MBA CET",
  "AP EAMCET", "OJEE", "IPU CET", "NIFT", "NID DAT", "SNAP",
];
const COLLEGE_APPROVALS = ["AICTE", "UGC", "NAAC", "MCI", "BCI", "AACSB", "EQUIS"];
const COLLEGE_NAAC_GRADES = ["A++", "A+", "A", "B++", "B+", "B"];
const COURSE_GROUPS = [
  "B.E. / B.Tech", "B.Sc.", "Ph.D.", "M.Sc.", "MBA/PGDM", "B.A.", "M.E./M.Tech", "UG Diploma",
  "PG Diploma", "M.A.", "Certificate", "M.Tech", "BBA", "B.Com", "B.Tech", "MBA", "MD", "M.Phil",
  "After 10th Diploma", "B.Ed", "B.Sc(Hons.)", "M.Com", "Diploma", "LL.M.", "M.Pharma", "B.A. (Hons)",
  "MS", "B.Des", "BFA", "BCA", "PGDM", "B.Pharma", "LL.B.", "MCA", "Other",
];
const COURSE_GROUPS_BY_CATEGORY = new Map(Object.entries({
  Engineering: ["B.E. / B.Tech", "B.Tech", "M.E./M.Tech", "M.Tech"],
  Science: ["B.Sc.", "M.Sc."],
  Management: ["MBA/PGDM", "MBA", "PGDM", "BBA"],
  Commerce: ["B.Com"],
  Law: ["LL.B."],
  Research: ["Ph.D."],
  "Computer Applications": ["BCA", "MCA"],
  "IT and Software": ["BCA", "MCA"],
}));
const COURSE_SPECIALIZATIONS = [
  "Computer Science", "Mechanical Engineering", "Civil Engineering", "Electrical Engineering",
  "Electronics & Communication Engineering", "Chemical Engineering", "Information Technology", "Biotechnology",
  "Finance", "Marketing", "Human Resources", "Operations", "General Management", "International Business",
  "Business Analytics", "Data Science", "Artificial Intelligence", "Psychology", "Economics", "Political Science",
  "Sociology", "History", "English", "Mathematics", "Physics", "Chemistry", "Biology", "Fashion Design",
  "Interior Design", "Hotel / Hospitality Management", "Journalism", "Photography", "Pharmacy",
  "Nursing & Midwifery", "Public Health & Management",
];
const EXAM_GROUPS = ["B.E. / B.Tech", "MBA/PGDM", "LL.B.", "M.E./M.Tech", "PGPM", "MBA", "MBBS", "MD", "A.M.E."];
const EXAM_GROUPS_BY_CATEGORY = new Map(Object.entries({
  Engineering: ["B.E. / B.Tech", "M.E./M.Tech"],
  Management: ["MBA/PGDM", "PGPM", "MBA"],
  Law: ["LL.B."],
  Medical: ["MBBS", "MD"],
  Aviation: ["A.M.E."],
}));
const EXAM_TABS = ["overview", "highlights", "dates", "application", "eligibility", "syllabus", "pattern", "preparation", "admit-card", "answer-key", "results", "counselling", "cutoff", "colleges", "faq"];
// Strategy routes reuse the full exam page with generated advice. Do not submit
// every variant as an independent page; a real paper collection can stand alone.
function hasExamPapers(row) {
  const direct = String(row.sample_paper_url || "").trim();
  if (direct && direct !== "#") return true;
  const papers = typeof row.question_papers === "string" ? (() => { try { return JSON.parse(row.question_papers); } catch { return []; } })() : row.question_papers;
  return Array.isArray(papers) && papers.some((paper) => paper && typeof paper.label === "string" && paper.label.trim() && typeof paper.url === "string" && paper.url.trim() && paper.url.trim() !== "#");
}
const REBUILT_ROOTS = [
  "/colleges/", "/courses/", "/exams/", "/news/", "/careers/", "/scholarships/", "/landing/",
  "/cat-universe/", "/premium-programs/", "/jobs/", "/vacancies/", "/author/", "/legal/",
  "/study-material/", "/college-study-material/",
];
const CAT_EXPERIENCE_ENTRIES = [
  { path: "/cat-universe/cat-2026-preparation-kit", changefreq: "weekly", priority: "0.86" },
  { path: "/cat-universe/ai-interview-practice", changefreq: "weekly", priority: "0.82" },
  { path: "/cat-universe/ai-coach", changefreq: "weekly", priority: "0.82" },
];
const CURATED_DISCOVERY_ENTRIES = [
  "/colleges/top-engineering-colleges-in-india",
  "/colleges/top-btech-colleges-in-india",
  "/colleges/top-engineering-colleges-in-delhi-ncr",
  "/colleges/top-engineering-colleges-in-bangalore",
  "/colleges/top-engineering-colleges-in-pune",
  "/colleges/top-engineering-colleges-in-hyderabad",
  "/colleges/top-management-colleges-in-india",
  "/colleges/top-mba-colleges-in-india",
  "/colleges/top-bba-colleges-in-india",
  "/colleges/top-mba-colleges-in-delhi-ncr",
  "/colleges/top-mba-colleges-in-mumbai",
  "/colleges/top-mba-colleges-in-bangalore",
  "/colleges/top-medical-colleges-in-india",
  "/colleges/top-mbbs-colleges-in-india",
  "/colleges/top-medical-colleges-in-karnataka",
  "/colleges/top-law-colleges-in-india",
  "/colleges/top-llb-colleges-in-india",
  "/colleges/top-pharmacy-colleges-in-india",
  "/courses/top-btech-courses-in-india",
  "/courses/top-mba-courses-in-india",
  "/courses/top-bca-courses-in-india",
  "/courses/top-mca-courses-in-india",
  "/courses/top-online-courses-in-india",
  "/courses/top-distance-courses-in-india",
  "/exams/top-engineering-entrance-exams-in-india",
  "/exams/top-medical-entrance-exams-in-india",
  "/exams/top-management-entrance-exams-in-india",
  "/exams/top-law-entrance-exams-in-india",
  "/exams/top-national-entrance-exams-in-india",
  "/exams/top-state-entrance-exams-in-india",
].map((path) => ({ path, changefreq: "weekly", priority: "0.72" }));

async function boundedMap(values, concurrency, mapper) {
  const output = new Array(values.length);
  let cursor = 0;
  let terminalError;
  const workers = Array.from({ length: Math.min(Math.max(1, concurrency), values.length) }, async () => {
    while (!terminalError) {
      const index = cursor;
      cursor += 1;
      if (index >= values.length) return;
      try {
        output[index] = await mapper(values[index], index);
      } catch (error) {
        terminalError = error;
      }
    }
  });
  await Promise.all(workers);
  if (terminalError) throw terminalError;
  return output;
}

function publishError(status, code, message) {
  const error = new Error(message);
  error.status = status;
  error.code = code;
  return error;
}

function escapeXml(value) {
  return String(value).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/\"/g, "&quot;").replace(/'/g, "&apos;");
}

function decodeXml(value) {
  return String(value).replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'");
}

function dateOnly(value) {
  if (!value) return undefined;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? undefined : date.toISOString().slice(0, 10);
}

function tagSlug(value) {
  const tag = String(value || "").trim();
  if (!tag || tag.length > 80 || /(?:https?:\/\/|\/storage\/|@)/i.test(tag)) return null;
  const slug = tag.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  return slug && slug.length <= 80 ? slug : null;
}

function generatedCollegeStudyPlaceholder(row) {
  // These explicit seed markers belong to generated demo records. Do not
  // submit their empty subject pages while preserving every real programme.
  return [row.slug, row.program_slug, row.university_slug]
    .some((part) => /^seed-(?:prog|univ|subj)-[a-z0-9-]+$/.test(String(part || "")));
}

function substantiveStudyDescription(value) {
  return String(value || "").replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim().length >= 160;
}

function actionableStudyResource(row, allowText = true) {
  if (/^seed resource \d+(?:\s*-\s*.+)?$/i.test(String(row.title || "").trim())) return false;
  const hasFile = [row.file_url, row.external_url].some((value) => {
    const url = String(value || "").trim();
    if (url.startsWith("/storage/v1/object/public/")) return true;
    try {
      const parsed = new URL(url);
      if (!/^https?:$/.test(parsed.protocol)) return false;
      if (["example.com", "www.example.com", "example.org", "example.net", "placeholder.dekhocampus.com", "localhost", "127.0.0.1"].includes(parsed.hostname)) return false;
      if (["africau.edu", "www.africau.edu"].includes(parsed.hostname) && parsed.pathname === "/images/default/sample.pdf") return false;
      return !/^\/seed\/resource-\d+\.pdf$/i.test(parsed.pathname);
    } catch {
      return false;
    }
  });
  return hasFile || (allowText && (substantiveStudyDescription(row.description) || substantiveStudyDescription(row.content_html)));
}

function canonicalPath(value) {
  try {
    const url = new URL(decodeXml(value), PUBLISH_TARGET);
    if (!/(^|\.)dekhocampus\.com$/i.test(url.hostname)) return null;
    return `${url.pathname || "/"}${url.search}`;
  } catch {
    return null;
  }
}

// Shareable form presets and route aliases are not independent search pages.
// Filter them even when an older immutable seed or published sitemap still
// contains them, so a live rebuild cannot reintroduce low-value URLs.
function isNonIndexableHelperSitemapPath(rawPath) {
  const path = String(rawPath || "").split(/[?#]/, 1)[0].replace(/\/+$/, "") || "/";
  if (path === "/tools/lock-target") return true;
  if (["/achieve-target", "/roadmap", "/dream-college-roadmap"].includes(path)) return true;
  return ["/lock-target", "/achieve-target", "/roadmap", "/dream-college-roadmap", "/resources", "/eligibility-checker", "/college-predictor"]
    .some((root) => path.startsWith(`${root}/`));
}

function jsonValues(value) {
  if (value == null || value === "") return [];
  if (Array.isArray(value)) return value.flatMap(jsonValues);
  if (typeof value === "object") {
    const preferredKeys = ["url", "src", "image", "image_url", "imageUrl", "path", "publicUrl"];
    const preferred = preferredKeys.flatMap((key) => jsonValues(value[key]));
    return preferred.length ? preferred : Object.values(value).flatMap(jsonValues);
  }
  if (typeof value !== "string") return [];
  const trimmed = value.trim();
  if (!trimmed) return [];
  if (/^[\[{]/.test(trimmed)) {
    try { return jsonValues(JSON.parse(trimmed)); } catch { /* use the raw value */ }
  }
  return [trimmed];
}

function facetValues(value) {
  if (value == null || value === "") return [];
  if (Array.isArray(value)) return value.flatMap(facetValues);
  if (typeof value === "object") return Object.values(value).flatMap(facetValues);
  const trimmed = String(value).trim();
  if (!trimmed) return [];
  if (/^[\[{]/.test(trimmed)) {
    try { return facetValues(JSON.parse(trimmed)); } catch { /* use the raw value */ }
  }
  return [trimmed];
}

function embeddedImageValues(value) {
  if (typeof value !== "string" || !value.trim()) return [];
  return [
    ...[...value.matchAll(/<img\b[^>]*\bsrc\s*=\s*["']([^"']+)["'][^>]*>/gi)].map((match) => match[1]),
    ...[...value.matchAll(/!\[[^\]]*\]\(([^\s)]+)(?:\s+["'][^"']*["'])?\)/g)].map((match) => match[1]),
  ];
}

function canonicalImageLocation(value) {
  try {
    const url = new URL(value, PUBLISH_TARGET);
    if (!/^https?:$/.test(url.protocol) || !/\.(?:avif|gif|jpe?g|png|svg|webp)$/i.test(url.pathname)) return null;
    if (/^\/storage\/v1\/object\/public\//.test(url.pathname)) return `${PUBLISH_TARGET}${url.pathname}${url.search}`;
    if (!value.includes("://") && !value.startsWith("/")) {
      return `${PUBLISH_TARGET}/storage/v1/object/public/${url.pathname.replace(/^\/+/, "")}${url.search}`;
    }
    return url.href;
  } catch {
    return null;
  }
}

function imageLocations(row, fields) {
  const seen = new Set();
  return fields.flatMap((field) => [
    ...jsonValues(row?.[field]),
    ...embeddedImageValues(row?.[field]),
  ]).flatMap((value) => {
    const location = canonicalImageLocation(value);
    if (!location || seen.has(location)) return [];
    seen.add(location);
    return [location];
  });
}

function sitemapXml(entries) {
  const hasImages = entries.some((entry) => entry.images?.length);
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    `<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"${hasImages ? ' xmlns:image="http://www.google.com/schemas/sitemap-image/1.1"' : ""}>`,
    ...entries.map((entry) => [
      "  <url>",
      `    <loc>${escapeXml(`${PUBLISH_TARGET}${entry.path}`)}</loc>`,
      entry.lastmod ? `    <lastmod>${entry.lastmod}</lastmod>` : null,
      ...(entry.images || []).map((location) => `    <image:image><image:loc>${escapeXml(location)}</image:loc></image:image>`),
      "  </url>",
    ].filter(Boolean).join("\n")),
    "</urlset>",
  ].join("\n");
}

function newsSitemapEntries(articles, now = Date.now()) {
  const cutoff = now - NEWS_WINDOW_MS;
  return articles
    .flatMap((article) => {
      const publishedAt = new Date(article.created_at || article.updated_at || 0);
      const title = String(article.title || "").trim();
      if (!article.slug || !title || Number.isNaN(publishedAt.getTime()) || publishedAt.getTime() < cutoff) return [];
      return [{ path: `/news/${article.slug}`, title, language: article.language_code || "en", publicationDate: publishedAt.toISOString() }];
    })
    .sort((left, right) => right.publicationDate.localeCompare(left.publicationDate))
    .slice(0, NEWS_SITEMAP_LIMIT);
}

function newsSitemapXml(entries) {
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:news="http://www.google.com/schemas/sitemap-news/0.9">',
    ...entries.map((entry) => [
      "  <url>",
      `    <loc>${escapeXml(`${PUBLISH_TARGET}${entry.path}`)}</loc>`,
      "    <news:news>",
      "      <news:publication>",
      "        <news:name>DekhoCampus</news:name>",
      `        <news:language>${escapeXml(entry.language || "en")}</news:language>`,
      "      </news:publication>",
      `      <news:publication_date>${escapeXml(entry.publicationDate)}</news:publication_date>`,
      `      <news:title>${escapeXml(entry.title)}</news:title>`,
      "    </news:news>",
      "  </url>",
    ].join("\n")),
    "</urlset>",
  ].join("\n");
}

function recentArticleEntries(articles) {
  return articles
    .filter((article) => String(article.slug || "").trim())
    .sort((left, right) => new Date(right.updated_at || right.created_at || 0).getTime() - new Date(left.updated_at || left.created_at || 0).getTime())
    .slice(0, RECENT_ARTICLE_LIMIT)
    .map((article) => ({ path: `/news/${article.slug}`, lastmod: dateOnly(article.updated_at || article.created_at) }));
}

async function recentEntityEntries(client) {
  const groups = await boundedMap(RECENT_ENTITY_SOURCES, DB_QUERY_CONCURRENCY, async ({ table, prefix, shortId }) => {
    const records = await client[table].findMany({
      where: { is_active: true },
      orderBy: [{ updated_at: "desc" }, { id: "desc" }],
      take: RECENT_ENTITY_LIMIT,
      select: { slug: true, updated_at: true, ...(shortId ? { short_id: true } : {}) },
    });
    return records.flatMap((row) => {
      const slug = String(row.slug || "").trim();
      if (!slug) return [];
      const suffix = shortId && row.short_id ? `-${row.short_id}` : "";
      return [{ path: `${prefix}/${slug}${suffix}`, lastmod: dateOnly(row.updated_at) }];
    });
  });
  return groups.flat();
}

function stripMarkup(value) {
  return String(value || "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
}

function newsFeedXml(articles) {
  const items = articles
    .filter((article) => article.slug && String(article.title || "").trim())
    .sort((left, right) => new Date(right.created_at || right.updated_at || 0).getTime() - new Date(left.created_at || left.updated_at || 0).getTime())
    .slice(0, 100);
  const lastBuildDate = items[0]?.updated_at || items[0]?.created_at || new Date().toISOString();
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<rss version="2.0" xmlns:media="http://search.yahoo.com/mrss/">',
    "  <channel>",
    "    <title>DekhoCampus Education News</title>",
    `    <link>${PUBLISH_TARGET}/news</link>`,
    "    <description>Latest Indian education, admission, counselling, exam and career updates from DekhoCampus.</description>",
    "    <language>en-IN</language>",
    `    <lastBuildDate>${escapeXml(new Date(lastBuildDate).toUTCString())}</lastBuildDate>`,
    ...items.map((article) => {
      const url = `${PUBLISH_TARGET}/news/${article.slug}`;
      const date = new Date(article.created_at || article.updated_at || 0);
      const summary = stripMarkup(article.content).slice(0, 320);
      const image = canonicalImageLocation(article.featured_image);
      return [
        "    <item>",
        `      <title>${escapeXml(article.title)}</title>`,
        `      <link>${escapeXml(url)}</link>`,
        `      <guid isPermaLink="true">${escapeXml(url)}</guid>`,
        !Number.isNaN(date.getTime()) ? `      <pubDate>${escapeXml(date.toUTCString())}</pubDate>` : null,
        summary ? `      <description>${escapeXml(summary)}</description>` : null,
        image ? `      <media:content url="${escapeXml(image)}" medium="image" />` : null,
        "    </item>",
      ].filter(Boolean).join("\n");
    }),
    "  </channel>",
    "</rss>",
  ].join("\n");
}

function sitemapIndex(generation, chunkNames) {
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    `  <sitemap><loc>${PUBLISH_TARGET}/news-sitemap.xml</loc></sitemap>`,
    `  <sitemap><loc>${PUBLISH_TARGET}/sitemap-0.xml</loc></sitemap>`,
    ...chunkNames.map((name) => `  <sitemap><loc>${PUBLISH_TARGET}/sitemap-files/${generation}/${name}.xml</loc></sitemap>`),
    "</sitemapindex>",
  ].join("\n");
}

function isFilterLanding(path) {
  return /^\/(?:colleges|courses|exams)\?/.test(path || "");
}

function mergeEntries(seed, dynamic) {
  const entries = new Map();
  for (const entry of seed) {
    // Filter pages are rebuilt from live MySQL records below. Keeping static
    // permutations here would reintroduce empty or near-duplicate crawl pages.
    if (entry.path && !isFilterLanding(entry.path)) entries.set(entry.path, entry);
  }
  for (const entry of dynamic) {
    if (!entry.path) continue;
    const current = entries.get(entry.path);
    if (!current) {
      entries.set(entry.path, entry);
      continue;
    }
    entries.set(entry.path, {
      ...current,
      ...entry,
      lastmod: [current.lastmod, entry.lastmod].filter(Boolean).sort().at(-1),
      images: [...new Set([...(current.images || []), ...(entry.images || [])])].slice(0, 1_000),
    });
  }
  return [...entries.values()];
}

function sitemapCategory(path) {
  const root = String(path || "").split(/[/?]/)[1];
  if (["colleges", "courses", "exams", "news", "scholarships"].includes(root)) return root;
  if (["study-material", "college-study-material"].includes(root)) return "study-material";
  return "other";
}

function categoryChunks(entries) {
  const groups = new Map();
  for (const entry of entries) {
    const category = sitemapCategory(entry.path);
    if (!groups.has(category)) groups.set(category, []);
    groups.get(category).push(entry);
  }
  return [...groups].flatMap(([category, rows]) => {
    const chunks = [];
    for (let index = 0; index < rows.length; index += CHUNK_SIZE) {
      chunks.push({ name: `${category}-${Math.floor(index / CHUNK_SIZE) + 1}`, entries: rows.slice(index, index + CHUNK_SIZE) });
    }
    return chunks;
  });
}

function objectRepository() {
  const config = storageConfig();
  if (config.provider !== "s3") throw publishError(503, "SITEMAP_STORAGE_NOT_CONFIGURED", "AWS S3 sitemap storage is not configured");
  return {
    async get(key, options = {}) {
      try {
        const result = await config.client.send(new GetObjectCommand({ Bucket: config.bucket, Key: key }));
        // Stream public sitemap chunks directly to the caller. Waiting for
        // transformToString() makes Nginx and Cloudflare wait for the whole
        // object before receiving headers, which is especially slow for the
        // larger catalogue chunks. Root/index reads still use a string because
        // the publisher needs to inspect their locations.
        const body = options.stream && typeof result.Body?.transformToWebStream === "function"
          ? result.Body.transformToWebStream()
          : await result.Body.transformToString();
        return { body, contentType: result.ContentType, cacheControl: result.CacheControl, etag: result.ETag };
      } catch (error) {
        if (error?.$metadata?.httpStatusCode === 404 || ["NoSuchKey", "NotFound"].includes(error?.name)) return null;
        throw error;
      }
    },
    async put(key, body, contentType = "application/xml; charset=utf-8") {
      await config.client.send(new PutObjectCommand({
        Bucket: config.bucket,
        Key: key,
        Body: body,
        ContentType: contentType,
        CacheControl: "public,max-age=300,must-revalidate",
        ServerSideEncryption: "AES256",
      }));
    },
    async list(prefix) {
      const objects = [];
      let continuationToken;
      do {
        const result = await config.client.send(new ListObjectsV2Command({ Bucket: config.bucket, Prefix: prefix, ContinuationToken: continuationToken }));
        objects.push(...(result.Contents || []).map((item) => ({ key: item.Key, lastModified: item.LastModified })));
        continuationToken = result.IsTruncated ? result.NextContinuationToken : undefined;
      } while (continuationToken);
      return objects;
    },
    async delete(keys) {
      if (!keys.length) return;
      for (let index = 0; index < keys.length; index += 1000) {
        await config.client.send(new DeleteObjectsCommand({ Bucket: config.bucket, Delete: { Objects: keys.slice(index, index + 1000).map((Key) => ({ Key })) } }));
      }
    },
  };
}

function publicKey(pathname) {
  if (/^\/(?:news-(?:sitemap|feed)|sitemap(?:-index|-\d+)?)\.xml$/.test(pathname)) return `${SITEMAP_PREFIX}/public/${pathname.slice(1)}`;
  const generationMatch = pathname.match(/^\/sitemap-files\/([a-f0-9-]{36})\/((?:sitemap|colleges|courses|exams|news|scholarships|study-material|other)-\d+\.xml)$/);
  return generationMatch ? `${SITEMAP_PREFIX}/generations/${generationMatch[1]}/${generationMatch[2]}` : null;
}

export async function readPublishedSitemap(request, options = {}) {
  if (!["GET", "HEAD"].includes(request.method)) return null;
  const pathname = new URL(request.url).pathname;
  const key = publicKey(pathname);
  if (!key) return null;
  // Recent sitemap rows come from the database, so new public pages need not
  // wait for the next full S3 catalog rebuild.
  const liveClient = options.prismaClient || (!options.repository ? prisma : null);
  if (liveClient && ["/news-sitemap.xml", "/sitemap-0.xml"].includes(pathname)) {
    try {
      const newsOnly = pathname === "/news-sitemap.xml";
      const now = options.now || Date.now();
      const articles = await liveClient.articles.findMany({
        where: {
          site_scope: "dekhocampus",
          status: "Published",
          is_active: true,
          ...(newsOnly ? { created_at: { gte: new Date(now - NEWS_WINDOW_MS) } } : {}),
        },
        orderBy: newsOnly ? [{ created_at: "desc" }, { id: "desc" }] : [{ updated_at: "desc" }, { id: "desc" }],
        take: newsOnly ? NEWS_SITEMAP_LIMIT : RECENT_ARTICLE_LIMIT,
        select: { slug: true, title: true, language_code: true, created_at: true, updated_at: true },
      });
      const xml = newsOnly
        ? newsSitemapXml(newsSitemapEntries(articles, now))
        : sitemapXml([...recentArticleEntries(articles), ...await recentEntityEntries(liveClient)]);
      return new Response(request.method === "HEAD" ? null : xml, {
        status: 200,
        headers: { "content-type": "application/xml; charset=utf-8", "cache-control": "public,max-age=30,must-revalidate" },
      });
    } catch (error) {
      console.error(`[sitemap] Live sitemap failed: ${error instanceof Error ? error.message : String(error)}`);
      return new Response("Live sitemap temporarily unavailable", { status: 503, headers: { "retry-after": "60", "cache-control": "no-store" } });
    }
  }
  const repository = options.repository || objectRepository();
  let object = await repository.get(key, { stream: true });
  if (!object && key.startsWith(`${SITEMAP_PREFIX}/generations/`)) {
    const filename = key.split("/").at(-1);
    const root = await repository.get(`${SITEMAP_PREFIX}/public/sitemap.xml`);
    const currentPath = root?.body.match(new RegExp(`<loc>[^<]*/sitemap-files/[a-f0-9-]{36}/(${filename.replace(".", "\\.")})</loc>`, "i"))?.[0]
      ?.match(/<loc>([^<]+)<\/loc>/i)?.[1];
    const currentKey = currentPath ? publicKey(new URL(currentPath, PUBLISH_TARGET).pathname) : null;
    if (currentKey) object = await repository.get(currentKey);
  }
  if (!object) return new Response("Sitemap not generated", { status: 404, headers: { "content-type": "text/plain; charset=utf-8" } });
  return new Response(request.method === "HEAD" ? null : object.body, {
    status: 200,
    headers: {
      "content-type": object.contentType || "application/xml; charset=utf-8",
      "cache-control": object.cacheControl || "public,max-age=300,must-revalidate",
      ...(object.etag ? { etag: object.etag } : {}),
    },
  });
}

function keyForPublicPath(pathname) {
  return publicKey(pathname) || `${SITEMAP_PREFIX}/public/${pathname.replace(/^\//, "")}`;
}

async function currentSeedEntries(repository, buildSeedSha) {
  const requestedSeed = String(buildSeedSha || "").trim();
  if (requestedSeed && !/^[0-9a-f]{40}$/.test(requestedSeed)) {
    throw publishError(400, "INVALID_SITEMAP_SEED", "The build sitemap seed must be identified by a full commit SHA");
  }
  const seedPrefix = requestedSeed ? `${BUILD_SEED_PREFIX}/${requestedSeed}` : `${SITEMAP_PREFIX}/public`;
  const root = await repository.get(`${seedPrefix}/sitemap.xml`);
  if (!root) throw publishError(503, "SITEMAP_SEED_MISSING", "The deployed sitemap seed is missing from AWS S3");
  const documents = [];
  if (/<sitemapindex\b/i.test(root.body)) {
    const locations = [...root.body.matchAll(/<loc>([\s\S]*?)<\/loc>/gi)].map((match) => canonicalPath(match[1]));
    if (!locations.length || locations.some((location) => !location)) {
      throw publishError(503, "SITEMAP_SEED_INCOMPLETE", "The deployed sitemap seed index is empty or invalid");
    }
    const loaded = await boundedMap(locations, OBJECT_IO_CONCURRENCY, async (location) => {
      const pathname = new URL(location, PUBLISH_TARGET).pathname;
      const filename = pathname.split("/").at(-1);
      if (requestedSeed && !/^(?:news-sitemap|sitemap-\d+)\.xml$/.test(filename || "")) {
        throw publishError(503, "SITEMAP_SEED_INCOMPLETE", "The immutable build seed references an invalid child sitemap");
      }
      const key = requestedSeed ? `${seedPrefix}/${filename}` : keyForPublicPath(pathname);
      const object = await repository.get(key);
      if (!object) throw publishError(503, "SITEMAP_SEED_INCOMPLETE", `The deployed sitemap seed is missing ${filename || "a child sitemap"}`);
      return object.body;
    });
    documents.push(...loaded);
  } else {
    documents.push(root.body);
  }
  const entries = [];
  for (const xml of documents) {
    for (const match of xml.matchAll(/<url>([\s\S]*?)<\/url>/gi)) {
      const location = match[1].match(/<loc>([\s\S]*?)<\/loc>/i)?.[1];
      const path = location ? canonicalPath(location) : null;
      if (!path) continue;
      entries.push({
        path,
        lastmod: match[1].match(/<lastmod>([\s\S]*?)<\/lastmod>/i)?.[1]?.slice(0, 10),
        changefreq: match[1].match(/<changefreq>([\s\S]*?)<\/changefreq>/i)?.[1] || "weekly",
        priority: match[1].match(/<priority>([\s\S]*?)<\/priority>/i)?.[1] || "0.6",
        images: [...match[1].matchAll(/<image:loc>([\s\S]*?)<\/image:loc>/gi)].map((image) => decodeXml(image[1].trim())),
      });
    }
  }
  return entries.filter((entry) =>
    !REBUILT_ROOTS.some((rootPath) => entry.path.startsWith(rootPath)) &&
    !isNonIndexableHelperSitemapPath(entry.path)
  );
}

async function rows(prismaClient, table, columns, requireSlug = true, extraWhere = "") {
  return prismaClient.$queryRawUnsafe(`SELECT ${columns.map((column) => `\`${column}\``).join(",")} FROM \`${table}\` WHERE \`is_active\` = 1${requireSlug ? " AND `slug` IS NOT NULL AND TRIM(`slug`) <> ''" : ""}${extraWhere}`);
}

function canonicalEntity(prefix, row, priority, imageFields = [], tabs = []) {
  const suffix = row.short_id ? `${row.slug}-${row.short_id}` : row.slug;
  const base = `${prefix}/${suffix}`;
  const common = { lastmod: dateOnly(row.updated_at), changefreq: "weekly" };
  const images = imageLocations(row, imageFields);
  return [
    { path: base, ...common, priority, images },
    ...tabs.map((tab) => ({ path: `${base}/${tab}`, ...common, priority: String(Math.max(0.1, Number(priority) - 0.12)) })),
  ];
}

function simpleEntities(prefix, sourceRows, priority, imageFields = []) {
  return sourceRows.map((row) => ({ path: `${prefix}/${row.slug}`, lastmod: dateOnly(row.updated_at), changefreq: "weekly", priority, images: imageLocations(row, imageFields) }));
}

function filteredPath(base, values) {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(values)) if (String(value || "").trim()) query.set(key, String(value).trim());
  return `${base}?${query}`;
}

function facetKey(value) {
  return String(value || "").toLowerCase().replace(/[^a-z0-9]+/g, "");
}

function exactFacetKey(value) {
  return String(value || "").trim().toLowerCase().replace(/[\s./_-]+/g, "");
}

function allowedFacetValues(value, allowed) {
  const canonical = new Map(allowed.map((item) => [exactFacetKey(item), item]));
  return [...new Set(facetValues(value).map((item) => canonical.get(exactFacetKey(item))).filter(Boolean))];
}

function feeBoundsInLakhs(value) {
  const text = String(value ?? "");
  const fallbackUnit = /crore|\bcr\b/i.test(text) ? "crore" : /lakh|lac/i.test(text) ? "lakh" : "";
  const amounts = [...text.matchAll(/(\d[\d,]*(?:\.\d+)?)\s*(crore|cr|lakh|lakhs|lac|lacs)?/gi)]
    .map((match) => {
      const amount = Number(match[1].replace(/,/g, ""));
      const unit = (match[2] || fallbackUnit).toLowerCase();
      if (!Number.isFinite(amount)) return Number.NaN;
      if (unit === "crore" || unit === "cr") return amount * 100;
      if (unit.startsWith("la")) return amount;
      return amount >= 1_000 ? amount / 100_000 : amount;
    })
    .filter(Number.isFinite);
  return amounts.length ? { min: Math.min(...amounts), max: Math.max(...amounts) } : null;
}

function matchingFeeRanges(value) {
  const bounds = feeBoundsInLakhs(value);
  if (!bounds) return [];
  return COLLEGE_FEE_RANGES.filter((range) => {
    if (range === "Less than 1 Lakh") return bounds.min < 1;
    if (range === "Above 25 Lakh") return bounds.max > 25;
    const [low, high] = range.match(/[0-9]+/g)?.map(Number) ?? [];
    return Number.isFinite(low) && Number.isFinite(high) && bounds.max >= low && bounds.min <= high;
  });
}

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function matchingNamedFacets(values, allowed) {
  const candidates = facetValues(values);
  return allowed.filter((value) => {
    const needle = facetKey(value);
    const tokens = String(value).toLowerCase().match(/[a-z0-9]+/g) || [];
    if (needle.length < 3 || tokens.length === 0) return false;
    const phrase = new RegExp(`(?:^|[^a-z0-9])${tokens.map(escapeRegex).join("[^a-z0-9]*")}(?:$|[^a-z0-9])`, "i");
    return candidates.some((candidate) => facetKey(candidate) === needle || phrase.test(String(candidate)));
  });
}

function filterEntries(colleges, courses, exams, courseFees) {
  const buckets = new Map();
  const add = (path, identity, updatedAt, priority = "0.58") => {
    if (!path || !identity) return;
    const bucket = buckets.get(path) || { identities: new Set(), lastmod: undefined, priority };
    bucket.identities.add(String(identity));
    const changed = dateOnly(updatedAt);
    if (changed && (!bucket.lastmod || changed > bucket.lastmod)) bucket.lastmod = changed;
    buckets.set(path, bucket);
  };
  const groupsByCollege = new Map();
  const groupsByCourse = new Map();
  const specializationsByCourse = new Map();
  for (const row of courseFees) {
    const group = allowedFacetValues(row.course_group, COURSE_GROUPS)[0] || "";
    const collegeSlug = String(row.college_slug || "").trim();
    const courseSlug = String(row.course_slug || "").trim();
    const specialization = String(row.specialization || "").trim();
    if (group && collegeSlug) {
      const groups = groupsByCollege.get(collegeSlug) || new Set();
      groups.add(group);
      groupsByCollege.set(collegeSlug, groups);
    }
    if (group && courseSlug) {
      const groups = groupsByCourse.get(courseSlug) || new Set();
      groups.add(group);
      groupsByCourse.set(courseSlug, groups);
    }
    if (specialization && courseSlug) {
      const specializations = specializationsByCourse.get(courseSlug) || new Set();
      specializations.add(specialization);
      specializationsByCourse.set(courseSlug, specializations);
    }
  }
  for (const row of colleges) {
    const state = String(row.state || "").trim();
    const city = String(row.city || "").trim();
    const stream = String(row.category || "").trim();
    const type = String(row.type || "").trim();
    const id = row.slug;
    if (state) add(filteredPath("/colleges", { state }), id, row.updated_at);
    if (city) add(filteredPath("/colleges", { ...(state ? { state } : {}), city }), id, row.updated_at);
    if (stream) add(filteredPath("/colleges", { stream }), id, row.updated_at);
    if (type) add(filteredPath("/colleges", { type }), id, row.updated_at);
    for (const approval of allowedFacetValues(row.approvals, COLLEGE_APPROVALS)) add(filteredPath("/colleges", { approval }), id, row.updated_at);
    const naac = allowedFacetValues(row.naac_grade, COLLEGE_NAAC_GRADES)[0] || "";
    if (naac) add(filteredPath("/colleges", { naac }), id, row.updated_at);
    for (const fee of matchingFeeRanges(row.fees)) add(filteredPath("/colleges", { fee }), id, row.updated_at);
    for (const exam of matchingNamedFacets([row.name, row.category, ...facetValues(row.tags)], COLLEGE_EXAMS)) add(filteredPath("/colleges", { exam }), id, row.updated_at);
    if (stream && state) add(filteredPath("/colleges", { stream, state }), id, row.updated_at, "0.62");
    if (stream && city) add(filteredPath("/colleges", { stream, ...(state ? { state } : {}), city }), id, row.updated_at, "0.64");
    if (type && state) add(filteredPath("/colleges", { type, state }), id, row.updated_at, "0.6");
    if (type && city) add(filteredPath("/colleges", { type, ...(state ? { state } : {}), city }), id, row.updated_at, "0.62");
    for (const group of groupsByCollege.get(row.slug) || []) {
      add(filteredPath("/colleges", { group }), id, row.updated_at, "0.6");
      if (state) add(filteredPath("/colleges", { group, state }), id, row.updated_at, "0.64");
      if (city) add(filteredPath("/colleges", { group, ...(state ? { state } : {}), city }), id, row.updated_at, "0.66");
      if (type && state) add(filteredPath("/colleges", { group, type, state }), id, row.updated_at, "0.63");
    }
  }
  for (const row of courses) {
    const stream = String(row.category || "").trim();
    const mode = String(row.mode || "").trim();
    const duration = String(row.duration || "").trim();
    if (stream) add(filteredPath("/courses", { stream }), row.slug, row.updated_at);
    if (mode) add(filteredPath("/courses", { mode }), row.slug, row.updated_at);
    if (duration) add(filteredPath("/courses", { duration }), row.slug, row.updated_at);
    if (stream && mode) add(filteredPath("/courses", { stream, mode }), row.slug, row.updated_at, "0.6");
    const groups = new Set([
      ...(groupsByCourse.get(row.slug) || []),
      ...(COURSE_GROUPS_BY_CATEGORY.get(stream) || []),
      ...matchingNamedFacets([row.name, row.full_name], COURSE_GROUPS),
    ]);
    for (const group of groups) {
      add(filteredPath("/courses", { group }), row.slug, row.updated_at, "0.6");
      if (mode) add(filteredPath("/courses", { group, mode }), row.slug, row.updated_at, "0.59");
    }
    const specializations = new Set([
      ...allowedFacetValues(row.specializations, COURSE_SPECIALIZATIONS),
      ...allowedFacetValues([...(specializationsByCourse.get(row.slug) || [])], COURSE_SPECIALIZATIONS),
    ]);
    for (const specialization of specializations) add(filteredPath("/courses", { specialization }), row.slug, row.updated_at);
  }
  for (const row of exams) {
    const stream = String(row.category || "").trim();
    const category = String(row.exam_type || "").trim();
    const level = String(row.level || "").trim();
    if (stream) add(filteredPath("/exams", { stream }), row.slug, row.updated_at);
    if (category) add(filteredPath("/exams", { category }), row.slug, row.updated_at);
    if (level) add(filteredPath("/exams", { level }), row.slug, row.updated_at);
    if (stream && level) add(filteredPath("/exams", { stream, level }), row.slug, row.updated_at, "0.6");
    if (category && stream) add(filteredPath("/exams", { category, stream }), row.slug, row.updated_at, "0.6");
    const groups = new Set([
      ...allowedFacetValues(row.categories, EXAM_GROUPS),
      ...(EXAM_GROUPS_BY_CATEGORY.get(stream) || []),
    ]);
    for (const group of groups) add(filteredPath("/exams", { group }), row.slug, row.updated_at, "0.59");
  }
  return [...buckets.entries()]
    .filter(([, bucket]) => bucket.identities.size >= MIN_FILTER_RESULTS)
    .map(([path, bucket]) => ({ path, lastmod: bucket.lastmod, changefreq: "weekly", priority: bucket.priority }))
    .sort((left, right) => left.path.localeCompare(right.path));
}

async function dynamicEntries(prismaClient, now = Date.now()) {
  const queryLoaders = [
    () => rows(prismaClient, "colleges", ["slug", "short_id", "updated_at", "name", "state", "city", "type", "category", "fees", "tags", "approvals", "naac_grade", "image", "logo", "carousel_images", "gallery_images"]),
    () => rows(prismaClient, "courses", ["slug", "short_id", "updated_at", "name", "full_name", "category", "mode", "duration", "specializations", "image"]),
    () => rows(prismaClient, "exams", ["slug", "short_id", "updated_at", "category", "exam_type", "level", "categories", "image", "logo", "sample_paper_url", "question_papers"]),
    () => rows(prismaClient, "articles", ["slug", "title", "language_code", "created_at", "updated_at", "tags", "featured_image", "content"], true, " AND LOWER(TRIM(`status`)) = 'published' AND `site_scope` = 'dekhocampus'"),
    () => rows(prismaClient, "career_profiles", ["slug", "updated_at", "image"]),
    () => rows(prismaClient, "scholarships", ["slug", "updated_at", "image"]),
    () => rows(prismaClient, "landing_pages", ["slug", "updated_at", "logo_url", "og_image"]),
    () => rows(prismaClient, "cat_universe_modules", ["slug", "updated_at"]),
    () => rows(prismaClient, "promoted_programs", ["slug", "updated_at", "image_url", "hero_image", "certificate_image", "degree_image", "institute_logo"]),
    () => rows(prismaClient, "jobs", ["slug", "updated_at", "company_logo"]),
    () => rows(prismaClient, "authors", ["slug", "updated_at", "photo"]),
    () => rows(prismaClient, "legal_pages", ["slug", "updated_at"]),
    () => rows(prismaClient, "study_subjects", ["id", "slug", "class_num", "board_slug", "description", "updated_at"]),
    () => rows(prismaClient, "college_programs", ["slug", "updated_at"]),
    () => rows(prismaClient, "college_universities", ["slug", "program_slug", "updated_at"]),
    () => rows(prismaClient, "college_subjects", ["id", "slug", "semester_num", "program_slug", "university_slug", "description", "updated_at"]),
    () => rows(prismaClient, "study_resources", ["subject_id", "title", "file_url", "description", "content_html"], false),
    () => rows(prismaClient, "college_resources", ["subject_id", "title", "file_url", "external_url", "description"], false),
    () => prismaClient.$queryRawUnsafe("SELECT `college_slug`,`course_slug`,`course_group`,`specialization` FROM `course_fees` WHERE (`course_group` IS NOT NULL AND TRIM(`course_group`) <> '') OR (`specialization` IS NOT NULL AND TRIM(`specialization`) <> '')"),
  ];
  const [colleges, courses, exams, articles, careers, scholarships, landing, catModules, programs, jobs, authors, legal, subjects, collegePrograms, universities, collegeSubjects, schoolResources, collegeResources, courseFees] = await boundedMap(
    queryLoaders,
    DB_QUERY_CONCURRENCY,
    (load) => load(),
  );
  const schoolSubjectsWithResources = new Set(schoolResources.filter((row) => actionableStudyResource(row, true)).map((row) => String(row.subject_id)));
  const collegeSubjectsWithResources = new Set(collegeResources.filter((row) => actionableStudyResource(row, false)).map((row) => String(row.subject_id)));
  const readySchoolSubjects = subjects.filter((row) => substantiveStudyDescription(row.description) || schoolSubjectsWithResources.has(String(row.id)));
  const readyCollegeSubjects = collegeSubjects.filter((row) => !generatedCollegeStudyPlaceholder(row) &&
    (substantiveStudyDescription(row.description) || collegeSubjectsWithResources.has(String(row.id))));
  const classBoards = new Map();
  for (const subject of subjects) classBoards.set(`${subject.class_num}/${subject.board_slug}`, { path: `/study-material/class-${subject.class_num}/${subject.board_slug}`, lastmod: dateOnly(subject.updated_at), changefreq: "weekly", priority: "0.62" });
  // A tag archive with only one English article repeats the article's answer.
  // Leave that live page intact, but submit only archives with at least two
  // distinct articles as independent discovery URLs.
  const tagArticles = new Map();
  for (const article of articles) {
    if (article.language_code && article.language_code !== "en") continue;
    const parsed = Array.isArray(article.tags) ? article.tags : (() => { try { return JSON.parse(article.tags || "[]"); } catch { return []; } })();
    const values = Array.isArray(parsed) ? parsed : [];
    for (const tag of values) {
      const slug = tagSlug(tag);
      if (!slug) continue;
      if (!tagArticles.has(slug)) tagArticles.set(slug, new Set());
      tagArticles.get(slug).add(article.slug);
    }
  }
  const entries = [
    ...colleges.flatMap((row) => canonicalEntity("/colleges", row, "0.88", ["image", "logo", "carousel_images", "gallery_images"])),
    ...courses.flatMap((row) => canonicalEntity("/courses", row, "0.85", ["image"])),
    ...exams.flatMap((row) => [
      ...canonicalEntity("/exams", row, "0.85", ["image", "logo"], EXAM_TABS),
      ...(hasExamPapers(row) ? [{
        path: `${canonicalEntity("/exams", row, "0.85")[0].path}/sample-paper`,
        lastmod: dateOnly(row.updated_at),
        changefreq: "weekly",
        priority: "0.64",
      }] : []),
    ]),
    ...simpleEntities("/news", articles, "0.7", ["featured_image", "content"]),
    ...[...tagArticles].filter(([, slugs]) => slugs.size >= 2).map(([tag]) => ({ path: `/news/tag/${encodeURIComponent(tag)}`, changefreq: "daily", priority: "0.62" })),
    ...simpleEntities("/careers", careers, "0.72", ["image"]),
    ...simpleEntities("/scholarships", scholarships, "0.72", ["image"]),
    ...simpleEntities("/landing", landing, "0.65", ["logo_url", "og_image"]),
    ...CAT_EXPERIENCE_ENTRIES,
    ...CURATED_DISCOVERY_ENTRIES,
    ...simpleEntities("/cat-universe", catModules, "0.75"),
    ...simpleEntities("/premium-programs", programs, "0.86", ["image_url", "hero_image", "certificate_image", "degree_image", "institute_logo"]),
    ...simpleEntities("/jobs", jobs, "0.75", ["company_logo"]),
    ...simpleEntities("/vacancies", jobs, "0.72", ["company_logo"]),
    ...simpleEntities("/author", authors, "0.58", ["photo"]),
    ...simpleEntities("/legal", legal, "0.45"),
    ...classBoards.values(),
    ...readySchoolSubjects.map((row) => ({ path: `/study-material/class-${row.class_num}/${row.board_slug}/${row.slug}`, lastmod: dateOnly(row.updated_at), changefreq: "weekly", priority: "0.58" })),
    ...simpleEntities("/college-study-material", collegePrograms.filter((row) => !generatedCollegeStudyPlaceholder(row)), "0.62"),
    ...universities.filter((row) => !generatedCollegeStudyPlaceholder(row)).map((row) => ({ path: `/college-study-material/${row.program_slug}/${row.slug}`, lastmod: dateOnly(row.updated_at), changefreq: "weekly", priority: "0.58" })),
    ...readyCollegeSubjects.map((row) => ({ path: `/college-study-material/${row.program_slug}/${row.university_slug}/semester-${row.semester_num}/${row.slug}`, lastmod: dateOnly(row.updated_at), changefreq: "weekly", priority: "0.52" })),
    ...filterEntries(colleges, courses, exams, courseFees),
  ];
  return {
    entries,
    newsEntries: newsSitemapEntries(articles, now),
    articles,
    sourceCounts: {
      colleges: colleges.length,
      courses: courses.length,
      exams: exams.length,
      articles: articles.length,
    },
  };
}

let publishing = false;
let refreshTimer;
let refreshStopped = false;

export function nextSitemapRefreshDelay(now = Date.now()) {
  // 21:00 UTC is 02:30 IST, when the full catalog scan is least disruptive.
  const next = new Date(now);
  next.setUTCHours(21, 0, 0, 0);
  if (next.getTime() <= now) next.setUTCDate(next.getUTCDate() + 1);
  return next.getTime() - now;
}

export function startSitemapRefreshWorker() {
  if (refreshTimer || refreshStopped) return;
  const run = async () => {
    refreshTimer = undefined;
    if (refreshStopped) return;
    try {
      const request = new Request("http://localhost/v1/functions/publish-sitemap", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ target: PUBLISH_TARGET }),
      });
      const result = await publishSitemap(request);
      console.info(`[sitemap] Daily refresh published ${result.url_count} canonical URLs`);
      if (!refreshStopped) refreshTimer = setTimeout(run, nextSitemapRefreshDelay()).unref();
    } catch (error) {
      console.error("[sitemap] Daily refresh failed; retrying in one hour", error);
      if (!refreshStopped) refreshTimer = setTimeout(run, 60 * 60 * 1000).unref();
    }
  };
  refreshTimer = setTimeout(run, nextSitemapRefreshDelay()).unref();
}

export function stopSitemapRefreshWorker() {
  refreshStopped = true;
  if (refreshTimer) clearTimeout(refreshTimer);
  refreshTimer = undefined;
}

export async function publishSitemap(request, options = {}) {
  if (request.method !== "POST") throw publishError(405, "METHOD_NOT_ALLOWED", "Sitemap publishing requires POST");
  if (publishing && !options.allowConcurrent) throw publishError(409, "SITEMAP_PUBLISH_IN_PROGRESS", "A sitemap generation is already running");
  const body = await request.json().catch(() => ({}));
  if (body.target && body.target !== PUBLISH_TARGET) throw publishError(400, "INVALID_SITEMAP_TARGET", `Sitemaps can only be published for ${PUBLISH_TARGET}`);
  const prismaClient = options.prismaClient || prisma;
  const repository = options.repository || objectRepository();
  publishing = true;
  try {
    const now = options.now || Date.now();
    const [seed, dynamicResult] = await Promise.all([currentSeedEntries(repository, body.build_seed_sha), dynamicEntries(prismaClient, now)]);
    const counts = dynamicResult.sourceCounts;
    if (Object.values(counts).some((count) => count === 0)) throw publishError(409, "SITEMAP_SOURCE_INCOMPLETE", "Publishing stopped because one or more core public catalogs are empty");
    const entries = mergeEntries(seed, dynamicResult.entries);
    const newsEntries = dynamicResult.newsEntries;
    const imageCount = entries.reduce((total, entry) => total + (entry.images?.length || 0), 0);
    const filterUrlCount = entries.filter((entry) => /^\/(colleges|courses|exams)\?/.test(entry.path)).length;
    const generation = randomUUID();
    const chunks = categoryChunks(entries);
    await boundedMap(chunks, OBJECT_IO_CONCURRENCY, (chunk) => repository.put(`${SITEMAP_PREFIX}/generations/${generation}/${chunk.name}.xml`, sitemapXml(chunk.entries)));
    await repository.put(`${SITEMAP_PREFIX}/public/news-sitemap.xml`, newsSitemapXml(newsEntries));
    await repository.put(`${SITEMAP_PREFIX}/public/sitemap-0.xml`, sitemapXml(recentArticleEntries(dynamicResult.articles || [])));
    await repository.put(`${SITEMAP_PREFIX}/public/news-feed.xml`, newsFeedXml(dynamicResult.articles || []), "application/rss+xml; charset=utf-8");
    const indexXml = sitemapIndex(generation, chunks.map((chunk) => chunk.name));
    const manifest = JSON.stringify({ generation, url_count: entries.length, news_url_count: newsEntries.length, image_count: imageCount, filter_url_count: filterUrlCount, chunk_count: chunks.length, source_counts: counts, generated_at: new Date().toISOString() });
    await repository.put(`${SITEMAP_PREFIX}/public/sitemap-index.xml`, indexXml);
    await repository.put(`${SITEMAP_PREFIX}/public/manifest.json`, manifest, "application/json; charset=utf-8");
    // The canonical root is the single-object publication pointer. Keep it
    // unchanged unless all immutable chunks and publication metadata exist.
    await repository.put(`${SITEMAP_PREFIX}/public/sitemap.xml`, indexXml);
    if (options.submitIndexNow !== false && !options.repository) {
      queueIndexNowUrls(newsEntries.map((entry) => `${PUBLISH_TARGET}${entry.path}`));
    }
    let removedObjects = 0;
    if (typeof repository.list === "function" && typeof repository.delete === "function") {
      const currentPrefix = `${SITEMAP_PREFIX}/generations/${generation}/`;
      const retentionCutoff = now - GENERATION_RETENTION_MS;
      const staleKeys = (await repository.list(`${SITEMAP_PREFIX}/generations/`))
        .map((item) => typeof item === "string" ? { key: item } : item)
        .filter((item) => !item.key.startsWith(currentPrefix) && item.lastModified && new Date(item.lastModified).getTime() < retentionCutoff)
        .map((item) => item.key);
      await repository.delete(staleKeys);
      removedObjects = staleKeys.length;
    }
    return { success: true, status: "published", target: PUBLISH_TARGET, generation, url_count: entries.length, news_url_count: newsEntries.length, image_count: imageCount, filter_url_count: filterUrlCount, chunk_count: chunks.length, removed_objects: removedObjects, source_counts: counts, sitemap_url: `${PUBLISH_TARGET}/sitemap.xml`, news_sitemap_url: `${PUBLISH_TARGET}/news-sitemap.xml`, news_feed_url: `${PUBLISH_TARGET}/news-feed.xml`, requested_at: new Date().toISOString() };
  } finally {
    publishing = false;
  }
}
