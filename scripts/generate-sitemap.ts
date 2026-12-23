/** Production sitemap generator: public routes, live records and crawl-safe filter landings. */
import { writeFileSync } from "fs";
import { resolve } from "path";
import { loadEnv } from "vite";
import { buildCollegeHref, buildCourseHref, buildExamHref } from "../src/lib/entityUrls";
import { eligibilityComboSlugs, predictorComboSlugs } from "../src/lib/seoSubSlugs";
import { LOCK_TARGET_TRENDING_SLUGS, TOOL_SLUGS } from "../src/lib/toolsRegistry";
import {
  COLLEGE_DETAIL_TABS,
  COURSE_DETAIL_TABS,
  EXAM_DETAIL_TABS,
  hasExamPapers,
  SITEMAP_CHUNK_SIZE,
  STATIC_SITEMAP_ROUTES,
  sitemapPriority,
  canonicalSitemapSectionPath,
} from "../src/lib/sitemapConfig";
import {
  citiesByState,
  collegeCourseGroups,
  collegeExams,
  collegeFeeRanges,
  collegeStreams,
  collegeTypes,
  courseCourseGroups,
  courseDurations,
  courseModes,
  courseSpecializations,
  courseStreams,
  examCategories,
  examCourseGroups,
  examLevels,
  examStreams,
  indianStates,
} from "../src/data/indianLocations";
import { collegeApprovals, collegeNaacGrades } from "../src/data/colleges";
import { SITE_URL } from "../src/lib/constant";
import { isGeneratedStudyPlaceholderSlug } from "../src/lib/studyMaterialVisibility";
import { createFailFastTaskLimiter, fetchJsonWithRetry, fetchTextWithRetry } from "./sitemap-fetch";

const fileEnv = loadEnv(process.env.NODE_ENV || "production", process.cwd(), "");
const env = { ...fileEnv, ...process.env };
const BASE_URL = (env.SITEMAP_BASE_URL || SITE_URL).replace(/\/+$/, "");
const IS_CLOUDFLARE_PAGES_BUILD = env.CF_PAGES === "1";
const API_URL = (env.SITEMAP_API_URL === "none" || (IS_CLOUDFLARE_PAGES_BUILD && !env.SITEMAP_API_URL)
  ? ""
  : env.SITEMAP_API_URL || env.VITE_API_URL || "").replace(/\/+$/, "");
const SITEMAP_SEED_URL = env.SITEMAP_SEED_URL === "none"
  ? ""
  : env.SITEMAP_SEED_URL || "https://dekhocampus.com/sitemap.xml";
// A build can read the canonical sitemap through a separate origin while
// keeping the published <loc> values on dekhocampus.com. Cloudflare Pages
// uses this to avoid recursively fetching its own not-yet-published sitemap.
const SITEMAP_SEED_FETCH_BASE_URL = env.SITEMAP_SEED_FETCH_BASE_URL
  ? String(env.SITEMAP_SEED_FETCH_BASE_URL).replace(/\/+$/, "")
  // The Pages build runs outside the production hostname. Fetch the
  // published seed through the AWS origin so Cloudflare does not answer the
  // build bot with a challenge page. This is also the origin used by the
  // Pages workflow's health check.
  : IS_CLOUDFLARE_PAGES_BUILD ? "https://aws-origin.dekhocampus.com" : "";
// Pages builds do not have the MySQL API rows available. Recovering the
// published seed would require walking every child XML file through the AWS
// origin, which can block a deployment for many minutes when one chunk is
// slow or unavailable. AWS publishes the complete sitemap separately, so a
// static Pages build should remain fast and generate its own safe route set.
const ALLOW_PAGES_SEED_RECOVERY = env.SITEMAP_ALLOW_SEED_RECOVERY === "1";
const SHOULD_FETCH_SEED = !IS_CLOUDFLARE_PAGES_BUILD || ALLOW_PAGES_SEED_RECOVERY;
const PAGE_SIZE = 1000;

function boundedInteger(value: unknown, fallback: number, minimum: number, maximum: number) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? Math.min(maximum, Math.max(minimum, Math.floor(parsed))) : fallback;
}

