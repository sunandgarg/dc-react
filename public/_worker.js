import { articleNewsLanguage } from "./article-languages.js";
import { applyEdgeSeo, applyHomeCriticalCssDelivery, articleEdgeSeo, edgeSeoFor, entityEdgeSeo, newsListingEdgeSeo, studyRouteFor } from "./edge-seo.js";
import { isKnownEntityTab } from "./entity-tabs.js";
import { newsTagFilter, newsTagLabel, newsTagSlug } from "./news-tag-slugs.js";
import { admissionsCampaignsPaused, admissionsPausedResponse, isAdmissionsCampaignPath } from "./lp-availability.js";

const API_ORIGIN = "https://aws-origin.dekhocampus.com";
const PUBLIC_LOOKUP_TIMEOUT_MS = 8_000;
const CUCET_PROGRAM_METHODS = new Set(["DisplayStreams", "DisplayPrograms", "GetProgramDetails"]);

// These are the implemented components in ToolPage's toolRegistry. Keep the
// allowlist and the parity test together when that registry changes.
const TOOL_PAGE_CONTENT = {
  "compare-colleges": ["Compare Colleges", "Compare college fees, placements and rankings side by side."],
  "psychometric-test": ["Psychometric Career Test", "Explore career interests and possible study streams with a short questionnaire."],
  "cgpa-converter": ["CGPA to Percentage Converter", "Convert a CGPA or SGPA score to a percentage using the tool's formula."],
  "emi-calculator": ["Education Loan EMI Calculator", "Estimate monthly payments for an education loan."],
  "rank-predictor": ["Exam Rank Predictor", "Estimate a rank from your expected exam score."],
  "eligibility-checker": ["College Eligibility Checker", "Explore colleges that may match your academic details."],
  "bmi-calculator": ["BMI Calculator", "Calculate body mass index from your height and weight."],
  "percentage-calculator": ["Percentage Calculator", "Calculate percentages and changes between two values."],
  "age-calculator": ["Age Calculator", "Calculate age from a date of birth."],
  "sip-calculator": ["SIP Calculator", "Estimate the value of regular investments over time."],
  "word-counter": ["Word Counter", "Count words, characters and estimated reading time."],
};
const TOOL_PAGE_SLUGS = new Set(Object.keys(TOOL_PAGE_CONTENT));
const CAT_STATIC_DETAIL_SLUGS = new Set([
  "cat-2026-preparation-kit", "ai-interview-practice", "ai-coach",
]);
const HELPER_DETAIL_ROOTS = new Set([
  "tools", "resources", "cat-universe", "eligibility-checker", "college-predictor",
  "lock-target", "achieve-target", "roadmap", "dream-college-roadmap",
]);
const ELIGIBILITY_SUBJECTS = new Set([
  "engineering", "medical", "management", "arts", "commerce", "law", "design",
  "jee-advanced", "jee-main", "jee", "neet", "cat", "cuet", "clat",
  "ailet", "bitsat", "viteee", "ipmat", "nift", "nid",
]);
const ELIGIBILITY_PERCENT_BUCKETS = ["above-90", "80-90", "70-80", "60-70", "below-60"];
const PREDICTOR_RANK_BUCKETS = [
  "under-100000", "above-100000", "under-50000", "under-25000", "under-10000",
  "under-5000", "under-1000", "under-100",
];
const PREDICTOR_BRANCHES = [
  "data-science", "ai-ml", "civil", "mech", "chem", "aero", "cse", "ece", "bio", "it", "ee",
];
const TOOL_CATEGORIES = ["obc-ncl", "general", "obc", "sc", "st", "ews", "pwd"];
const RESOURCE_PARTS = [
  ["board", ["state-board", "cambridge", "cbse", "icse", "isc", "ib"]],
  ["class", ["class-12", "class-11", "class-10", "class-9", "class-8"]],
  ["subject", ["political-science", "business-studies", "computer-science", "mathematics", "accountancy", "chemistry", "geography", "economics", "sanskrit", "physics", "biology", "english", "history", "maths", "hindi"]],
  ["type", ["question-papers", "question-paper", "ncert-solutions", "revision-notes", "sample-papers", "ncert", "sample", "notes", "pyq"]],
];

const HELPER_ROOT_CONTENT = {
  "/tools": ["Helpful Tools for Students | DekhoCampus", "Choose a calculator or planning tool for study, college and career decisions.", "Helpful tools for students"],
  "/resources": ["Study Resources and Question Papers | DekhoCampus", "Filter available study resources by board, class, subject and resource type.", "Study resources"],
  "/cat-universe": ["CAT Universe | DekhoCampus", "Explore CAT preparation, practice and MBA admission planning tools.", "CAT Universe"],
  "/eligibility-checker": ["Free College Eligibility Checker | DekhoCampus", "Enter your stream, marks and location to explore colleges that may match your profile. Confirm admission rules with each institution.", "Check college eligibility"],
  "/college-predictor": ["College Predictor by Entrance Exam Rank | DekhoCampus", "Enter an exam rank and preferences to explore possible colleges. Predictions are estimates, not admission offers.", "Explore colleges by exam rank"],
  "/lock-target": ["Plan Your Dream College Roadmap | DekhoCampus", "Choose a target college and course, then build a personal preparation roadmap around your study details.", "Plan a route to your target college"],
};