// The production API intentionally uses a small Prisma pool. Keep one slot free
// for health checks and visitors while the postbuild walks all sitemap tables.
const FETCH_CONCURRENCY = boundedInteger(env.SITEMAP_FETCH_CONCURRENCY, 2, 1, 2);
const FETCH_TIMEOUT_MS = boundedInteger(env.SITEMAP_FETCH_TIMEOUT_MS, 20_000, 2_000, 60_000);
const FETCH_ATTEMPTS = boundedInteger(env.SITEMAP_FETCH_ATTEMPTS, IS_CLOUDFLARE_PAGES_BUILD ? 2 : 4, 1, 5);
const FETCH_MAX_DELAY_MS = boundedInteger(env.SITEMAP_FETCH_MAX_DELAY_MS, IS_CLOUDFLARE_PAGES_BUILD ? 5_000 : 2_000, 0, 120_000);
const SEED_FILE_LIMIT = boundedInteger(env.SITEMAP_SEED_FILE_LIMIT, 500, 1, 1_000);
const NEWS_WINDOW_MS = 2 * 24 * 60 * 60 * 1000;
const NEWS_SITEMAP_LIMIT = 1_000;
const limitSitemapSource = createFailFastTaskLimiter(FETCH_CONCURRENCY);

const retryOptions = (label: string) => ({
  timeoutMs: FETCH_TIMEOUT_MS,
  maxAttempts: FETCH_ATTEMPTS,
  maxDelayMs: FETCH_MAX_DELAY_MS,
  onRetry: ({ attempt, delayMs, error }: { attempt: number; delayMs: number; error: Error }) => {
    console.warn(`[sitemap] ${label}: ${error.message}; retry ${attempt + 1}/${FETCH_ATTEMPTS} in ${delayMs} ms`);
  },
});

interface SitemapEntry {
  path: string;
  lastmod?: string;
  changefreq?: "always" | "hourly" | "daily" | "weekly" | "monthly" | "yearly" | "never";
  priority?: string;
  images?: string[];
}

const STATIC: SitemapEntry[] = STATIC_SITEMAP_ROUTES;

class SitemapQuery implements PromiseLike<{ data: any[] | null; error: Error | null }> {
  private filters: Array<[string, string]> = [];
  private from = 0;
  private to = PAGE_SIZE - 1;

  constructor(private table: string, private columns: string) {
    const selected = columns.split(",").map((column) => column.trim());
    if (!selected.includes("id")) this.columns = `id,${columns}`;
  }

  eq(column: string, value: unknown) {
    this.filters.push([column, `eq.${String(value)}`]);
    return this;
  }

  not(column: string, operator: string, value: unknown) {
    this.filters.push([column, `not.${operator}.${String(value)}`]);
    return this;
  }

  gt(column: string, value: unknown) {
    this.filters.push([column, `gt.${String(value)}`]);
    return this;
  }

  range(from: number, to: number) {
    this.from = from;
    this.to = to;
    return this;
  }

  private async execute() {
    try {
      const url = new URL(`/v1/rest/${encodeURIComponent(this.table)}`, API_URL);
      url.searchParams.set("select", this.columns);
      url.searchParams.set("offset", String(this.from));
      url.searchParams.set("limit", String(Math.max(0, this.to - this.from + 1)));
      url.searchParams.set("order", "id.asc");
      this.filters.forEach(([column, value]) => url.searchParams.append(column, value));
      const payload = await fetchJsonWithRetry<unknown>(url, { headers: { accept: "application/json" } }, retryOptions(`${this.table} page`));
      return { data: Array.isArray(payload) ? payload : [], error: null };
    } catch (cause) {
      return { data: null, error: cause instanceof Error ? cause : new Error(String(cause)) };
    }
  }

  then<TResult1 = { data: any[] | null; error: Error | null }, TResult2 = never>(
    onfulfilled?: ((value: { data: any[] | null; error: Error | null }) => TResult1 | PromiseLike<TResult1>) | null,
    onrejected?: ((reason: any) => TResult2 | PromiseLike<TResult2>) | null,
  ): PromiseLike<TResult1 | TResult2> {
    return this.execute().then(onfulfilled, onrejected);
  }
}

async function fetchRows(table: string, select: string, configure?: (query: any) => any): Promise<any[]> {
  if (!API_URL) return [];
  return limitSitemapSource(async () => {
    const rows: any[] = [];
    let afterId: string | undefined;
    for (;;) {
      let query = new SitemapQuery(table, select);
      if (configure) query = configure(query);
      if (afterId) query = query.gt("id", afterId);
      const { data, error } = await query.range(0, PAGE_SIZE - 1);
      if (error) throw new Error(`${table} sitemap source failed: ${error.message}`, { cause: error });
      const page = data || [];
      rows.push(...page);
      if (page.length < PAGE_SIZE) return rows;
      const nextId = String(page.at(-1)?.id || "");
      if (!nextId || nextId === afterId) throw new Error(`${table} sitemap pagination did not advance`);
      afterId = nextId;
    }
  });
}

function changed(value?: string) {
  return value ? new Date(value).toISOString().slice(0, 10) : undefined;
}