function escapeInlineHtml(value) {
  return String(value || "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

function helperPrerender(heading, description, links = []) {
  return `<main data-dc-edge-prerender style="max-width:860px;margin:32px auto;padding:0 20px;font-family:var(--font-site,sans-serif);line-height:1.65;color:#111827"><h1>${escapeInlineHtml(heading)}</h1><p>${escapeInlineHtml(description)}</p>${links.length ? `<nav aria-label="Related pages">${links.map(([label, href]) => `<a href="${escapeInlineHtml(href)}">${escapeInlineHtml(label)}</a>`).join(" · ")}</nav>` : ""}</main>`;
}

function helperRootMetadata(metadata, pathname, forceNoindex = false) {
  const root = ["/achieve-target", "/roadmap", "/dream-college-roadmap"].includes(pathname) ? "/lock-target" : pathname;
  const content = HELPER_ROOT_CONTENT[root];
  if (!content) return metadata;
  const links = root === "/tools"
    ? [...Object.entries(TOOL_PAGE_CONTENT).map(([slug, [title]]) => [title, `/tools/${slug}`]), ["Target college roadmap", "/lock-target"]]
    : root === "/resources" ? [["Study material", "/study-material"]]
      : root === "/cat-universe" ? [["CAT preparation kit", "/cat-universe/cat-2026-preparation-kit"]]
        : [["All student tools", "/tools"]];
  return {
    ...metadata,
    title: content[0], description: content[1],
    canonical: `https://dekhocampus.com${root}`,
    indexable: forceNoindex ? false : metadata.indexable,
    notFound: false,
    prerenderHtml: helperPrerender(content[2], content[1], links),
  };
}

function isSimpleSlug(slug, maxLength = 80) {
  return slug.length > 0 && slug.length <= maxLength && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug);
}

function splitLocationSuffix(slug) {
  const index = slug.lastIndexOf("-in-");
  if (index < 0) return slug;
  const location = slug.slice(index + 4);
  return isSimpleSlug(location, 60) ? slug.slice(0, index) : "";
}

function isResourceFilterSlug(slug) {
  if (!isSimpleSlug(slug)) return false;
  const seen = new Set();
  let rest = slug;
  while (rest) {
    let match;
    for (const [group, values] of RESOURCE_PARTS) {
      if (seen.has(group)) continue;
      const value = values.find((item) => rest === item || rest.startsWith(`${item}-`));
      if (value) { match = { group, value }; break; }
    }
    if (!match) return false;
    seen.add(match.group);
    rest = rest === match.value ? "" : rest.slice(match.value.length + 1);
  }
  return seen.size > 0;
}

function isEligibilityShareSlug(slug) {
  if (!isSimpleSlug(slug)) return false;
  let rest = splitLocationSuffix(slug);
  if (!rest) return false;
  for (const bucket of ELIGIBILITY_PERCENT_BUCKETS) {
    if (rest.endsWith(`-${bucket}`)) { rest = rest.slice(0, -bucket.length - 1); break; }
  }
  for (const category of TOOL_CATEGORIES) {
    if (rest.startsWith(`${category}-`)) { rest = rest.slice(category.length + 1); break; }
  }
  return ELIGIBILITY_SUBJECTS.has(rest);
}

function isPredictorShareSlug(slug) {
  if (!isSimpleSlug(slug)) return false;
  const withoutLocation = splitLocationSuffix(slug);
  if (!withoutLocation) return false;
  const rankAt = withoutLocation.indexOf("-rank-");
  if (rankAt <= 0) return false;
  const exam = withoutLocation.slice(0, rankAt);
  if (!isSimpleSlug(exam, 50)) return false;
  let rest = withoutLocation.slice(rankAt + 6);
  const bucket = PREDICTOR_RANK_BUCKETS.find((item) => rest === item || rest.startsWith(`${item}-`));
  if (!bucket) return false;
  rest = rest === bucket ? "" : rest.slice(bucket.length + 1);
  for (const branch of PREDICTOR_BRANCHES) {
    if (rest === branch || rest.startsWith(`${branch}-`)) {
      rest = rest === branch ? "" : rest.slice(branch.length + 1);
      break;
    }
  }
  return !rest || TOOL_CATEGORIES.includes(rest);
}

async function validateHelperDetail(url, metadata) {
  const parts = url.pathname.split("/").filter(Boolean);
  if (parts.length !== 2 || !HELPER_DETAIL_ROOTS.has(parts[0])) return metadata;
  const [root, slug] = parts;
  const missing = () => ({ ...metadata, indexable: false, notFound: true });
  const parent = root === "achieve-target" || root === "roadmap" || root === "dream-college-roadmap"
    ? "/lock-target" : `/${root}`;
  const noindex = () => helperRootMetadata(metadata, parent, true);
  if (!isSimpleSlug(slug)) return missing();
  if (root === "tools") {
    if (!TOOL_PAGE_SLUGS.has(slug)) return missing();
    const [title, description] = TOOL_PAGE_CONTENT[slug];
    return { ...metadata, title: `${title} | DekhoCampus`, description,
      prerenderHtml: helperPrerender(title, description, [["All student tools", "/tools"]]) };
  }
  if (root === "resources") return isResourceFilterSlug(slug) ? noindex() : missing();
  if (root === "eligibility-checker") return isEligibilityShareSlug(slug) ? noindex() : missing();
  if (root === "college-predictor") return isPredictorShareSlug(slug) ? noindex() : missing();
  if (["lock-target", "achieve-target", "roadmap", "dream-college-roadmap"].includes(root)) return noindex();
  if (CAT_STATIC_DETAIL_SLUGS.has(slug)) return {
    ...metadata,
    prerenderHtml: helperPrerender(metadata.title.replace(/ \| DekhoCampus$/, ""), metadata.description, [["CAT Universe", "/cat-universe"]]),
  };
  const query = new URLSearchParams({
    select: "slug,section_slug,is_active,title,description",
    slug: `eq.${slug}`,
    is_active: "eq.true",
    limit: "1",
  });
  const rows = await fetchPublicRows("cat_universe_modules", query, 30, ["slug", "section_slug", "title", "description"]);
  const module = rows.find((row) => row.slug === slug && row.is_active === true);
  return module ? {
    ...metadata,
    title: `${module.title} | DekhoCampus`, description: module.description,
    prerenderHtml: helperPrerender(module.title, module.description, [["CAT Universe", "/cat-universe"]]),
  } : missing();
}

async function proxyCucetProgramFinder(request, pathname) {
  const method = pathname.slice("/cucet-data/".length);
  if (!CUCET_PROGRAM_METHODS.has(method)) return new Response("Not found", { status: 404 });
  if (request.method !== "POST") return new Response("Method not allowed", { status: 405, headers: { Allow: "POST" } });
  const body = await request.text();
  if (body.length > 2048) return new Response("Request too large", { status: 413 });
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8000);
  let upstream;
  try {
    upstream = await fetch(`https://cucet.cuchd.in/index.aspx/${method}`, {
      method: "POST",
      headers: { "content-type": "application/json; charset=utf-8" },
      body,
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timeout);
  }
  if (!upstream.ok) return new Response("Program finder temporarily unavailable", { status: 502 });
  return withSecurityHeaders(new Response(upstream.body, {
    status: 200,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
  }));
}

// Keep this bounded route set in sync with the sitemap publisher (covered by a parity test).
const CURATED_LISTINGS = {
  colleges: {
    "top-engineering-colleges-in-india": { category: "eq.Engineering" },
    "top-btech-colleges-in-india": { category: "eq.Engineering" },
    "top-engineering-colleges-in-delhi-ncr": { category: "eq.Engineering", state: "eq.Delhi NCR" },
    "top-engineering-colleges-in-bangalore": { category: "eq.Engineering", state: "eq.Karnataka", city: "eq.Bangalore" },
    "top-engineering-colleges-in-pune": { category: "eq.Engineering", state: "eq.Maharashtra", city: "eq.Pune" },
    "top-engineering-colleges-in-hyderabad": { category: "eq.Engineering", state: "eq.Telangana", city: "eq.Hyderabad" },
    "top-management-colleges-in-india": { category: "eq.Management" },
    "top-mba-colleges-in-india": { category: "eq.Management" },
    "top-bba-colleges-in-india": { category: "eq.Management" },
    "top-mba-colleges-in-delhi-ncr": { category: "eq.Management", state: "eq.Delhi NCR" },
    "top-mba-colleges-in-mumbai": { category: "eq.Management", state: "eq.Maharashtra", city: "eq.Mumbai" },
    "top-mba-colleges-in-bangalore": { category: "eq.Management", state: "eq.Karnataka", city: "eq.Bangalore" },
    "top-medical-colleges-in-india": { category: "eq.Medical" },
    "top-mbbs-colleges-in-india": { category: "eq.Medical" },
    "top-medical-colleges-in-karnataka": { category: "eq.Medical", state: "eq.Karnataka" },
    "top-law-colleges-in-india": { category: "eq.Law" },
    "top-llb-colleges-in-india": { category: "eq.Law" },
    "top-pharmacy-colleges-in-india": { category: "eq.Pharmacy" },
  },
  courses: {
    "top-btech-courses-in-india": { category: "eq.Engineering" },
    "top-mba-courses-in-india": { category: "eq.Management" },
    "top-bca-courses-in-india": { category: "in.(Computer Applications,IT and Software,IT & Computing)" },
    "top-mca-courses-in-india": { category: "in.(Computer Applications,IT and Software,IT & Computing)" },
    "top-online-courses-in-india": { mode: "eq.Online" },
    "top-distance-courses-in-india": { mode: "eq.Distance" },
  },
  exams: {
    "top-engineering-entrance-exams-in-india": { exam_streams: 'ov.["Engineering"]' },
    "top-medical-entrance-exams-in-india": { exam_streams: 'ov.["Medical"]' },
    "top-management-entrance-exams-in-india": { exam_streams: 'ov.["Management"]' },
    "top-law-entrance-exams-in-india": { exam_streams: 'ov.["Law"]' },
    "top-national-entrance-exams-in-india": { level: "eq.National" },
    "top-state-entrance-exams-in-india": { level: "eq.State" },
  },
};

const API_PREFIXES = [
  "/auth/v1/",
  "/functions/v1/",
  "/rest/v1/",
  "/storage/v1/",
  "/v1/",
];

const CACHEABLE_PUBLIC_TABLES = new Set([
  "article_categories", "article_links", "articles", "authors", "career_profiles",
  "college_contacts", "college_facilities", "college_programs", "college_reviews", "colleges",
  "course_fees", "course_specializations", "courses", "exams", "faqs", "featured_colleges",
  "jobs", "legal_pages", "placement_records", "programs", "scholarships", "study_boards",
  "study_chapters", "study_resources", "study_subjects", "study_toppers",
]);

const PUBLIC_STORAGE_PATH = /^\/storage\/v1\/object\/public\/(?:admin-uploads|ad-images|legacy-public-assets|study-material)(?:\/|$)/;
const PUBLIC_DETAIL_TABLES = {
  scholarships: "scholarships",
  careers: "career_profiles",
  jobs: "jobs",
  vacancies: "jobs",
  "premium-programs": "promoted_programs",
  legal: "legal_pages",
  author: "authors",
  landing: "landing_pages",
};
const ACTIVE_DETAIL_TABLES = new Set(["legal_pages", "authors", "landing_pages"]);

function isApiRequest(pathname) {
  return pathname === "/health"
    || pathname.startsWith("/share-image/")
    || /^\/(?:news-(?:sitemap|feed)|sitemap(?:-index|-\d+)?)\.xml$/.test(pathname)
    || pathname.startsWith("/sitemap-files/")
    || API_PREFIXES.some((prefix) => pathname.startsWith(prefix));
}

function withSecurityHeaders(response) {
  const headers = new Headers(response.headers);
  headers.set("strict-transport-security", "max-age=31536000; includeSubDomains; preload");
  headers.set("x-content-type-options", "nosniff");
  headers.set("x-frame-options", "SAMEORIGIN");
  headers.set("referrer-policy", "strict-origin-when-cross-origin");
  headers.set("permissions-policy", "camera=(), microphone=(), geolocation=()");
  headers.set("cross-origin-opener-policy", "same-origin-allow-popups");
  headers.set("content-security-policy", "base-uri 'self'; object-src 'none'; frame-ancestors 'self'; form-action 'self' https:");
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}

async function proxyToApi(request) {
  const incomingUrl = new URL(request.url);
  const shareImage = incomingUrl.pathname.match(/^\/share-image\/((?:admin-uploads|ad-images|legacy-public-assets)\/.+\.(?:webp|avif|png|jpe?g))\.jpg$/i);
  if (incomingUrl.pathname.startsWith("/share-image/") && (!shareImage || decodeURIComponent(shareImage[1]).split("/").includes(".."))) {
    return new Response("Not Found", { status: 404, headers: { "content-type": "text/plain; charset=utf-8" } });
  }
  const upstreamUrl = shareImage
    ? new URL(`/storage/v1/object/public/${shareImage[1]}?format=jpeg`, API_ORIGIN)
    : new URL(`${incomingUrl.pathname}${incomingUrl.search}`, API_ORIGIN);
  const upstreamResponse = await fetch(new Request(upstreamUrl, request));
  if (upstreamResponse.status >= 500) return temporarilyUnavailable(request);
  const headers = new Headers(upstreamResponse.headers);
  if (!upstreamResponse.ok) headers.set("cache-control", "no-store");
  const location = headers.get("location");

  if (location?.startsWith(API_ORIGIN)) {
    headers.set("location", `${incomingUrl.origin}${location.slice(API_ORIGIN.length)}`);
  }

  return new Response(upstreamResponse.body, {
    status: upstreamResponse.status,
    statusText: upstreamResponse.statusText,
    headers,
  });
}

function temporarilyUnavailable(request) {
  const headers = { "cache-control": "no-store", "retry-after": "60" };
  if (isApiRequest(new URL(request.url).pathname)) {
    return withSecurityHeaders(Response.json({ error: "Service temporarily unavailable. Please try again shortly." }, { status: 503, headers }));
  }
  return withSecurityHeaders(new Response('<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/fonts/site-font.css"><title>Temporarily unavailable | DekhoCampus</title></head><body style="font-family:var(--font-site,sans-serif)"><main><h1>This page is temporarily unavailable</h1><p>Your content has not been removed. Please reload this page shortly.</p></main></body></html>', {
    status: 503,
    headers: { ...headers, "content-type": "text/html; charset=utf-8" },
  }));
}

async function fetchPublicRows(table, query, cacheTtl = 300, requiredFieldsOverride) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), PUBLIC_LOOKUP_TIMEOUT_MS);
  try {
    const response = await fetch(`${API_ORIGIN}/v1/rest/${table}?${query}`, {
      headers: { accept: "application/json" },
      signal: controller.signal,
      cf: { cacheEverything: true, cacheTtlByStatus: { "200-299": cacheTtl, "300-599": 0 } },
    });
    if (!response.ok) throw new Error(`${table} API returned ${response.status}`);
    const payload = await response.json();
    const rows = Array.isArray(payload) ? payload : payload?.data;
    const requiredFields = requiredFieldsOverride || (table === "articles" ? ["slug", "title"] : table === "authors" ? ["slug", "name"] : ["scholarships", "jobs", "promoted_programs", "legal_pages", "landing_pages"].includes(table) ? ["slug"] : ["slug", "name"]);
    if (payload?.error || !Array.isArray(rows) || rows.some((row) => !row || typeof row !== "object" || Array.isArray(row) || requiredFields.some((field) => typeof row[field] !== "string" || !row[field].trim()))) {
      throw new Error(`${table} API returned invalid rows`);
    }
    return rows;
  } finally {
    clearTimeout(timeout);
  }
}