function tagSlug(value: unknown) {
  const tag = String(value || "").trim();
  if (!tag || tag.length > 80 || /(?:https?:\/\/|\/storage\/|@)/i.test(tag)) return null;
  const slug = tag.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  return slug && slug.length <= 80 ? slug : null;
}

function jsonValues(value: unknown): string[] {
  if (value == null || value === "") return [];
  if (Array.isArray(value)) return value.flatMap(jsonValues);
  if (typeof value === "object") {
    const record = value as Record<string, unknown>;
    const preferredKeys = ["url", "src", "image", "image_url", "imageUrl", "path", "publicUrl"];
    const preferred = preferredKeys.flatMap((key) => jsonValues(record[key]));
    return preferred.length ? preferred : Object.values(record).flatMap(jsonValues);
  }
  if (typeof value !== "string") return [];
  const trimmed = value.trim();
  if (!trimmed) return [];
  if (/^[\[{]/.test(trimmed)) {
    try { return jsonValues(JSON.parse(trimmed)); } catch { /* keep the raw URL */ }
  }
  return [trimmed];
}

function canonicalImageLocation(value: string) {
  try {
    const url = new URL(value, BASE_URL);
    if (!/^https?:$/.test(url.protocol) || !/\.(?:avif|gif|jpe?g|png|svg|webp)$/i.test(url.pathname)) return null;
    if (/^\/storage\/v1\/object\/public\//.test(url.pathname)) return `${BASE_URL}${url.pathname}${url.search}`;
    if (!value.includes("://") && !value.startsWith("/")) {
      return `${BASE_URL}/storage/v1/object/public/${url.pathname.replace(/^\/+/, "")}${url.search}`;
    }
    return url.href;
  } catch {
    return null;
  }
}

function imageLocations(row: any, fields: string[]) {
  const seen = new Set<string>();
  return fields.flatMap((field) => jsonValues(row?.[field])).flatMap((value) => {
    const location = canonicalImageLocation(value);
    if (!location || seen.has(location)) return [];
    seen.add(location);
    return [location];
  });
}

function detailEntries(prefix: string, rows: any[], priority = "0.7", imageFields: string[] = []): SitemapEntry[] {
  return rows.filter((row) => row.slug).map((row) => ({
    path: `${prefix}/${row.slug}`,
    lastmod: changed(row.updated_at),
    changefreq: "weekly",
    priority,
    images: imageLocations(row, imageFields),
  }));
}

function canonicalDetailEntries(rows: any[], buildHref: (row: any) => string, priority = "0.7", imageFields: string[] = []): SitemapEntry[] {
  return rows.filter((row) => row.slug).map((row) => ({
    path: buildHref(row),
    lastmod: changed(row.updated_at),
    changefreq: "weekly",
    priority,
    images: imageLocations(row, imageFields),
  }));
}

function nestedDetailEntries(rows: any[], buildHref: (row: any) => string, tabs: readonly string[], priority = "0.62"): SitemapEntry[] {
  return rows.flatMap((row) => {
    if (!row.slug) return [];
    const base = buildHref(row);
    return tabs.map((tab) => ({
      path: `${base}/${tab}`,
      lastmod: changed(row.updated_at),
      changefreq: "weekly" as const,
      priority,
    }));
  });
}

function filteredPath(base: string, values: Record<string, string>) {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(values)) if (value) query.set(key, value);
  return `${base}?${query.toString()}`;
}

function addSingles(out: SitemapEntry[], base: string, key: string, values: readonly string[]) {
  for (const value of values.filter((item) => item && item !== "All")) {
    out.push({ path: filteredPath(base, { [key]: value }), changefreq: "weekly", priority: "0.55" });
  }
}

/** Every frontend filter value plus high-intent two-facet landings, without crawl-trap permutations. */
function filterEntries(): SitemapEntry[] {
  const out: SitemapEntry[] = [];

  addSingles(out, "/colleges", "state", indianStates);
  addSingles(out, "/colleges", "stream", collegeStreams);
  addSingles(out, "/colleges", "group", collegeCourseGroups);
  addSingles(out, "/colleges", "type", collegeTypes);
  addSingles(out, "/colleges", "approval", collegeApprovals);
  addSingles(out, "/colleges", "naac", collegeNaacGrades);
  addSingles(out, "/colleges", "fee", collegeFeeRanges);
  addSingles(out, "/colleges", "exam", collegeExams);
  for (const state of indianStates) {
    for (const city of citiesByState[state] || []) {
      out.push({ path: filteredPath("/colleges", { state, city }), changefreq: "weekly", priority: "0.58" });
    }
    for (const stream of collegeStreams) {
      out.push({ path: filteredPath("/colleges", { stream, state }), changefreq: "weekly", priority: "0.6" });
    }
    for (const group of collegeCourseGroups) {
      out.push({ path: filteredPath("/colleges", { group, state }), changefreq: "weekly", priority: "0.6" });
    }
  }

  addSingles(out, "/courses", "stream", courseStreams);
  addSingles(out, "/courses", "group", courseCourseGroups);
  addSingles(out, "/courses", "specialization", courseSpecializations);
  addSingles(out, "/courses", "mode", courseModes);
  addSingles(out, "/courses", "duration", courseDurations);
  for (const stream of courseStreams) for (const mode of courseModes) {
    out.push({ path: filteredPath("/courses", { stream, mode }), changefreq: "weekly", priority: "0.57" });
  }
  for (const group of courseCourseGroups) for (const mode of courseModes) {
    out.push({ path: filteredPath("/courses", { group, mode }), changefreq: "weekly", priority: "0.57" });
  }

  addSingles(out, "/exams", "category", examCategories);
  addSingles(out, "/exams", "stream", examStreams);
  addSingles(out, "/exams", "group", examCourseGroups);
  addSingles(out, "/exams", "level", examLevels);
  for (const stream of examStreams) for (const level of examLevels) {
    out.push({ path: filteredPath("/exams", { stream, level }), changefreq: "weekly", priority: "0.57" });
  }
  for (const category of examCategories) for (const stream of examStreams) {
    out.push({ path: filteredPath("/exams", { category, stream }), changefreq: "weekly", priority: "0.57" });
  }

  return out;
}

function toolEntries(): SitemapEntry[] {
  return [
    ...TOOL_SLUGS.map((slug) => ({ path: `/tools/${slug}`, changefreq: "monthly" as const, priority: "0.55" })),
    ...eligibilityComboSlugs().map((slug) => ({ path: `/eligibility-checker/${slug}`, changefreq: "weekly" as const, priority: "0.55" })),
    ...predictorComboSlugs().map((slug) => ({ path: `/college-predictor/${slug}`, changefreq: "weekly" as const, priority: "0.55" })),
    ...LOCK_TARGET_TRENDING_SLUGS.flatMap((slug) => ["lock-target", "achieve-target", "roadmap", "dream-college-roadmap"].map((prefix) => ({
      path: `/${prefix}/${slug}`,
      changefreq: "weekly" as const,
      priority: "0.55",
    }))),
  ];
}

async function studyEntries(): Promise<SitemapEntry[]> {
  const [subjects, programs, universities, collegeSubjects, schoolResources, collegeResources] = await Promise.all([
    fetchRows("study_subjects", "id,slug,class_num,board_slug,description,updated_at", (q) => q.eq("is_active", true).not("slug", "is", null)),
    fetchRows("college_programs", "slug,updated_at", (q) => q.eq("is_active", true).not("slug", "is", null)),
    fetchRows("college_universities", "slug,program_slug,updated_at", (q) => q.eq("is_active", true).not("slug", "is", null)),
    fetchRows("college_subjects", "id,slug,semester_num,program_slug,university_slug,description,updated_at", (q) => q.eq("is_active", true).not("slug", "is", null)),
    fetchRows("study_resources", "subject_id,title,file_url,description,content_html", (q) => q.eq("is_active", true)),
    fetchRows("college_resources", "subject_id,title,file_url,external_url,description", (q) => q.eq("is_active", true)),
  ]);
  const substantiveDescription = (value: unknown) => String(value || "").replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim().length >= 160;
  const actionable = (row: any, allowText: boolean) => {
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
    return hasFile || (allowText && (substantiveDescription(row.description) || substantiveDescription(row.content_html)));
  };
  const schoolSubjectsWithResources = new Set(schoolResources.filter((row) => actionable(row, true)).map((row) => String(row.subject_id)));
  const collegeSubjectsWithResources = new Set(collegeResources.filter((row) => actionable(row, false)).map((row) => String(row.subject_id)));
  const readySchoolSubjects = subjects.filter((row) => substantiveDescription(row.description) || schoolSubjectsWithResources.has(String(row.id)));
  const readyCollegeSubjects = collegeSubjects.filter((row) =>
    ![row.program_slug, row.university_slug, row.slug].some(isGeneratedStudyPlaceholderSlug) &&
    (substantiveDescription(row.description) || collegeSubjectsWithResources.has(String(row.id))));
  const classBoards = new Map<string, SitemapEntry>();
  for (const subject of subjects) {
    classBoards.set(`${subject.class_num}/${subject.board_slug}`, {
      path: `/study-material/class-${subject.class_num}/${subject.board_slug}`,
      lastmod: changed(subject.updated_at), changefreq: "weekly", priority: "0.62",
    });
  }
  return [
    ...classBoards.values(),
    ...readySchoolSubjects.map((subject) => ({ path: `/study-material/class-${subject.class_num}/${subject.board_slug}/${subject.slug}`, lastmod: changed(subject.updated_at), changefreq: "weekly" as const, priority: "0.58" })),
    ...programs.filter((row) => !isGeneratedStudyPlaceholderSlug(row.slug)).map((row) => ({ path: `/college-study-material/${row.slug}`, lastmod: changed(row.updated_at), changefreq: "weekly" as const, priority: "0.62" })),
    ...universities.filter((row) => ![row.program_slug, row.slug].some(isGeneratedStudyPlaceholderSlug)).map((row) => ({ path: `/college-study-material/${row.program_slug}/${row.slug}`, lastmod: changed(row.updated_at), changefreq: "weekly" as const, priority: "0.58" })),
    ...readyCollegeSubjects.map((row) => ({ path: `/college-study-material/${row.program_slug}/${row.university_slug}/semester-${row.semester_num}/${row.slug}`, lastmod: changed(row.updated_at), changefreq: "weekly" as const, priority: "0.52" })),
  ];
}

function escapeXml(value: string) {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&apos;");
}

function decodeXml(value: string) {
  return value.replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'");
}

const PUBLIC_ROUTE_ROOTS = [
  "/apply",
  "/colleges", "/courses", "/exams", "/premium-programs", "/news", "/careers", "/jobs", "/vacancies",
  "/scholarships", "/study-material", "/college-study-material", "/resources", "/tools", "/cat-universe",
  "/compare", "/eligibility-checker", "/college-predictor", "/exam-calendar", "/exam-calendar-2026",
  "/lock-target", "/achieve-target", "/roadmap", "/dream-college-roadmap", "/about-us", "/about", "/landing",
  "/author", "/legal",
];

function canonicalSeedPath(rawLocation: string) {
  try {
    const url = new URL(decodeXml(rawLocation));
    if (!/(^|\.)dekhocampus\.(com|in)$/i.test(url.hostname)) return null;
    let pathname = url.pathname.replace(/\/+$/, "") || "/";
    if (pathname === "/articles") pathname = "/news";
    else if (pathname.startsWith("/articles/")) pathname = pathname.replace(/^\/articles\//, "/news/");
    if (pathname.startsWith("/college/")) pathname = pathname.replace(/^\/college\//, "/colleges/");
    pathname = canonicalSitemapSectionPath(pathname);
    const allowed = pathname === "/" || PUBLIC_ROUTE_ROOTS.some((root) => pathname === root || pathname.startsWith(`${root}/`));
    return allowed ? `${pathname}${url.search}` : null;
  } catch {
    return null;
  }
}

async function fetchSeedEntries(): Promise<SitemapEntry[]> {
  if (!SITEMAP_SEED_URL) return [];
  const pending = [SITEMAP_SEED_URL];
  const visited = new Set<string>();
  const entries: SitemapEntry[] = [];
  while (pending.length && visited.size < SEED_FILE_LIMIT) {
    const source = pending.shift()!;
    if (visited.has(source)) continue;
    visited.add(source);
    try {
      const fetchSource = SITEMAP_SEED_FETCH_BASE_URL
        ? new URL(source).toString().replace(/^https?:\/\/[^/]+/i, SITEMAP_SEED_FETCH_BASE_URL)
        : source;
      const xml = await fetchTextWithRetry(fetchSource, { headers: { "User-Agent": "DekhoCampus sitemap migration/1.0" } }, retryOptions(`seed ${source}`));
      if (/<sitemapindex\b/i.test(xml)) {
        for (const match of xml.matchAll(/<loc>([\s\S]*?)<\/loc>/gi)) {
          const child = decodeXml(match[1].trim());
          try {
            const childUrl = new URL(child);
            if (/(^|\.)dekhocampus\.(com|in)$/i.test(childUrl.hostname)) pending.push(childUrl.href);
          } catch { /* skip malformed child sitemap URL */ }
        }
        continue;
      }
      for (const match of xml.matchAll(/<url>([\s\S]*?)<\/url>/gi)) {
        const block = match[1];
        const location = block.match(/<loc>([\s\S]*?)<\/loc>/i)?.[1]?.trim();
        const path = location ? canonicalSeedPath(location) : null;
        if (!path) continue;
        const lastmod = block.match(/<lastmod>([\s\S]*?)<\/lastmod>/i)?.[1]?.trim();
        const images = [...block.matchAll(/<image:loc>([\s\S]*?)<\/image:loc>/gi)].map((image) => decodeXml(image[1].trim()));
        entries.push({ path, lastmod: lastmod && /^\d{4}-\d{2}-\d{2}/.test(lastmod) ? lastmod.slice(0, 10) : undefined, changefreq: "weekly", priority: "0.6", images });
      }
    } catch (error) {
      console.warn(`[sitemap] seed ${source}: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
  if (pending.length) {
    throw new Error(`published sitemap exceeds the ${SEED_FILE_LIMIT}-file safety limit`);
  }
  console.log(`[sitemap] recovered ${entries.length} canonical URL(s) from the published migration seed`);
  return entries;
}

function xmlFor(entries: SitemapEntry[]) {
  const hasImages = entries.some((entry) => entry.images?.length);
  const urls = entries.map((entry) => [
    "  <url>",
    `    <loc>${escapeXml(`${BASE_URL}${entry.path}`)}</loc>`,
    entry.lastmod ? `    <lastmod>${entry.lastmod}</lastmod>` : null,
    ...(entry.images || []).map((location) => `    <image:image><image:loc>${escapeXml(location)}</image:loc></image:image>`),
    "  </url>",
  ].filter(Boolean).join("\n"));
  return [`<?xml version="1.0" encoding="UTF-8"?>`, `<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"${hasImages ? ' xmlns:image="http://www.google.com/schemas/sitemap-image/1.1"' : ""}>`, ...urls, `</urlset>`].join("\n");
}

function sitemapIndex(files: string[]) {
  return [
    `<?xml version="1.0" encoding="UTF-8"?>`,
    `<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">`,
    `  <sitemap><loc>${escapeXml(`${BASE_URL}/news-sitemap.xml`)}</loc></sitemap>`,
    `  <sitemap><loc>${escapeXml(`${BASE_URL}/sitemap-0.xml`)}</loc></sitemap>`,
    ...files.map((file) => `  <sitemap><loc>${escapeXml(`${BASE_URL}/${file}`)}</loc></sitemap>`),
    `</sitemapindex>`,
  ].join("\n");
}

function newsSitemapXml(articles: any[]) {
  const cutoff = Date.now() - NEWS_WINDOW_MS;
  const entries = articles.flatMap((article) => {
    const publishedAt = new Date(article.created_at || article.updated_at || 0);
    const title = String(article.title || "").trim();
    if (!article.slug || !title || Number.isNaN(publishedAt.getTime()) || publishedAt.getTime() < cutoff) return [];
    return [{ slug: article.slug, title, language: article.language_code || "en", publicationDate: publishedAt.toISOString() }];
  }).sort((left, right) => right.publicationDate.localeCompare(left.publicationDate)).slice(0, NEWS_SITEMAP_LIMIT);
  const xml = [
    `<?xml version="1.0" encoding="UTF-8"?>`,
    `<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:news="http://www.google.com/schemas/sitemap-news/0.9">`,
    ...entries.map((entry) => [
      "  <url>",
      `    <loc>${escapeXml(`${BASE_URL}/news/${entry.slug}`)}</loc>`,
      "    <news:news>",
      "      <news:publication>",
      "        <news:name>DekhoCampus</news:name>",
      `        <news:language>${escapeXml(entry.language)}</news:language>`,
      "      </news:publication>",
      `      <news:publication_date>${escapeXml(entry.publicationDate)}</news:publication_date>`,
      `      <news:title>${escapeXml(entry.title)}</news:title>`,
      "    </news:news>",
      "  </url>",
    ].join("\n")),
    `</urlset>`,
  ].join("\n");
  return { xml, count: entries.length };
}

function newsFeedXml(articles: any[]) {
  const items = articles
    .filter((article) => article.slug && String(article.title || "").trim())
    .sort((left, right) => new Date(right.created_at || right.updated_at || 0).getTime() - new Date(left.created_at || left.updated_at || 0).getTime())
    .slice(0, 100);
  const lastBuildDate = items[0]?.updated_at || items[0]?.created_at || new Date().toISOString();
  const plainText = (value: unknown) => String(value || "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
  return [
    `<?xml version="1.0" encoding="UTF-8"?>`,
    `<rss version="2.0" xmlns:media="http://search.yahoo.com/mrss/">`,
    `  <channel>`,
    `    <title>DekhoCampus Education News</title>`,
    `    <link>${BASE_URL}/news</link>`,
    `    <description>Latest Indian education, admission, counselling, exam and career updates from DekhoCampus.</description>`,
    `    <language>en-IN</language>`,
    `    <lastBuildDate>${escapeXml(new Date(lastBuildDate).toUTCString())}</lastBuildDate>`,
    ...items.map((article) => {
      const url = `${BASE_URL}/news/${article.slug}`;
      const date = new Date(article.created_at || article.updated_at || 0);
      const summary = plainText(article.content).slice(0, 320);
      const image = imageLocations(article, ["featured_image"])[0];
      return [
        `    <item>`,
        `      <title>${escapeXml(article.title)}</title>`,
        `      <link>${escapeXml(url)}</link>`,
        `      <guid isPermaLink="true">${escapeXml(url)}</guid>`,
        !Number.isNaN(date.getTime()) ? `      <pubDate>${escapeXml(date.toUTCString())}</pubDate>` : null,
        summary ? `      <description>${escapeXml(summary)}</description>` : null,
        image ? `      <media:content url="${escapeXml(image)}" medium="image" />` : null,
        `    </item>`,
      ].filter(Boolean).join("\n");
    }),
    `  </channel>`,
    `</rss>`,
  ].join("\n");
}

function writeSitemaps(entries: SitemapEntry[], articles: any[]) {
  const files: string[] = [];
  for (let index = 0; index < entries.length; index += SITEMAP_CHUNK_SIZE) {
    const file = `sitemap-${files.length + 1}.xml`;
    writeFileSync(resolve("dist", file), xmlFor(entries.slice(index, index + SITEMAP_CHUNK_SIZE)));
    files.push(file);
  }
  const index = sitemapIndex(files);
  const news = newsSitemapXml(articles);
  writeFileSync(resolve("dist/sitemap.xml"), index);
  writeFileSync(resolve("dist/sitemap-index.xml"), index);
  writeFileSync(resolve("dist/news-sitemap.xml"), news.xml);
  writeFileSync(resolve("dist/sitemap-0.xml"), xmlFor(articles
    .filter((article) => String(article.slug || "").trim())
    .sort((left, right) => new Date(right.updated_at || right.created_at || 0).getTime() - new Date(left.updated_at || left.created_at || 0).getTime())
    .slice(0, 1_000)
    .map((article) => ({ path: `/news/${article.slug}`, lastmod: changed(article.updated_at || article.created_at) }))));
  writeFileSync(resolve("dist/news-feed.xml"), newsFeedXml(articles));
  return { files, newsCount: news.count };
}

(async () => {
  const [colleges, courses, exams, careers, scholarships, articles, landing, catModules, premiumPrograms, jobs, authors, legalPages, study] = await Promise.all([
    fetchRows("colleges", "slug,short_id,updated_at,image,logo,carousel_images,gallery_images", (q) => q.eq("is_active", true).not("slug", "is", null)),
    fetchRows("courses", "slug,short_id,updated_at,image", (q) => q.eq("is_active", true).not("slug", "is", null)),
    fetchRows("exams", "slug,short_id,updated_at,image,logo,sample_paper_url,question_papers", (q) => q.eq("is_active", true).not("slug", "is", null)),
    fetchRows("career_profiles", "slug,updated_at,image", (q) => q.eq("is_active", true).not("slug", "is", null)),
    fetchRows("scholarships", "slug,updated_at,image", (q) => q.eq("is_active", true).not("slug", "is", null)),
    fetchRows("articles", "slug,title,language_code,created_at,updated_at,tags,featured_image", (q) => q.eq("site_scope", "dekhocampus").eq("is_active", true).eq("status", "Published").not("slug", "is", null)),
    fetchRows("landing_pages", "slug,updated_at,logo_url,og_image", (q) => q.eq("is_active", true).not("slug", "is", null)),
    fetchRows("cat_universe_modules", "slug,updated_at", (q) => q.eq("is_active", true).not("slug", "is", null)),
    fetchRows("promoted_programs", "slug,updated_at,image_url,hero_image,certificate_image,degree_image,institute_logo", (q) => q.eq("is_active", true).not("slug", "is", null)),
    fetchRows("jobs", "slug,updated_at,company_logo", (q) => q.eq("is_active", true).not("slug", "is", null)),
    fetchRows("authors", "slug,updated_at,photo", (q) => q.eq("is_active", true).not("slug", "is", null)),
    fetchRows("legal_pages", "slug,updated_at", (q) => q.eq("is_active", true).not("slug", "is", null)),
    studyEntries(),
  ]);

  const tagArticles = new Map<string, Set<string>>();
  for (const article of articles) {
    if (article.language_code && article.language_code !== "en") continue;
    const parsed = Array.isArray(article.tags) ? article.tags : (() => {
      try { return JSON.parse(article.tags || "[]"); } catch { return []; }
    })();
    if (!Array.isArray(parsed)) continue;
    for (const tag of parsed) {
      const slug = tagSlug(tag);
      if (!slug) continue;
      if (!tagArticles.has(slug)) tagArticles.set(slug, new Set());
      tagArticles.get(slug)!.add(article.slug);
    }
  }
  const tags = [...tagArticles].filter(([, slugs]) => slugs.size >= 2).map(([slug]) => slug);
  const eligibleTagPaths = new Set(tags.map((tag) => `/news/tag/${encodeURIComponent(tag)}`));
  const liveEntityRowsVisible = Boolean(colleges.length || courses.length || exams.length || articles.length || premiumPrograms.length);
  const seedEntries = liveEntityRowsVisible || !SHOULD_FETCH_SEED ? [] : await fetchSeedEntries();
  if (!liveEntityRowsVisible && IS_CLOUDFLARE_PAGES_BUILD && !ALLOW_PAGES_SEED_RECOVERY) {
    console.warn("[sitemap] no live API rows during Cloudflare Pages build; skipping remote seed recovery to avoid a deployment timeout");
  }
  if (!liveEntityRowsVisible) {
    console.warn("[sitemap] no live entity rows are visible. Configure SITEMAP_API_URL for the deployed Node/MySQL API so detail URLs can be generated.");
  }
  const all: SitemapEntry[] = [
    ...STATIC,
    ...canonicalDetailEntries(colleges, buildCollegeHref, "0.88", ["image", "logo", "carousel_images", "gallery_images"]),
    ...nestedDetailEntries(colleges, buildCollegeHref, COLLEGE_DETAIL_TABS, sitemapPriority("0.88", -0.12)),
    ...canonicalDetailEntries(courses, buildCourseHref, "0.85", ["image"]),
    ...nestedDetailEntries(courses, buildCourseHref, COURSE_DETAIL_TABS, sitemapPriority("0.85", -0.12)),
    ...canonicalDetailEntries(exams, buildExamHref, "0.85", ["image", "logo"]),
    ...nestedDetailEntries(exams, buildExamHref, EXAM_DETAIL_TABS, sitemapPriority("0.85", -0.12)),
    ...nestedDetailEntries(exams.filter(hasExamPapers), buildExamHref, ["sample-paper"], sitemapPriority("0.85", -0.21)),
    ...detailEntries("/careers", careers, "0.72", ["image"]),
    ...detailEntries("/scholarships", scholarships, "0.72", ["image"]),
    ...detailEntries("/news", articles, "0.7", ["featured_image"]),
    ...tags.map((tag) => ({ path: `/news/tag/${encodeURIComponent(tag)}`, changefreq: "daily" as const, priority: "0.62" })),
    ...detailEntries("/landing", landing, "0.65", ["logo_url", "og_image"]),
    ...detailEntries("/cat-universe", catModules, "0.75"),
    ...detailEntries("/premium-programs", premiumPrograms, "0.86", ["image_url", "hero_image", "certificate_image", "degree_image", "institute_logo"]),
    ...detailEntries("/jobs", jobs, "0.75", ["company_logo"]),
    ...detailEntries("/vacancies", jobs, "0.72", ["company_logo"]),
    ...detailEntries("/author", authors, "0.58", ["photo"]),
    ...detailEntries("/legal", legalPages, "0.45"),
    ...study,
    ...toolEntries(),
    ...filterEntries(),
    ...seedEntries,
  ];

  const seen = new Set<string>();
  const unique = all.filter((entry) => {
    if (!entry.path || seen.has(entry.path)) return false;
    const path = entry.path.split("?")[0];
    if (/^\/study-material\/class-\d+\/[^/]+\/[^/]+\/[^/]+$/.test(path)) return false;
    if (/^\/college-study-material\/[^/]+\/[^/]+\/semester-\d+$/.test(path)) return false;
    if (path.startsWith("/college-study-material/") && path.split("/").some(isGeneratedStudyPlaceholderSlug)) return false;
    if (path.startsWith("/news/tag/") && !eligibleTagPaths.has(path)) return false;
    seen.add(entry.path);
    return true;
  });
  const written = writeSitemaps(unique, articles);
  console.log(`sitemap written - ${unique.length} URLs across ${written.files.length} file(s); ${written.newsCount} recent news URL(s)`);
})().catch((error) => {
  // Never publish a partially fetched production catalog. A non-zero postbuild
  // keeps the previously published S3 generation live and makes CI retryable.
  console.error("[sitemap] fatal:", error?.message || error);
  process.exitCode = 1;
});