function edgeCacheTtl(request, pathname) {
  if (request.method !== "GET" || request.headers.has("authorization")) return 0;
  if (pathname.startsWith("/share-image/")) return 30 * 24 * 60 * 60;
  if (PUBLIC_STORAGE_PATH.test(pathname)) return 30 * 24 * 60 * 60;
  if (pathname === "/v1/functions/bootstrap") return 5 * 60;
  if (pathname === "/news-sitemap.xml" || pathname === "/sitemap-0.xml") return 30;
  const restTable = pathname.match(/^\/v1\/rest\/([A-Za-z0-9_]+)$/)?.[1];
  if (restTable && CACHEABLE_PUBLIC_TABLES.has(restTable)) return 5 * 60;
  if (/^\/(?:news-(?:sitemap|feed)|sitemap(?:-index|-\d+)?)\.xml$/.test(pathname) || pathname.startsWith("/sitemap-files/")) return 300;
  return 0;
}

async function proxyToApiWithCache(request, context) {
  const url = new URL(request.url);
  const ttl = edgeCacheTtl(request, url.pathname);
  if (!ttl) return proxyToApi(request);
  const cache = caches.default;
  const cacheKey = new Request(url.toString(), { method: "GET" });
  const cached = await cache.match(cacheKey);
  if (cached) {
    const headers = new Headers(cached.headers);
    headers.set("x-dc-edge-cache", "HIT");
    return new Response(cached.body, { status: cached.status, statusText: cached.statusText, headers });
  }
  const response = await proxyToApi(request);
  if (!response.ok || response.headers.has("set-cookie")) return response;
  const headers = new Headers(response.headers);
  headers.set("cache-control", `public, max-age=${Math.min(ttl, 300)}, s-maxage=${ttl}, stale-while-revalidate=${ttl * 2}`);
  headers.set("x-dc-edge-cache", "MISS");
  const cacheable = new Response(response.body, { status: response.status, statusText: response.statusText, headers });
  context.waitUntil(cache.put(cacheKey, cacheable.clone()));
  return cacheable;
}

// The origin publishes database sitemaps independently of Pages deployments.
// Only advertise the Pages-owned admissions child while its pages are live,
// including when the origin index predates the current availability setting.
async function serveSitemapIndex(request, context) {
  const requestHeaders = new Headers(request.headers);
  for (const name of ["if-none-match", "if-modified-since", "range", "if-range"]) requestHeaders.delete(name);
  const upstream = await proxyToApiWithCache(new Request(request, { headers: requestHeaders }), context);
  if (upstream.status !== 200 || !upstream.headers.get("content-type")?.includes("xml")) return upstream;
  const headers = new Headers(upstream.headers);
  for (const name of ["etag", "last-modified", "content-length", "content-encoding", "content-md5", "accept-ranges"]) headers.delete(name);
  if (request.method === "HEAD") return new Response(null, { headers });
  const xml = await upstream.text();
  const location = "<loc>https://dekhocampus.com/sitemap-admissions.xml</loc>";
  const body = admissionsCampaignsPaused
    ? xml.replace(/<sitemap>\s*<loc>https:\/\/dekhocampus\.com\/(?:sitemap-admissions\.xml|lp\/sitemap\.xml)<\/loc>[\s\S]*?<\/sitemap>/g, "")
    : xml.includes(location) ? xml : xml.replace("</sitemapindex>", `  <sitemap>${location}</sitemap>\n</sitemapindex>`);
  return new Response(body, { headers });
}

async function fetchPublicEntity(entityType, publicSlug) {
  const fetchRows = async (filter) => {
    const query = new URLSearchParams({
      // This anonymous response is the same public detail row consumed by the page.
      select: "*",
      is_active: "eq.true",
      ...filter,
      limit: "1",
    });
    return fetchPublicRows(entityType, query, 30);
  };

  const shortId = publicSlug.match(/-(\d+)$/)?.[1];
  if (shortId) {
    const [candidate] = await fetchRows({ short_id: `eq.${shortId}`, slug: `eq.${publicSlug.slice(0, -(shortId.length + 1))}` });
    if (candidate && `${candidate.slug}-${candidate.short_id}` === publicSlug) return candidate;
  }
  const [legacyCandidate] = await fetchRows({ slug: `eq.${publicSlug}` });
  return legacyCandidate;
}

async function curatedListingMetadata(url, metadata, entityType, filters, headingOverride = "") {
  const select = entityType === "colleges" ? "name,slug,short_id,category,city,state" : "name,slug,short_id,category";
  const query = new URLSearchParams({ select, is_active: "eq.true", ...filters, order: "priority.asc.nullslast,name.asc", limit: "18" });
  if (entityType === "courses") {
    const group = url.pathname.match(/^\/courses\/top-(btech|mba|bca|mca)-/)?.[1];
    const aliases = {
      btech: ["B.Tech", "BTech", "Bachelor of Technology"],
      mba: ["MBA", "Master of Business Administration", "Management"],
      bca: ["BCA", "Bachelor of Computer Applications", "Computer Applications", "IT"],
      mca: ["MCA", "Master of Computer Applications", "Computer Applications", "IT"],
    };
    if (group) query.set("or", `(${["name", "full_name", "category", "level", "description"].flatMap((field) => aliases[group].map((term) => `${field}.ilike.%${term}%`)).join(",")})`);
  }
  const rows = await fetchPublicRows(entityType, query);
  const escape = (value) => String(value || "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  const heading = headingOverride || metadata.title.split(" | ")[0];
  const collegePlace = entityType === "colleges" && url.search
    ? [url.searchParams.get("city"), url.searchParams.get("state")].filter(Boolean).join(", ") : "";
  const description = entityType === "colleges"
    ? collegePlace
      ? `Explore active colleges in ${collegePlace}. Open a college to check its courses, fees and admission details.`
      : "Explore colleges and compare their courses, fees and admission information. Open a college to check its available details."
    : entityType === "courses"
      ? "Explore courses and compare eligibility, duration, fees and career information. Open a course to check its available details."
      : url.searchParams.get("category")
        ? `Explore ${url.searchParams.get("category").toLowerCase()} exams in India. Compare eligibility, applications and preparation resources.`
        : "Explore entrance exams and compare eligibility, applications and preparation resources. Open an exam to check its available details.";
  const items = rows.filter((row) => row.slug && row.name).map((row) => {
    const href = `/${entityType}/${encodeURIComponent(row.slug)}${row.short_id ? `-${encodeURIComponent(row.short_id)}` : ""}`;
    const detail = [row.category, row.city, row.state].filter(Boolean).map(escape).join(" · ");
    return `<li><a href="${href}">${escape(row.name)}</a>${detail ? `<p>${detail}</p>` : ""}</li>`;
  }).join("");
  return {
    ...metadata,
    title: metadata.title,
    description,
    // An empty filtered result is a useful search state, not an indexable landing page.
    indexable: url.search && !rows.length ? false : metadata.indexable,
    prerenderHtml: `<main data-dc-edge-prerender><h1>${escape(heading)}</h1><p>${escape(description)}</p>${items ? `<ul>${items}</ul>` : "<p>No matching active entries are currently available.</p>"}<p><a href="/${entityType}">Explore all ${entityType}</a></p></main>`,
  };
}

function unsupportedCollegeFilterMetadata(metadata) {
  return {
    ...metadata,
    indexable: false,
    description: "Use the college directory to choose filters and compare available institutions.",
    prerenderHtml: '<main data-dc-edge-prerender><h1>Filter colleges</h1><p>Choose a location or browse the college directory to see available institutions.</p><p><a href="/colleges">Explore all colleges</a></p></main>',
  };
}

async function filteredCollegeMetadata(url, metadata) {
  const entries = [...url.searchParams.entries()];
  const validPlace = (value) => /^[A-Za-z][A-Za-z .&'-]{0,79}$/.test(value) && value === value.trim();
  const supported = entries.length > 0
    && new Set(entries.map(([key]) => key)).size === entries.length
    && entries.every(([key, value]) => (key === "state" || key === "city") && validPlace(value));
  if (!supported || !metadata.indexable) return unsupportedCollegeFilterMetadata(metadata);

  const state = url.searchParams.get("state");
  const city = url.searchParams.get("city");
  const filters = {
    ...(state ? { state: `eq.${state}` } : {}),
    ...(city ? { city: `eq.${city}` } : {}),
  };
  const place = [city, state].filter(Boolean).join(", ");
  return curatedListingMetadata(url, metadata, "colleges", filters, `Colleges in ${place}`);
}

// Keep these values aligned with the single-select facets in indianLocations.ts.
// Other combinations remain usable in the client, but are not standalone
// search landing pages until the first response can describe their results.
const INDEXABLE_COURSE_STREAMS = new Set([
  "Engineering", "Science", "Management", "Social Sciences", "Medical",
  "Commerce", "Design", "Education", "Hotel Management", "Arts",
  "IT and Software", "Law", "Mass Communication", "Finance", "Animation",
  "Nursing", "Architecture", "Beauty and Fitness", "Aviation",
  "Sports Management", "Data Science",
]);
const INDEXABLE_EXAM_CATEGORIES = new Set(["Entrance", "Board", "Sarkari", "Study Abroad"]);
const EXAM_CATEGORY_HEADINGS = {
  Entrance: "Top Entrance Exams in India",
  Board: "Top Board Exams in India",
  Sarkari: "Top Sarkari Exams in India",
  "Study Abroad": "Top Study Abroad Exams in India",
};

function unsupportedDirectoryFilterMetadata(metadata, entityType) {
  return {
    ...metadata,
    indexable: false,
    description: `Use the ${entityType} directory to select filters and compare available entries.`,
    prerenderHtml: `<main data-dc-edge-prerender><h1>Filter ${entityType}</h1><p>Choose a category or browse the ${entityType} directory to see available entries.</p><p><a href="/${entityType}">Explore all ${entityType}</a></p></main>`,
  };
}

async function filteredCourseExamMetadata(url, metadata, entityType) {
  const entries = [...url.searchParams.entries()];
  const key = entityType === "courses" ? "stream" : "category";
  const values = entityType === "courses" ? INDEXABLE_COURSE_STREAMS : INDEXABLE_EXAM_CATEGORIES;
  if (entries.length !== 1 || entries[0][0] !== key || !values.has(entries[0][1]) || !metadata.indexable) {
    return unsupportedDirectoryFilterMetadata(metadata, entityType);
  }

  const value = entries[0][1];
  const column = entityType === "courses" ? "category" : "listing_category";
  const heading = entityType === "courses"
    ? `Top ${value} Courses in India`
    : EXAM_CATEGORY_HEADINGS[value];
  // URLSearchParams gives one preferred encoding for equivalent query URLs
  // such as Study%20Abroad and Study+Abroad, matching the hydrated canonical.
  const preferredCanonical = `https://dekhocampus.com/${entityType}?${url.searchParams.toString()}`;
  return curatedListingMetadata(url, { ...metadata, canonical: preferredCanonical }, entityType, { [column]: `eq.${value}` }, heading);
}

async function tagArchiveMetadata(url, metadata, rawTag) {
  const slug = newsTagSlug(rawTag);
  if (!slug) return { ...metadata, indexable: false, notFound: true };
  const label = newsTagLabel(slug);
  const language = articleNewsLanguage(url.searchParams.get("category"), url.searchParams.get("language"));
  const page = Math.max(1, Math.min(1000, Number(url.searchParams.get("page")) || 1));
  const query = new URLSearchParams({
    select: "slug,title,created_at",
    site_scope: "eq.dekhocampus",
    status: "eq.Published",
    is_active: "eq.true",
    ...(language === "en" ? {} : { language_code: language ? `eq.${language}` : "neq.en" }),
    or: newsTagFilter(rawTag),
    order: "created_at.desc,id.asc",
    offset: String((page - 1) * 10),
    limit: "11",
  });
  // Older English articles can have no language code. The sitemap counts
  // those as English, so the archive must read the same published rows.
  if (language === "en") query.append("or", "(language_code.eq.en,language_code.is.null)");
  const articles = await fetchPublicRows("articles", query, 30);
  if (!articles.length) return { ...metadata, indexable: false, notFound: true };
  const escape = (value) => String(value || "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  const items = articles.slice(0, 10).map((article) => `<li><a href="/news/${encodeURIComponent(article.slug)}">${escape(article.title)}</a></li>`).join("");
  const tagPath = `/news/tag/${slug}`;
  const pageLink = (number) => number === 1 ? tagPath : `${tagPath}?page=${number}`;
  const previous = page > 1 ? `<a href="${pageLink(page - 1)}">Newer articles</a>` : "";
  const next = articles.length > 10 ? `<a href="${pageLink(page + 1)}">Older articles</a>` : "";
  const distinctArticleCount = new Set(articles.map((article) => article.slug).filter(Boolean)).size;
  const indexable = metadata.indexable && page === 1 && distinctArticleCount >= 2;
  return {
    ...metadata,
    indexable,
    canonical: `https://dekhocampus.com${tagPath}`,
    title: `${label} News & Updates | DekhoCampus`,
    description: `Read the latest DekhoCampus articles about ${label}.`,
    prerenderHtml: `<main data-dc-edge-prerender style="max-width:1000px;margin:32px auto;padding:0 20px;font-family:var(--font-site,sans-serif);line-height:1.6;color:#111827"><nav aria-label="News sections"><a href="/news">All News</a></nav><h1>${escape(label)} News and Updates${page > 1 ? ` - Page ${page}` : ""}</h1><p>Articles tagged ${escape(label)}.</p>${items ? `<ul>${items}</ul>` : "<p>No matching articles are currently available.</p>"}<nav aria-label="Tag archive pages">${previous}${previous && next ? " | " : ""}${next}</nav></main>`,
  };
}

const STUDY_MAIN_STYLE = "max-width:1000px;margin:32px auto;padding:0 20px;font-family:var(--font-site,sans-serif);line-height:1.6;color:#111827";
const studyEscape = (value) => String(value || "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

// Legacy bulk seeds use these mechanical labels. They do not provide chapter
// explanations or downloadable material, so do not expose them as resources.
function isGeneratedSchoolChapter(chapter, subjectSlug) {
  const prefix = `${subjectSlug}-ch-`;
  return (chapter.slug || "").startsWith(prefix)
    && /^\d+$/.test(chapter.slug.slice(prefix.length))
    && /^Chapter \d+ - .+ Topic \d+$/i.test(chapter.name || "");
}

function isGeneratedStudyResource(resource) {
  return /^Seed Resource(?: \d+)?(?: - .+)?$/i.test(resource.title || "");
}

function isGeneratedCollegeStudySlug(value) {
  return /^seed-(?:prog|univ|subj)-/.test(value || "");
}

function hasStudyExplanation(value) {
  return studyPlainText(value).length >= 160;
}

function studyPlainText(value) {
  return String(value || "").replace(/<[^>]*>/g, " ").replace(/&(?:nbsp|#0*160|#x0*a0);/gi, " ").replace(/\s+/g, " ").trim();
}

function studyResourceHref(resource) {
  for (const candidate of [resource.file_url, resource.external_url]) {
    const value = String(candidate || "").trim();
    if (!value || (!/^https?:\/\//i.test(value) && !/^\/(?!\/)/.test(value))) continue;
    try {
      const url = new URL(value, "https://dekhocampus.com");
      if (!["https:", "http:"].includes(url.protocol)) continue;
      const host = url.hostname.toLowerCase();
      if (["example.com", "example.org", "example.net", "example.edu"].some((domain) => host === domain || host.endsWith(`.${domain}`))) continue;
      if (["placeholder.dekhocampus.com", "localhost", "127.0.0.1"].includes(host)) continue;
      if (["africau.edu", "www.africau.edu"].includes(host) && url.pathname === "/images/default/sample.pdf") continue;
      if (/^\/seed\/resource-\d+\.pdf$/i.test(url.pathname)) continue;
      return url.href;
    } catch {
      // Try the other stored resource URL.
    }
  }
  return "";
}

function isUsefulStudyResource(resource) {
  return !isGeneratedStudyResource(resource)
    && Boolean(studyResourceHref(resource) || hasStudyExplanation(studyPlainText(resource.content_html)) || hasStudyExplanation(resource.description));
}

function isMeaningfulSchoolChapter(chapter, resources, subjectSlug) {
  if (isGeneratedSchoolChapter(chapter, subjectSlug)) return false;
  if (hasStudyExplanation(chapter.description)) return true;
  return Boolean(chapter.id && resources.some((resource) => resource.chapter_id === chapter.id
    && isUsefulStudyResource(resource)));
}

function studyResourceItems(resources) {
  if (!resources.length) return "";
  const items = resources.map((resource) => {
    const title = studyEscape(resource.title);
    const href = studyResourceHref(resource);
    const summary = studyPlainText(resource.description || resource.content_html).slice(0, 320);
    return `<li>${href ? `<a href="${studyEscape(href)}">${title}</a>` : title}${summary ? `<p>${studyEscape(summary)}</p>` : ""}</li>`;
  }).join("");
  return `<h2>Available resources</h2><ul>${items}</ul>`;
}

function studyLinks(rows, hrefFor, labelFor) {
  const items = rows.filter((row) => labelFor(row)).map((row) =>
    `<li><a href="${studyEscape(hrefFor(row))}">${studyEscape(labelFor(row))}</a></li>`).join("");
  return items ? `<ul>${items}</ul>` : "";
}

function studyPage(metadata, title, description, heading, body) {
  return {
    ...metadata,
    title,
    description,
    prerenderHtml: `<main data-dc-edge-prerender style="${STUDY_MAIN_STYLE}"><nav aria-label="Study material"><a href="/study-material">School study material</a> · <a href="/college-study-material">College study material</a></nav><h1>${studyEscape(heading)}</h1><p>${studyEscape(description)}</p>${body}</main>`,
  };
}

function studyQuery(select, filters, limit = 20) {
  return new URLSearchParams({ select, is_active: "eq.true", ...filters, limit: String(limit) });
}

async function studyRows(table, select, filters, requiredFields, limit) {
  return fetchPublicRows(table, studyQuery(select, filters, limit), 300, requiredFields);
}

async function studyMaterialMetadata(metadata, route) {
  const missing = () => ({ ...metadata, indexable: false, notFound: true });
  if (route.kind === "school") {
    const { classNum, boardSlug, subjectSlug, chapterSlug } = route;
    const rootPath = `/study-material/class-${classNum}`;
    if (!boardSlug) {
      const boards = await studyRows("study_boards", "slug,name", {}, ["slug", "name"], 40);
      return studyPage(boards.length ? metadata : { ...metadata, indexable: false }, `Class ${classNum} Study Material by Board | DekhoCampus`,
        `Browse Class ${classNum} study material by board and subject. Open a board to see its currently available resources.`,
        `Class ${classNum} - Choose Board`, `<h2>Available boards</h2>${studyLinks(boards, (row) => `${rootPath}/${encodeURIComponent(row.slug)}`, (row) => row.name)}`);
    }
    const boardPath = `${rootPath}/${boardSlug}`;
    const boardQuery = studyRows("study_boards", "slug,name", { slug: `eq.${boardSlug}` }, ["slug", "name"], 1);
    if (!subjectSlug) {
      const [[board], subjects] = await Promise.all([
        boardQuery,
        studyRows("study_subjects", "slug,name,description", { class_num: `eq.${classNum}`, board_slug: `eq.${boardSlug}` }, ["slug", "name"], 150),
      ]);
      if (!board) return missing();
      return studyPage(subjects.length ? metadata : { ...metadata, indexable: false }, `Class ${classNum} ${board.name} Study Material and Subjects | DekhoCampus`,
        `Browse ${board.name} Class ${classNum} subjects and open each subject to see its available chapters and study resources.`,
        `Class ${classNum} - Choose Board`, `<h2>${studyEscape(board.name)} subjects</h2>${studyLinks(subjects, (row) => `${boardPath}/${encodeURIComponent(row.slug)}`, (row) => row.name)}`);
    }
    const subjectPath = `${boardPath}/${subjectSlug}`;
    const [[board], [subject]] = await Promise.all([
      boardQuery,
      studyRows("study_subjects", "id,slug,name,description", { class_num: `eq.${classNum}`, board_slug: `eq.${boardSlug}`, slug: `eq.${subjectSlug}` }, ["id", "slug", "name"], 1),
    ]);
    if (!board || !subject) return missing();
    const [chapterRows, resourceRows] = await Promise.all([
      studyRows("study_chapters", "id,slug,name,description", { subject_id: `eq.${subject.id}` }, ["id", "slug", "name"], 100),
      studyRows("study_resources", "title,chapter_id,file_url,description,content_html", { subject_id: `eq.${subject.id}` }, ["title"], 200),
    ]);
    const chapters = chapterRows.filter((chapter) => isMeaningfulSchoolChapter(chapter, resourceRows, subjectSlug));
    const visibleChapterIds = new Set(chapters.map((chapter) => chapter.id));
    const resources = resourceRows.filter((resource) => isUsefulStudyResource(resource)
      && (!resource.chapter_id || visibleChapterIds.has(resource.chapter_id)));
    if (chapterSlug && !chapters.some((chapter) => chapter.slug === chapterSlug)) return missing();
    const chapter = chapterSlug ? chapters.find((item) => item.slug === chapterSlug) : null;
    const description = `Browse Class ${classNum} ${subject.name} chapters and available notes, sample papers or previous year questions for ${board.name}.`;
    const chapterItems = studyLinks(chapters, (row) => `${subjectPath}/${encodeURIComponent(row.slug)}`, (row) => row.name);
    const resourceItems = studyResourceItems(resources);
    const body = `${subject.description ? `<p>${studyEscape(subject.description)}</p>` : ""}${chapter ? `<h2>${studyEscape(chapter.name)}</h2>${chapter.description ? `<p>${studyEscape(chapter.description)}</p>` : ""}` : ""}${chapterItems ? `<h2>Chapters</h2>${chapterItems}` : ""}${resourceItems}`;
    const hasContent = resources.length > 0 || chapters.some((item) => hasStudyExplanation(item.description)) || hasStudyExplanation(subject.description);
    return studyPage(hasContent ? metadata : { ...metadata, indexable: false }, `Class ${classNum} ${subject.name} Study Material for ${board.name} | DekhoCampus`, description,
      `Class ${classNum} ${subject.name}`, body);
  }

  const { programSlug, universitySlug, semesterNum, subjectSlug } = route;
  const programPath = `/college-study-material/${programSlug}`;
  const programQuery = studyRows("college_programs", "slug,name,short_description", { slug: `eq.${programSlug}` }, ["slug", "name"], 1);
  if (!universitySlug) {
    const [[program], universities] = await Promise.all([
      programQuery,
      studyRows("college_universities", "slug,name,short_name,state,description", { program_slug: `eq.${programSlug}` }, ["slug", "name"], 100),
    ]);
    if (!program) return missing();
    const description = `Browse ${program.name} study material by university. Select a university to see its semesters, subjects and available resources.`;
    const visibleUniversities = universities.filter((row) => !isGeneratedCollegeStudySlug(row.slug));
    return studyPage(visibleUniversities.length ? metadata : { ...metadata, indexable: false }, `${program.name} Study Material by University | DekhoCampus`, description,
      `${program.name} Universities`, `${program.short_description ? `<p>${studyEscape(program.short_description)}</p>` : ""}<h2>Universities</h2>${studyLinks(visibleUniversities, (row) => `${programPath}/${encodeURIComponent(row.slug)}`, (row) => row.name)}`);
  }
  const universityPath = `${programPath}/${universitySlug}`;
  const universityQuery = studyRows("college_universities", "slug,name,short_name,description,state", { program_slug: `eq.${programSlug}`, slug: `eq.${universitySlug}` }, ["slug", "name"], 1);
  if (!semesterNum) {
    const [[program], [university], semesters] = await Promise.all([
      programQuery, universityQuery,
      studyRows("college_semesters", "semester_num,title,description", { program_slug: `eq.${programSlug}`, university_slug: `eq.${universitySlug}` }, [], 30),
    ]);
    if (!program || !university) return missing();
    const name = university.short_name || university.name;
    const description = `${university.name} ${program.name} study material by semester. Open a semester to browse its listed subjects and resources.`;
    const visibleSemesters = semesters.filter((row) => Number.isInteger(row.semester_num) && row.semester_num > 0);
    return studyPage(visibleSemesters.length ? metadata : { ...metadata, indexable: false }, `${name} ${program.name} Study Material by Semester | DekhoCampus`, description,
      `${name} ${program.name} Study Material`, `${university.description ? `<p>${studyEscape(university.description)}</p>` : ""}<h2>Semesters</h2>${studyLinks(visibleSemesters, (row) => `${universityPath}/semester-${row.semester_num}`, (row) => row.title || `Semester ${row.semester_num}`)}`);
  }
  const semesterPath = `${universityPath}/semester-${semesterNum}`;
  if (!subjectSlug) {
    const [[program], [university], [semester], subjects] = await Promise.all([
      programQuery, universityQuery,
      studyRows("college_semesters", "semester_num,title,description", { program_slug: `eq.${programSlug}`, university_slug: `eq.${universitySlug}`, semester_num: `eq.${semesterNum}` }, [], 1),
      studyRows("college_subjects", "slug,name", { program_slug: `eq.${programSlug}`, university_slug: `eq.${universitySlug}`, semester_num: `eq.${semesterNum}` }, ["slug", "name"], 100),
    ]);
    if (!program || !university || !semester || semester.semester_num !== semesterNum) return missing();
    const name = university.short_name || university.name;
    const visibleSubjects = subjects.filter((row) => !isGeneratedCollegeStudySlug(row.slug));
    return studyPage(visibleSubjects.length ? metadata : { ...metadata, indexable: false }, `${name} ${program.name} Study Material by Semester | DekhoCampus`,
      `${university.name} ${program.name} Semester ${semesterNum} subjects and study material.`,
      `${name} ${program.name} Study Material`, `${semester.description ? `<p>${studyEscape(semester.description)}</p>` : ""}<h2>${studyEscape(semester.title || `Semester ${semesterNum}`)} subjects</h2>${studyLinks(visibleSubjects, (row) => `${semesterPath}/${encodeURIComponent(row.slug)}`, (row) => row.name)}`);
  }
  const [[program], [university], [semester], [subject]] = await Promise.all([
    programQuery, universityQuery,
    studyRows("college_semesters", "semester_num,title", { program_slug: `eq.${programSlug}`, university_slug: `eq.${universitySlug}`, semester_num: `eq.${semesterNum}` }, [], 1),
    studyRows("college_subjects", "id,slug,name,description,code,branch", { program_slug: `eq.${programSlug}`, university_slug: `eq.${universitySlug}`, semester_num: `eq.${semesterNum}`, slug: `eq.${subjectSlug}` }, ["id", "slug", "name"], 1),
  ]);
  if (!program || !university || !semester || semester.semester_num !== semesterNum || !subject) return missing();
  const resourceRows = await studyRows("college_resources", "title,description,file_url,external_url", { subject_id: `eq.${subject.id}` }, ["title"], 30);
  const resources = resourceRows.filter((resource) => !isGeneratedStudyResource(resource) && studyResourceHref(resource));
  const description = `${subject.name}${subject.code ? ` (${subject.code})` : ""} for ${university.short_name || university.name} ${program.name} Semester ${semesterNum}. Browse available notes, papers and other resources.`;
  const hasContent = resources.length > 0 || hasStudyExplanation(subject.description);
  return studyPage(hasContent ? metadata : { ...metadata, indexable: false }, `${subject.name} - ${university.short_name || university.name} ${program.name} Semester ${semesterNum} | DekhoCampus`, description,
    subject.name, `${subject.description ? `<p>${studyEscape(subject.description)}</p>` : ""}${subject.code ? `<p>Subject code: ${studyEscape(subject.code)}</p>` : ""}${studyResourceItems(resources)}`);
}

function missingPageMetadata(metadata) {
  return {
    ...metadata,
    title: "Page Not Found | DekhoCampus",
    description: "This DekhoCampus page is unavailable. Explore colleges, courses, exams and education news instead.",
    indexable: false,
    notFound: true,
    prerenderHtml: '<div data-dc-edge-prerender style="min-height:100vh;display:flex;flex-direction:column;font-family:var(--font-site,sans-serif);color:#111827"><header style="padding:20px max(20px,calc((100vw - 1100px)/2));border-bottom:1px solid #e5e7eb"><a href="/" style="font-size:22px;font-weight:700;color:#c2410c;text-decoration:none">DekhoCampus</a></header><main style="flex:1;max-width:1100px;width:100%;margin:0 auto;padding:80px 20px"><p style="color:#c2410c;font-weight:700">404 · Page not found</p><h1>Oops! Page not found</h1><p>The link may have changed, or the page may no longer be available.</p><p><a href="/">Return to Home</a></p><nav aria-label="Explore DekhoCampus"><a href="/colleges">Colleges</a> · <a href="/courses">Courses</a> · <a href="/exams">Exams</a> · <a href="/news">Education news</a></nav></main><footer style="padding:20px;text-align:center;border-top:1px solid #e5e7eb"><a href="/about-us">About DekhoCampus</a> · <a href="/scholarships">Scholarships</a></footer></div>',
  };
}

async function serveAsset(request, env) {
  const url = new URL(request.url);
  const articleMatch = url.pathname.match(/^\/news\/([^/]+)\/?$/);
  // Build-time article files become stale whenever an editor saves an update.
  // Use the app shell and the current published row for every article response.
  let response = await env.ASSETS.fetch(articleMatch && articleMatch[1] !== "tag"
    ? new Request(new URL("/", url))
    : request);

  // A top-level 404.html stops Pages from returning index.html with HTTP 200
  // for missing assets. Document routes still need the SPA shell so the edge
  // can validate them and serve either the real page or a real HTTP 404.
  const looksLikeFile = /\/[^/]+\.[a-z0-9]{1,10}$/i.test(url.pathname);
  if (response.status === 404 && request.method === "GET" && !looksLikeFile) {
    response = await env.ASSETS.fetch(new Request(new URL("/", url)));
  }

  if (request.method === "GET" && response.ok && response.headers.get("content-type")?.includes("text/html")) {
    const headers = new Headers(response.headers);
    headers.delete("content-length");
    let metadata = edgeSeoFor(url);
    const cleanHelperPath = url.pathname.replace(/\/$/, "") || "/";
    metadata = helperRootMetadata(metadata, cleanHelperPath,
      ["/achieve-target", "/roadmap", "/dream-college-roadmap"].includes(cleanHelperPath));
    metadata = await validateHelperDetail(url, metadata);
    // A query directory becomes indexable only when a supported filter has
    // actual matching records in its first server-delivered response.
    if (url.search && cleanHelperPath === "/colleges") {
      metadata = await filteredCollegeMetadata(url, metadata);
    } else if (url.search && ["/courses", "/exams"].includes(cleanHelperPath)) {
      metadata = await filteredCourseExamMetadata(url, metadata, cleanHelperPath.slice(1));
    } else if (!url.search && metadata.indexable && ["/colleges", "/courses", "/exams"].includes(cleanHelperPath)) {
      const rootHeadings = {
        "/colleges": "Top Colleges in India",
        "/courses": "Top Courses in India",
        "/exams": "Top Entrance Exams in India",
      };
      metadata = await curatedListingMetadata(url, metadata, cleanHelperPath.slice(1), {}, rootHeadings[cleanHelperPath]);
    }
    if (/^\/news\/?$/.test(url.pathname) && metadata.indexable) {
      const page = Number(url.searchParams.get("page") || 1);
      const language = articleNewsLanguage(url.searchParams.get("category"), url.searchParams.get("language"));
      const query = new URLSearchParams({
        select: "slug,title,created_at",
        language_code: language ? `eq.${language}` : "neq.en",
        site_scope: "eq.dekhocampus",
        status: "eq.Published",
        is_active: "eq.true",
        order: "created_at.desc",
        offset: String((page - 1) * 12),
        limit: "13",
      });
      const articles = await fetchPublicRows("articles", query);
      if (page > 1 && articles.length === 0) metadata = { ...metadata, indexable: false, notFound: true };
      else metadata = newsListingEdgeSeo(articles.slice(0, 12), url, page, articles.length > 12);
    }
    const tagMatch = url.pathname.match(/^\/news\/tag\/([^/]+)\/?$/);
    if (tagMatch && !metadata.notFound) {
      let tag;
      try { tag = decodeURIComponent(tagMatch[1]); } catch { tag = ""; }
      metadata = await tagArchiveMetadata(url, metadata, tag);
    }
    if (articleMatch && articleMatch[1] !== "tag") {
      const query = new URLSearchParams({
        select: "*",
        site_scope: "eq.dekhocampus",
        slug: `eq.${decodeURIComponent(articleMatch[1])}`,
        status: "eq.Published",
        is_active: "eq.true",
        limit: "1",
      });
      const [article] = await fetchPublicRows("articles", query, 30);
      if (article?.author_id) {
        const authorQuery = new URLSearchParams({ select: "name,slug", id: `eq.${article.author_id}`, limit: "1" });
        try {
          [article.resolved_author] = await fetchPublicRows("authors", authorQuery);
        } catch (error) {
          console.error(JSON.stringify({ event: "article_author_lookup_failed", message: error instanceof Error ? error.message : String(error) }));
        }
      }
      if (article?.language_code) {
        const rootId = article.english_article_id || article.id;
        try {
          article.language_versions = await fetchPublicRows("articles", new URLSearchParams({
            select: "id,title,slug,language_code", site_scope: "eq.dekhocampus", status: "eq.Published", is_active: "eq.true",
            or: `(id.eq.${rootId},english_article_id.eq.${rootId})`, limit: "10",
          }), 30);
        } catch (error) { console.error("article_language_lookup_failed", String(error)); }
      }
      metadata = article
        ? articleEdgeSeo(article, url)
        : { ...metadata, indexable: false, notFound: true };
      if (article) metadata.initialData = { table: "articles", routeSlug: decodeURIComponent(articleMatch[1]), row: article };
    }
    const entityMatch = metadata.indexable
      ? url.pathname.match(/^\/(colleges|courses|exams)\/([^/]+)(?:\/([^/]+))?\/?$/)
      : null;
    if (entityMatch) {
      const [, entityType, publicSlug, tab] = entityMatch;
      if (tab && !isKnownEntityTab(entityType, tab)) {
        metadata = { ...metadata, indexable: false, notFound: true };
      } else {
        const decodedSlug = decodeURIComponent(publicSlug);
        const listingFilters = Object.hasOwn(CURATED_LISTINGS[entityType], decodedSlug) ? CURATED_LISTINGS[entityType][decodedSlug] : null;
        if (listingFilters && /^\/(colleges|courses|exams)\/[^/]+\/?$/.test(url.pathname)) {
          metadata = await curatedListingMetadata(url, metadata, entityType, listingFilters);
        } else {
          const entity = await fetchPublicEntity(entityType, decodedSlug);
          if (entity) {
            metadata = entityEdgeSeo(entity, url, entityType);
            metadata.initialData = { table: entityType, routeSlug: decodedSlug, row: entity };
          }
          else metadata = { ...metadata, indexable: false, notFound: true };
        }
      }
    }
    const detailMatch = metadata.indexable
      ? url.pathname.match(/^\/(scholarships|careers|jobs|vacancies|premium-programs|legal|author|landing)\/([^/]+)\/?$/)
      : null;
    if (detailMatch) {
      const table = PUBLIC_DETAIL_TABLES[detailMatch[1]];
      const query = new URLSearchParams({ select: ["authors", "career_profiles"].includes(table) ? "slug,name" : "slug", slug: `eq.${decodeURIComponent(detailMatch[2])}`, limit: "1" });
      if (ACTIVE_DETAIL_TABLES.has(table)) query.set("is_active", "eq.true");
      const rows = await fetchPublicRows(table, query, 30);
      if (!rows.length) metadata = { ...metadata, indexable: false, notFound: true };
    }
    const studyRoute = !metadata.notFound && !url.search ? studyRouteFor(url.pathname) : null;
    if (studyRoute) metadata = await studyMaterialMetadata(metadata, studyRoute);
    if (metadata.notFound) metadata = missingPageMetadata(metadata);
    let html = applyEdgeSeo(await response.text(), metadata);
    if (url.pathname === "/" || metadata.initialData) html = applyHomeCriticalCssDelivery(html);
    response = new Response(html, {
      status: metadata.notFound ? 404 : response.status,
      statusText: metadata.notFound ? "Not Found" : response.statusText,
      headers,
    });
  }

  const secured = withSecurityHeaders(response);
  if (url.pathname.startsWith("/assets/") && secured.ok) {
    secured.headers.set("cache-control", "public, max-age=31536000, immutable");
  } else if (url.pathname === "/version.json" || secured.headers.get("content-type")?.includes("text/html")) {
    secured.headers.set("cache-control", "no-cache, no-store, must-revalidate");
  }
  return secured;
}

export default {
  async fetch(request, env, context) {
    const url = new URL(request.url);
    if (url.pathname === "/news/amity-noida-btech-ai-data-science-2027-eligibility-curriculu") {
      return Response.redirect(new URL("/news/amity-noida-btech-ai-data-science-2027-eligibility", url), 301);
    }
    if (url.hostname === "www.dekhocampus.com") {
      url.hostname = "dekhocampus.com";
      return Response.redirect(url.toString(), 308);
    }
    if (admissionsCampaignsPaused && (isAdmissionsCampaignPath(url.pathname) || url.pathname === "/v1/functions/lp-enquiry")) {
      return withSecurityHeaders(admissionsPausedResponse(request));
    }
    if (admissionsCampaignsPaused && url.pathname === "/sitemap-admissions.xml") {
      return withSecurityHeaders(new Response(request.method === "HEAD" ? null : '<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"></urlset>', {
        headers: { "content-type": "application/xml; charset=utf-8", "cache-control": "no-store" },
      }));
    }
    if (url.pathname === "/storage/v1/object/public") {
      const response = withSecurityHeaders(new Response("Not Found", {
        status: 404,
        headers: {
          "content-type": "text/plain; charset=utf-8",
          "cache-control": "no-store",
          "x-robots-tag": "noindex",
        },
      }));
      return request.method === "HEAD" ? new Response(null, { status: response.status, headers: response.headers }) : response;
    }
    let response;
    try {
      if (isAdmissionsCampaignPath(url.pathname)) {
        // When the pause is lifted, preserve the standalone Pages documents
        // instead of applying the main SPA's route metadata to them.
        response = withSecurityHeaders(await env.ASSETS.fetch(request));
        response.headers.set("cache-control", "no-cache, no-store, must-revalidate");
        return request.method === "HEAD" ? new Response(null, { status: response.status, headers: response.headers }) : response;
      }
      if (["/sitemap.xml", "/sitemap-index.xml"].includes(url.pathname) && ["GET", "HEAD"].includes(request.method)) {
        return withSecurityHeaders(await serveSitemapIndex(request, context));
      }
      if (url.pathname.startsWith("/cucet-data/")) return await proxyCucetProgramFinder(request, url.pathname);
      if (url.pathname === "/lpu" || url.pathname === "/lpu/") {
        response = withSecurityHeaders(await env.ASSETS.fetch(new Request(new URL("/lpu/index.html", url))));
        response.headers.set("cache-control", "no-cache, no-store, must-revalidate");
        return request.method === "HEAD" ? new Response(null, { status: response.status, headers: response.headers }) : response;
      }
      if (url.pathname === "/cucet" || url.pathname === "/cucet/") {
        response = withSecurityHeaders(await env.ASSETS.fetch(new Request(new URL("/cucet/index.html", url))));
        response.headers.set("cache-control", "no-cache, no-store, must-revalidate");
        return request.method === "HEAD" ? new Response(null, { status: response.status, headers: response.headers }) : response;
      }
      const assetRequest = request.method === "HEAD" ? new Request(request.url, { method: "GET", headers: request.headers }) : request;
      response = isApiRequest(url.pathname)
        ? withSecurityHeaders(await proxyToApiWithCache(request, context))
        : await serveAsset(assetRequest, env);
    } catch (error) {
      console.error(JSON.stringify({ event: "candidate_proxy_error", path: url.pathname, message: error instanceof Error ? error.message : String(error) }));
      response = temporarilyUnavailable(request);
    }
    return request.method === "HEAD" ? new Response(null, { status: response.status, statusText: response.statusText, headers: response.headers }) : response;
  },
};
