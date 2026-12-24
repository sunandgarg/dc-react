import { randomUUID } from "node:crypto";
import { handleRest, handleRpc } from "./rest.mjs";
import { articleTranslationQueueStatus } from "./article-translation-queue.mjs";
import { prisma } from "./db.mjs";
import { LP_SOURCE, saveLpEnquiry } from "./lp-enquiry.mjs";
import { auditImpersonatedWrite, handleAuth, resolveNativeIdentity, sendPhoneOtp, verifyPhoneOtp, verifyLeadOtpProof, verifyStudyBundleProof } from "./auth.mjs";
import { internalAdStats, recordInternalAdEvent } from "./internal-ad-stats.mjs";
import { JEE_PAPERS_ZIP_PATH, UCEED_PAPERS_ZIP_PATH, signStorageDownload, handleStorage } from "./storage.mjs";
import { enqueueLeadAutomation, wakeLeadOutboxWorker } from "./lead-outbox.mjs";
import { dispatchLead, previewLeadAutomation } from "./lead-automation.mjs";
import { integrationStatus } from "./integration-status.mjs";
import { handleContentReviews } from "./content-review.mjs";
import { handleAiGenerate, handleArticleCover, handleBlogAiSettings, handleBlogStudio, runBlogAgent } from "./blog-ai.mjs";
import { aiUsageSummary } from "./ai-usage-summary.mjs";
import { handleDataCleaner } from "./data-cleaner.mjs";
import { canContentEditorAccess, canContentHeadAccess, canContentWriterAccess } from "./editor-access.mjs";
import { ensureWriterAuthorProfile, handleWriterProfile, stampWriterByline } from "./writer-profile.mjs";
import { createWriterShortLink } from "./writer-links.mjs";
import { storageConfig } from "./storage.mjs";
import { publishSitemap, readPublishedSitemap } from "./sitemap-publish.mjs";
import { handleClarityExport } from "./clarity-export.mjs";
import { handleEmailAdmin } from "./email.mjs";
import { handleCatExperience } from "./cat-experience.mjs";
import { handleIntentExport, handlePredictLeadIntent, handleSummarizeUserSession, linkIntentActivityToLead } from "./intent-intelligence.mjs";
import { consumePublicWriteLimit } from "./public-write-rate-limit.mjs";
import { handleAdminUsers } from "./admin-users.mjs";
import { consumeSarkariHomeFeedReadLimit, loadSarkariHomeFeed } from "./sarkari-home-feed.mjs";
import { queueIndexNowUrls } from "./indexnow.mjs";
import { counselorSse, generateCounselorReply } from "./ai-counselor.mjs";
import { publicContentCache } from "./public-content-cache.mjs";
import { serveEntityPage } from "./entity-page.mjs";

const publicReadTables = new Set([
  "about_founders", "about_milestones", "about_page", "about_press", "about_stats", "about_team", "about_values",
  "ad_scripts", "ad_units", "ads", "adsense_settings", "also_check_modules", "approval_bodies",
  "article_categories", "article_links", "articles", "authors", "career_course_links", "career_profiles",
  "cat_universe_cutoffs", "cat_universe_modules", "cat_universe_resources", "cat_universe_sections", "cat_universe_settings",
  "college_contacts", "college_facilities", "college_few_links", "college_programs", "college_quick_links", "college_resources",
  "college_reviews", "college_semesters", "college_subjects", "college_toppers", "college_universities", "colleges", "companies",
  "course_fees", "course_specializations", "courses", "exams", "facilities_library", "faculty", "faqs", "feature_toggles",
  "featured_colleges", "hero_banners", "hero_categories", "hero_settings", "jobs", "landing_pages", "lead_form_settings",
  "legal_pages", "placement_records", "popular_places", "program_categories", "programs", "promoted_programs",
  "scholarships", "site_integrations", "state_cities", "states_cities", "stream_categories", "study_board_links", "study_boards", "study_chapters",
  "study_resources", "study_subjects", "study_toppers", "trusted_partners", "url_mappings",
  "college_editorial_completion_progress",
]);

const publicWriteTables = new Set([
  "ad_analytics_events", "college_applications", "cta_events", "intent_events", "intent_visitors", "job_applications",
  "landing_page_leads", "url_clicks", "user_consent", "user_events",
]);

const publicWriteFields = new Map([
  ["ad_analytics_events", new Set(["ad_unit_id", "event_type", "device", "page_url", "country"])],
  ["college_applications", new Set(["name", "email", "phone", "city", "state", "college_slug", "college_name", "course_slug", "course_interest", "message"])],
  ["cta_events", new Set(["page", "cta", "entity_slug", "entity_name", "session_id", "referrer", "path", "utm_source", "utm_medium", "utm_campaign", "user_agent", "meta"])],
  ["intent_events", new Set(["event_type", "visitor_id", "session_id", "college_slug", "course_slug", "exam_slug", "university_slug", "device_type", "city", "state", "country", "traffic_source", "utm_source", "utm_medium", "utm_campaign", "utm_content", "utm_term", "page_url", "referrer", "metadata"])],
  ["intent_visitors", new Set(["visitor_id", "last_seen_at", "device_type", "city", "state", "country", "user_agent", "utm", "referrer", "landing_url"])],
  ["job_applications", new Set(["job_id", "job_slug", "job_title", "company", "full_name", "email", "phone", "current_location", "experience", "current_company", "current_designation", "expected_salary", "notice_period", "resume_url", "portfolio_url", "linkedin_url", "cover_letter", "source"])],
  ["landing_page_leads", new Set(["landing_slug", "name", "email", "phone", "city", "state", "course", "utm_source", "utm_medium", "utm_campaign", "utm_content", "utm_term", "gclid", "fbclid", "referrer", "page_url", "consent"])],
  ["url_clicks", new Set(["url_id", "user_agent", "referrer", "country", "city", "device_type", "browser", "os"])],
  ["user_consent", new Set(["session_id", "essential", "analytics", "marketing", "prefill", "user_agent"])],
  ["user_events", new Set(["session_id", "event_type", "path", "element", "metadata", "user_agent", "referrer", "x", "y", "vw", "vh"])],
]);

const PUBLIC_WRITE_MAX_BYTES = 256 * 1024;
const PUBLIC_WRITE_MAX_ROWS = 100;
const PUBLIC_INTENT_MAX_DISTINCT_SUBJECTS = 10;
const SAVE_LEAD_MAX_BYTES = 64 * 1024;

async function queuePublishedArticleWrite(request, result) {
  if (!request || !["POST", "PUT", "PATCH", "DELETE"].includes(request.method) || result.status === 202 || result.status < 200 || result.status >= 300) return;
  const input = await request.json().catch(() => null);
  const inputRows = (Array.isArray(input) ? input : [input]).filter((row) => row && typeof row === "object");
  const resultRows = (Array.isArray(result.body) ? result.body : [result.body]).filter((row) => row && typeof row === "object");
  const urls = inputRows.flatMap((row, index) => {
    const merged = { ...row, ...(resultRows[index] || resultRows[0] || {}) };
    const dekhocampus = !merged.site_scope || merged.site_scope === "dekhocampus";
    return dekhocampus && merged.slug ? [`https://dekhocampus.com/news/${merged.slug}`] : [];
  });
  queueIndexNowUrls(urls);
}

function assertPublicIntentSubjectLimit(table, rows) {
  if (table !== "intent_events") return;
  const subjects = new Set();
  for (const row of rows) {
    const userId = String(row?.user_id || "").trim();
    const visitorId = String(row?.visitor_id || "").trim();
    if (userId) subjects.add(`user:${userId}`);
    else if (visitorId) subjects.add(`visitor:${visitorId}`);
  }
  if (subjects.size > PUBLIC_INTENT_MAX_DISTINCT_SUBJECTS) {
    throw new HttpError(400, "INTENT_SUBJECT_LIMIT", `Anonymous intent batches may contain at most ${PUBLIC_INTENT_MAX_DISTINCT_SUBJECTS} distinct subjects`);
  }
}

function sanitizePublicWriteValue(value, depth = 0) {
  if (depth > 8) return null;
  if (typeof value === "string") return value.slice(0, 20_000);
  if (value === null || ["number", "boolean"].includes(typeof value)) return value;
  if (Array.isArray(value)) return value.slice(0, 100).map((item) => sanitizePublicWriteValue(item, depth + 1));
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.entries(value).slice(0, 100)
      .map(([key, item]) => [key.slice(0, 100), sanitizePublicWriteValue(item, depth + 1)]));
  }
  return null;
}

async function sanitizePublicWriteRequest(table, request) {
  const declaredSize = Number(request.headers.get("content-length") || 0);
  if (declaredSize > PUBLIC_WRITE_MAX_BYTES) throw new HttpError(413, "PAYLOAD_TOO_LARGE", "Anonymous event payload is too large");
  const raw = await request.clone().text();
  if (new TextEncoder().encode(raw).byteLength > PUBLIC_WRITE_MAX_BYTES) {
    throw new HttpError(413, "PAYLOAD_TOO_LARGE", "Anonymous event payload is too large");
  }
  let input;
  try { input = JSON.parse(raw); } catch { throw new HttpError(400, "INVALID_JSON", "A valid JSON payload is required"); }
  const rows = Array.isArray(input) ? input : [input];
  if (!rows.length || rows.length > PUBLIC_WRITE_MAX_ROWS || rows.some((row) => !row || typeof row !== "object" || Array.isArray(row))) {
    throw new HttpError(400, "INVALID_PUBLIC_WRITE", "Anonymous writes require 1 to 100 object rows");
  }
  assertPublicIntentSubjectLimit(table, rows);
  consumePublicWriteLimit({
    clientKey: request.headers.get("x-dc-client-ip") || "unknown",
    table,
    units: rows.length,
  });
  const allowed = publicWriteFields.get(table);
  const sanitized = rows.map((row) => {
    const safe = Object.fromEntries(Object.entries(row)
      .filter(([key]) => allowed.has(key))
      .map(([key, value]) => [key, sanitizePublicWriteValue(value)]));
    if (["college_applications", "job_applications"].includes(table)) safe.status = "submitted";
    return safe;
  });
  const headers = new Headers(request.headers);
  headers.set("content-type", "application/json");
  headers.delete("content-length");
  return new Request(request.url, { method: request.method, headers, body: JSON.stringify(Array.isArray(input) ? sanitized : sanitized[0]) });
}

async function readRateLimitedPublicJson(request, table, maxBytes) {
  const declaredSize = Number(request.headers.get("content-length") || 0);
  if (declaredSize > maxBytes) throw new HttpError(413, "PAYLOAD_TOO_LARGE", "Request payload is too large");
  const raw = await request.text();
  if (new TextEncoder().encode(raw).byteLength > maxBytes) {
    throw new HttpError(413, "PAYLOAD_TOO_LARGE", "Request payload is too large");
  }
  let input;
  try { input = JSON.parse(raw); } catch { throw new HttpError(400, "INVALID_JSON", "A valid JSON payload is required"); }
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    throw new HttpError(400, "INVALID_JSON", "A JSON object is required");
  }
  consumePublicWriteLimit({
    clientKey: request.headers.get("x-dc-client-ip") || "unknown",
    table,
    units: 1,
  });
  return input;
}

const SITE_SCOPED_TABLES = new Set(["articles", "leads"]);
const VALID_SITE_SCOPES = new Set(["dekhocampus", "sarkari"]);

function assertValidSiteScopePayload(table, input) {
  if (!SITE_SCOPED_TABLES.has(table)) return;
  const rows = Array.isArray(input) ? input : [input];
  if (rows.some((row) => row && typeof row === "object" && Object.hasOwn(row, "site_scope") && !VALID_SITE_SCOPES.has(row.site_scope))) {
    throw new HttpError(400, "INVALID_SITE_SCOPE", "site_scope must be dekhocampus or sarkari");
  }
}

async function validateSiteScopeWriteRequest(table, request) {
  if (!SITE_SCOPED_TABLES.has(table) || !["POST", "PUT", "PATCH"].includes(request.method)) return request;
  const input = await request.clone().json().catch(() => undefined);
  if (input !== undefined) assertValidSiteScopePayload(table, input);
  return request;
}

export const apiSecurityInternals = { sanitizePublicWriteRequest, readRateLimitedPublicJson, siteScopeForRequest, enforcePublicArticlePolicy, assertValidSiteScopePayload, assertPublicIntentSubjectLimit };

const ownedTables = new Map([
  ["profiles", "user_id"], ["user_documents", "user_id"], ["user_education_entries", "user_id"],
  ["user_favorites", "user_id"], ["user_sessions", "user_id"], ["wallet_transactions", "user_id"],
  ["referrals", "referrer_id"], ["target_roadmaps", "user_id"],
]);

const publicReadSelections = new Map([
  ["articles", "id,site_scope,language_code,english_article_id,status,title,slug,description,content,vertical,category,author,author_id,featured_image,source_logo,views,tags,meta_title,meta_description,meta_keywords,is_active,featured_rank,official_website,data_verified_at,job_posting,created_at,updated_at"],
  ["site_integrations", "key,value,enabled"],
  ["adsense_settings", "id,publisher_id,client_id,account_id,verification_meta,auto_ads_enabled,ads_globally_enabled,enabled_on_mobile,enabled_on_desktop,enabled_for_guests,enabled_for_logged_in,disabled_roles,disabled_pages,ads_per_page_limit,lazy_load_enabled,refresh_interval_seconds,head_scripts,body_scripts,footer_scripts,custom_css,custom_js,created_at,updated_at"],
]);

class HttpError extends Error {
  constructor(status, code, message) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

const TRANSIENT_DATABASE_ERROR_CODES = new Set(["P1001", "P1002", "P2024"]);
const TRANSIENT_DATABASE_RETRY_AFTER_SECONDS = 2;

function transientDatabaseErrorCode(error) {
  const visited = new Set();
  let current = error;
  for (let depth = 0; current && typeof current === "object" && depth < 4; depth += 1) {
    if (visited.has(current)) break;
    visited.add(current);
    if (typeof current.code === "string" && TRANSIENT_DATABASE_ERROR_CODES.has(current.code)) return current.code;
    current = current.cause;
  }
  return null;
}

function classifyRequestError(error) {
  const explicitStatus = Number(error?.status);
  if (Number.isInteger(explicitStatus) && explicitStatus >= 400 && explicitStatus <= 599) {
    return {
      status: explicitStatus,
      code: error?.code || "NODE_API_ERROR",
      message: error instanceof Error ? error.message : "Request failed",
      retryAfter: error?.retryAfter,
    };
  }

  if (transientDatabaseErrorCode(error)) {
    return {
      status: 503,
      code: "DATABASE_TEMPORARILY_UNAVAILABLE",
      message: "The database is temporarily unavailable. Please retry shortly.",
      retryAfter: TRANSIENT_DATABASE_RETRY_AFTER_SECONDS,
    };
  }

  return {
    status: 400,
    code: error?.code || "NODE_API_ERROR",
    message: error instanceof Error ? error.message : "Request failed",
    retryAfter: error?.retryAfter,
  };
}

export const apiErrorInternals = { classifyRequestError, transientDatabaseErrorCode };

const SARKARI_SITE_ORIGINS = new Set([
  "https://sarkari.dekhocampus.com",
  "https://sarkari-dekhocampus.pages.dev",
]);

function normalizedOrigin(value) {
  try { return new URL(String(value || "")).origin; } catch { return ""; }
}

function siteScopeForRequest(request) {
  return SARKARI_SITE_ORIGINS.has(normalizedOrigin(request.headers.get("origin"))) ? "sarkari" : "dekhocampus";
}

function enforcePublicArticlePolicy(request) {
  const url = new URL(request.url);
  const requestedScope = String(url.searchParams.get("site_scope") || "").match(/^eq\.(dekhocampus|sarkari)$/)?.[1];
  url.searchParams.set("site_scope", `eq.${requestedScope || siteScopeForRequest(request)}`);
  url.searchParams.set("status", "eq.Published");
  url.searchParams.set("is_active", "eq.true");
  return new Request(url, request);
}

const allowedOrigins = String(process.env.CORS_ORIGIN || "http://localhost:5173,http://127.0.0.1:5173,http://localhost:8080,http://127.0.0.1:8080,https://dekhocampus-aws-candidate.pages.dev,https://dekhocampus.com,https://www.dekhocampus.com,https://sarkari-dekhocampus.pages.dev,https://sarkari.dekhocampus.com")
  .split(",").map((value) => value.trim()).filter(Boolean);

function corsHeaders(request) {
  const origin = request.headers.get("origin");
  const requestOrigin = new URL(request.url).origin;
  const allowedOrigin = origin && (allowedOrigins.includes(origin) || origin === requestOrigin) ? origin : allowedOrigins[0] || "null";
  return {
    "access-control-allow-origin": allowedOrigin,
    "access-control-allow-headers": "accept, accept-profile, authorization, apikey, cache-control, content-profile, content-type, prefer, range, range-unit, x-client-info, x-request-id, x-upsert",
    "access-control-expose-headers": "accept-ranges, content-length, content-range, range-unit, retry-after, x-request-id",
    "access-control-allow-methods": "GET,HEAD,POST,PUT,PATCH,DELETE,OPTIONS",
    vary: "Origin",
  };
}

function json(status, body, requestId, request, extraHeaders = {}) {
  const headers = { ...corsHeaders(request), ...extraHeaders, "x-request-id": requestId };
  if (body !== null && body !== undefined) headers["content-type"] = "application/json";
  const responseBody = body === null || body === undefined || request.method === "HEAD"
    ? null
    : JSON.stringify(body);
  return new Response(responseBody, { status, headers });
}

function bearerToken(request) {
  const value = request.headers.get("authorization") || "";
  return value.toLowerCase().startsWith("bearer ") ? value.slice(7).trim() : "";
}

async function resolveIdentity(request) {
  return resolveNativeIdentity(request);
}

async function isAdmin(userId) {
  const rows = await prisma.$queryRawUnsafe("SELECT 1 FROM `user_roles` WHERE `user_id` = ? AND `role` = 'admin' LIMIT 1", userId);
  return rows.length > 0;
}

export async function authorizeRest(table, request) {
  if (["GET", "HEAD"].includes(request.method) && publicReadTables.has(table)) {
    const identity = bearerToken(request) ? await resolveIdentity(request) : null;
    if (identity && await isAdmin(identity.id)) return { request, actorUserId: identity.id };
    if (identity && table === "articles") {
      const editorialRoles = await prisma.$queryRawUnsafe(
        "SELECT `role` FROM `user_roles` WHERE `user_id` = ? AND `role` IN ('content_head','manager','content','content_writer','article_writer')",
        identity.id,
      );
      if (editorialRoles.some((row) => !["content_writer", "article_writer"].includes(row.role))) return { request, actorUserId: identity.id };
      if (editorialRoles.some((row) => row.role === "article_writer")) {
        const url = new URL(request.url);
        url.searchParams.set("site_scope", "eq.dekhocampus");
        url.searchParams.set("created_by", `eq.${identity.id}`);
        return { request: new Request(url, request), actorUserId: identity.id };
      }
      if (editorialRoles.some((row) => row.role === "content_writer")) {
        const url = new URL(request.url);
        url.searchParams.set("site_scope", "eq.dekhocampus");
        return { request: new Request(url, request), actorUserId: identity.id };
      }
    }
    const publicRequest = table === "articles" ? enforcePublicArticlePolicy(request) : request;
    const safeSelection = publicReadSelections.get(table);
    if (!safeSelection) return { request: publicRequest, actorUserId: null, publicAccess: true };
    const url = new URL(publicRequest.url);
    let selection = safeSelection;
    if (table === "articles") {
      const requested = (url.searchParams.get("select") || "*").trim();
      if (requested !== "*") {
        const allowed = new Set(safeSelection.split(","));
        const fields = requested.split(",").map(field => field.trim()).filter(field => allowed.has(field));
        if (!fields.length) throw new HttpError(400, "INVALID_SELECTION", "No public article fields requested");
        selection = [...new Set(fields)].join(",");
      }
    }
    url.searchParams.set("select", selection);
    return { request: new Request(url, publicRequest), actorUserId: null, publicAccess: true };
  }
  if (publicWriteTables.has(table) && request.method === "POST") {
    const trackingIdentity = bearerToken(request) && ["intent_events", "user_events"].includes(table)
      ? await resolveIdentity(request)
      : null;
    return {
      request: await sanitizePublicWriteRequest(table, request),
      actorUserId: null,
      siteScope: siteScopeForRequest(request),
      trackingUserId: trackingIdentity?.id || null,
    };
  }

  const identity = await resolveIdentity(request);
  if (!identity) throw new HttpError(401, "AUTH_REQUIRED", "A valid user session is required");
  if (await isAdmin(identity.id)) return {
    request: await validateSiteScopeWriteRequest(table, request),
    actorUserId: null,
    siteScope: siteScopeForRequest(request),
    allowManualArticleTopicDuplicate: table === "articles",
    allowArticleFaqDelete: table === "articles",
  };
  const ownerColumn = ownedTables.get(table);
  if (request.method === "DELETE" && !ownerColumn) {
    const pages = new URL(request.url).searchParams.getAll("page");
    const roles = canContentHeadAccess(table, "delete") ? await prisma.$queryRawUnsafe(
      "SELECT 1 FROM `user_roles` WHERE `user_id` = ? AND `role` = 'content_head' LIMIT 1", identity.id,
    ) : [];
    if (!roles.length || pages.length !== 1 || !["eq.articles", "eq.sarkari_articles", "eq.colleges", "eq.courses", "eq.exams"].includes(pages[0])) {
      throw new HttpError(403, "ADMIN_REQUIRED", "Only an administrator can permanently delete website data; Content Head can delete FAQs on articles, colleges, courses and exams");
    }
    return { request, actorUserId: null };
  }

  if (["GET", "HEAD"].includes(request.method) && ["user_roles", "user_permissions"].includes(table)) {
    const url = new URL(request.url);
    url.searchParams.set("user_id", `eq.${identity.id}`);
    return { request: new Request(url, request), actorUserId: null };
  }

  const articleWriter = await prisma.$queryRawUnsafe(
    "SELECT `role` FROM `user_roles` WHERE `user_id` = ? AND `role` = 'article_writer' LIMIT 1", identity.id,
  );
  if (articleWriter.some(({ role }) => role === "article_writer")) {
    if (table !== "articles" || !["POST", "PATCH"].includes(request.method)) {
      throw new HttpError(403, "ARTICLE_WRITER_ACCESS_DENIED", "This account can write only its own articles");
    }
    if (String(request.headers.get("prefer") || "").includes("resolution=merge-duplicates")) {
      throw new HttpError(403, "ARTICLE_WRITER_UPSERT_DENIED", "Create or edit one article at a time");
    }
    const input = await request.clone().json().catch(() => null);
    if (!input || typeof input !== "object" || Array.isArray(input)) {
      throw new HttpError(400, "INVALID_ARTICLE_WRITER_INPUT", "Submit one article at a time");
    }
    if (input.site_scope && input.site_scope !== "dekhocampus") {
      throw new HttpError(403, "ARTICLE_WRITER_SITE_SCOPE", "This account is limited to DekhoCampus articles");
    }
    const url = new URL(request.url);
    if (request.method === "PATCH") {
      const id = url.searchParams.get("id")?.match(/^eq\.([a-f0-9-]{36})$/i)?.[1];
      const owned = id && await prisma.$queryRawUnsafe(
        "SELECT `status` FROM `articles` WHERE `id` = ? AND `created_by` = ? AND `site_scope` = 'dekhocampus' LIMIT 1",
        id, identity.id,
      );
      if (!owned?.length) throw new HttpError(403, "ARTICLE_WRITER_NOT_OWNER", "You can edit only articles created by your account");
      url.searchParams.set("id", `eq.${id}`);
      url.searchParams.set("created_by", `eq.${identity.id}`);
      url.searchParams.set("site_scope", "eq.dekhocampus");
    }
    const headers = new Headers(request.headers);
    headers.set("content-type", "application/json");
    const body = { ...input, created_by: identity.id, site_scope: "dekhocampus" };
    if (request.method === "POST") delete body.id;
    const scopedRequest = new Request(url, { method: request.method, headers, body: JSON.stringify(body) });
    return {
      request: scopedRequest, actorUserId: null,
      allowManualArticleTopicDuplicate: true,
      allowArticleFaqDelete: true,
    };
  }
  if (!ownerColumn) {
    const action = request.method === "POST"
      ? (String(request.headers.get("prefer") || "").includes("resolution=merge-duplicates") ? "edit" : "create")
      : request.method === "PATCH" ? "edit" : request.method === "DELETE" ? "delete" : "view";
    const editorialRoles = await prisma.$queryRawUnsafe(
      "SELECT `role` FROM `user_roles` WHERE `user_id` = ? AND `role` IN ('manager','content_head','content','content_writer')",
      identity.id,
    );
    if (editorialRoles.some((row) => row.role === "manager") && table === "articles" && ["view", "create", "edit"].includes(action)) {
      return {
        request: await validateSiteScopeWriteRequest(table, request),
        actorUserId: null,
        allowManualArticleTopicDuplicate: action !== "view",
      };
    }
    if (editorialRoles.some((row) => row.role === "content_head") && canContentHeadAccess(table, action)) {
      return {
        request: await validateSiteScopeWriteRequest(table, request),
        actorUserId: null,
        allowManualArticleTopicDuplicate: table === "articles" && action !== "view",
        allowArticleFaqDelete: table === "articles",
      };
    }
    if (editorialRoles.some((row) => row.role === "content") && canContentEditorAccess(table, action)) {
      return { request: await validateSiteScopeWriteRequest(table, request), actorUserId: identity.id, stageReview: action !== "view", forceDraft: action !== "view" };
    }
    if (editorialRoles.some((row) => row.role === "content_writer")) {
      if (table === "college_contacts" && ["view", "create", "edit"].includes(action)) {
        const permission = await prisma.$queryRawUnsafe(
          "SELECT 1 FROM `user_permissions` WHERE `user_id` = ? AND `resource` = 'colleges' AND `can_create` = 1 LIMIT 1",
          identity.id,
        );
        if (!permission.length) throw new HttpError(403, "WRITER_PERMISSION_MISSING", "College contact access is not enabled");
        return { request, actorUserId: null };
      }
      if (!canContentWriterAccess(table, action)) {
        throw new HttpError(403, "WRITER_ACCESS_DENIED", "Content writers can only read assigned content, create new records, and edit their own article drafts");
      }
      if (table === "articles" && siteScopeForRequest(request) !== "dekhocampus") {
        throw new HttpError(403, "WRITER_SITE_SCOPE", "This writer account is limited to DekhoCampus articles");
      }
      if (action === "view") {
        if (table !== "articles") return { request, actorUserId: null };
        const url = new URL(request.url);
        url.searchParams.set("site_scope", "eq.dekhocampus");
        return { request: new Request(url, request), actorUserId: null };
      }
      if (table === "articles") {
        const input = await request.clone().json().catch(() => ({}));
        const entries = Array.isArray(input) ? input : [input];
        if (entries.some((entry) => entry?.site_scope && entry.site_scope !== "dekhocampus")) {
          throw new HttpError(403, "WRITER_SITE_SCOPE", "This writer account is limited to DekhoCampus articles");
        }
      }
      const rows = await prisma.$queryRawUnsafe(
        "SELECT `can_publish` FROM `user_permissions` WHERE `user_id` = ? AND `resource` = ? AND `can_create` = 1 LIMIT 1",
        identity.id, table === "url_mappings" ? "articles" : table,
      );
      if (!rows.length) throw new HttpError(403, "WRITER_PERMISSION_MISSING", "Writer access has not been activated for this content type");
      const directPublish = Boolean(rows[0].can_publish);
      if (action === "edit") {
        const id = new URL(request.url).searchParams.get("id")?.match(/^eq\.([a-f0-9-]{36})$/i)?.[1];
        const owned = id && await prisma.$queryRawUnsafe(
          "SELECT 1 FROM `articles` WHERE `id` = ? AND `created_by` = ? AND `site_scope` = 'dekhocampus' AND `status` = 'Draft' LIMIT 1",
          id, identity.id,
        );
        if (!owned?.length) throw new HttpError(403, "WRITER_DRAFT_ONLY", "You can edit only your own article drafts");
      }
      let writerRequest = request;
      if (table === "url_mappings") {
        const input = await request.clone().json().catch(() => null);
        const row = createWriterShortLink(input, identity.id);
        const headers = new Headers(request.headers);
        headers.set("content-type", "application/json");
        writerRequest = new Request(request.url, { method: request.method, headers, body: JSON.stringify(row) });
      } else {
        const author = await ensureWriterAuthorProfile(prisma, identity.id);
        const input = await request.clone().json().catch(() => null);
        if (action === "edit" && (!input || typeof input !== "object" || Array.isArray(input))) {
          throw new HttpError(400, "INVALID_WRITER_ARTICLE", "Submit one article draft at a time");
        }
        const row = action === "edit"
          ? { ...input, author: author.name, author_id: author.id, created_by: identity.id }
          : stampWriterByline(table, input, author, identity.id);
        const headers = new Headers(request.headers);
        headers.set("content-type", "application/json");
        const writerUrl = new URL(request.url);
        if (action === "edit") {
          writerUrl.searchParams.set("created_by", `eq.${identity.id}`);
          writerUrl.searchParams.set("status", "eq.Draft");
          writerUrl.searchParams.set("site_scope", "eq.dekhocampus");
        }
        writerRequest = new Request(writerUrl, { method: request.method, headers, body: JSON.stringify(row) });
      }
      const saveDraft = table === "articles" && action !== "view" && (await writerRequest.clone().json()).status === "Draft";
      return {
        request: await validateSiteScopeWriteRequest(table, writerRequest),
        actorUserId: directPublish || saveDraft ? null : identity.id,
        stageReview: !directPublish && !saveDraft,
        forceDraft: false,
        publishOnApproval: !directPublish && !saveDraft,
      };
    }
    const permission = await prisma.$queryRawUnsafe(
      `SELECT \`can_publish\` FROM \`user_permissions\`
       WHERE \`user_id\` = ? AND (\`resource\` = ? OR \`module\` = ?)
         AND ((? = 'view' AND \`can_view\` = 1)
           OR (? = 'create' AND \`can_create\` = 1)
           OR (? = 'edit' AND \`can_edit\` = 1)
           OR (? = 'delete' AND \`can_delete\` = 1))
       LIMIT 1`,
      identity.id, table, table, action, action, action, action,
    );
    if (!permission.length) throw new HttpError(403, "PERMISSION_DENIED", `You do not have ${action} permission for ${table}`);
    const requiresReview = !Boolean(permission[0]?.can_publish);
    return {
      request: await validateSiteScopeWriteRequest(table, request),
      actorUserId: identity.id,
      stageReview: requiresReview,
      forceDraft: requiresReview,
      allowManualArticleTopicDuplicate: table === "articles" && action !== "view" && !requiresReview,
    };
  }
  if (request.method === "POST") {
    const input = await request.clone().json();
    const rows = Array.isArray(input) ? input : [input];
    if (rows.some((row) => row?.[ownerColumn] !== identity.id)) {
      throw new HttpError(403, "ROW_ACCESS_DENIED", `New ${table} rows must belong to the authenticated user`);
    }
    return { request, actorUserId: null };
  }
  const url = new URL(request.url);
  url.searchParams.set(ownerColumn, `eq.${identity.id}`);
  return { request: new Request(url, request), actorUserId: null };
}

async function authorizeRpc(name, request) {
  if (["search_directory_fast", "increment_url_clicks"].includes(name)) return;
  const identity = await resolveIdentity(request);
  if (!identity) throw new HttpError(401, "AUTH_REQUIRED", "A valid user session is required");
  if (await isAdmin(identity.id)) return;
  if (name === "intent_merge_visitor") {
    const body = await request.clone().json().catch(() => ({}));
    if (body._user_id === identity.id) return;
  }
  if (["has_role", "is_user_approved"].includes(name)) {
    const body = await request.clone().json().catch(() => ({}));
    if (body._user_id === identity.id) return;
  }
  throw new HttpError(403, "RPC_ACCESS_DENIED", "This operation requires administrator access");
}

async function bootstrapPayload(section) {
  const rows = async (table, where = "") => prisma.$queryRawUnsafe(`SELECT * FROM \`${table}\` ${where}`);
  const loaders = {
    hero_banners: () => rows("hero_banners", "WHERE `is_active` = 1 ORDER BY `display_order` ASC"),
    hero_settings: () => rows("hero_settings", "LIMIT 1").then(rows => rows[0] || null),
    featured_colleges: () => rows("featured_colleges", `AS featured
      INNER JOIN (
        SELECT \`college_slug\`, MAX(\`updated_at\`) AS \`latest_updated_at\`
          FROM \`featured_colleges\`
         GROUP BY \`college_slug\`
      ) AS latest
        ON latest.\`college_slug\` = featured.\`college_slug\`
       AND latest.\`latest_updated_at\` = featured.\`updated_at\`
      WHERE featured.\`is_active\` = 1
      ORDER BY featured.\`display_order\` ASC`),
    trusted_partners: () => prisma.$queryRawUnsafe(`
      SELECT partner.\`id\`,
             partner.\`college_slug\`,
             partner.\`name\`,
             COALESCE(
               NULLIF(TRIM(partner.\`logo_url\`), ''),
               NULLIF(TRIM(college.\`logo\`), ''),
               NULLIF(TRIM(college.\`image\`), ''),
               ''
             ) AS \`logo_url\`,
             partner.\`display_order\`,
             partner.\`is_active\`,
             partner.\`created_at\`,
             partner.\`updated_at\`
        FROM \`trusted_partners\` AS partner
        LEFT JOIN \`colleges\` AS college
          ON college.\`slug\` = partner.\`college_slug\`
       WHERE partner.\`is_active\` = 1
       ORDER BY partner.\`display_order\` ASC
    `),
    lead_form_settings: () => rows("lead_form_settings", "LIMIT 1").then(rows => rows[0] || null),
    feature_toggles: () => rows("feature_toggles"),
    ads: () => rows("ads", "WHERE `is_active` = 1"),
    site_integrations: () => rows("site_integrations", "WHERE `enabled` = 1").then(rows => rows.map(({ key, value, enabled }) => ({ key, value, enabled: Boolean(enabled) }))),
  };
  const keys = section === null ? Object.keys(loaders) : [section];
  if (section !== null && !Object.hasOwn(loaders, section)) throw new HttpError(400, "INVALID_SECTION", "Unknown homepage section");
  return Object.fromEntries(await Promise.all(keys.map(async key => [key, await loaders[key]()])));
}

async function linkSavedLeadIntent(input, leadId, siteScope) {
  if (!input.intent_visitor_id && !input.intent_session_id) return undefined;
  try {
    await linkIntentActivityToLead({
      leadId,
      visitorId: input.intent_visitor_id,
      sessionId: input.intent_session_id,
      siteScope,
    });
    return true;
  } catch (error) {
    console.warn("Saved lead intent linkage was rejected", error?.code || error?.message || error);
    return false;
  }
}

async function saveLead(request) {
  const siteScope = siteScopeForRequest(request);
  const input = await readRateLimitedPublicJson(request, "save-lead", SAVE_LEAD_MAX_BYTES);
  const phone = String(input.phone || "").replace(/\D/g, "").slice(-10);
  const email = String(input.email || "").trim().toLowerCase();
  if (!input.name || !email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !/^[6-9]\d{9}$/.test(phone)) {
    throw new HttpError(400, "INVALID_LEAD", "Name, email and a valid 10-digit Indian mobile number are required");
  }
  const phase = input.phase === "identity" ? "identity" : "complete";
  const otpVerified = Boolean(input.otp_verified)
    && verifyLeadOtpProof(input.otp_verification_token, `+91${phone}`);
  const hasConsentAccepted = Object.hasOwn(input, "consent_terms_accepted");
  const hasConsentText = Object.hasOwn(input, "consent_text");
  const consentAccepted = input.consent_terms_accepted === true;
  const consentText = input.consent_text === null || input.consent_text === undefined
    ? null
    : String(input.consent_text).slice(0, 20_000);
  if (siteScope === "sarkari" && ((!input.lead_id && !consentAccepted) || (hasConsentAccepted && !consentAccepted))) {
    throw new HttpError(400, "CONSENT_REQUIRED", "Accept the Privacy Policy and Terms before requesting Sarkari updates");
  }
  const consentAt = consentAccepted ? new Date() : null;
  const consentUpdate = {
    ...(hasConsentAccepted ? { consent_terms_accepted: consentAccepted, consent_at: consentAt } : {}),
    ...(hasConsentText ? { consent_text: consentText } : {}),
  };
  const utm = Object.fromEntries(
    ["utm_source", "utm_medium", "utm_campaign"]
      .filter((key) => typeof input[key] === "string" && input[key].trim())
      .map((key) => [key, input[key].trim().slice(0, 160)]),
  );
  if (input.lead_id) {
    const leadId = String(input.lead_id);
    const result = await prisma.$transaction(async (tx) => {
      const updated = await tx.leads.updateMany({
        where: { id: leadId, phone, site_scope: siteScope, OR: [{ source_category: null }, { source_category: { not: LP_SOURCE } }] },
        data: {
        ...(otpVerified ? { otp_verified: true } : {}),
        current_situation: input.current_situation ? String(input.current_situation) : null,
        city: input.city ? String(input.city).slice(0, 250) : null,
        state: input.state ? String(input.state).slice(0, 250) : null,
        interested_college_slug: input.interested_college_slug ? String(input.interested_college_slug) : null,
        interested_course_slug: input.interested_course_slug ? String(input.interested_course_slug) : null,
        interested_exam_slug: input.interested_exam_slug ? String(input.interested_exam_slug) : null,
        program_mode: input.program_mode ? String(input.program_mode) : "unknown",
        status: "new",
        updated_at: new Date(),
        ...utm,
        ...consentUpdate,
        },
      });
      if (updated.count && siteScope === "dekhocampus") await enqueueLeadAutomation(tx, leadId);
      return updated;
    });
    if (!result.count) throw new HttpError(404, "LEAD_NOT_FOUND", "The saved lead could not be updated");
    // Intent enrichment is best-effort; the committed lead must not wait for analytics scans.
    setImmediate(() => void linkSavedLeadIntent(input, leadId, siteScope));
    if (siteScope === "dekhocampus") wakeLeadOutboxWorker();
    return { success: true, lead_id: leadId, phase: "complete", site_scope: siteScope };
  }
  const existingCount = await prisma.leads.count({ where: { site_scope: siteScope, OR: [{ phone }, { email }] } });
  const lead = await prisma.$transaction(async (tx) => {
    const created = await tx.leads.create({
      data: {
      id: randomUUID(),
      site_scope: siteScope,
      name: String(input.name).slice(0, 250),
      email: email.slice(0, 320),
      phone,
      city: phase === "complete" && input.city ? String(input.city).slice(0, 250) : null,
      state: phase === "complete" && input.state ? String(input.state).slice(0, 250) : null,
      current_situation: phase === "complete" && input.current_situation ? String(input.current_situation) : null,
      initial_query: input.initial_query ? String(input.initial_query) : null,
      source: input.source ? String(input.source) : "website",
      ...utm,
      cta: input.cta ? String(input.cta) : null,
      page_url: input.page_url ? String(input.page_url) : null,
      interested_college_slug: phase === "complete" && input.interested_college_slug ? String(input.interested_college_slug) : null,
      interested_course_slug: phase === "complete" && input.interested_course_slug ? String(input.interested_course_slug) : null,
      interested_exam_slug: phase === "complete" && input.interested_exam_slug ? String(input.interested_exam_slug) : null,
      otp_verified: otpVerified,
      program_mode: phase === "complete" && input.program_mode ? String(input.program_mode) : "unknown",
      device_type: input.device_type ? String(input.device_type) : null,
      source_category: input.source_category ? String(input.source_category) : null,
      status: "new",
      consent_terms_accepted: consentAccepted,
      consent_text: consentText,
      consent_at: consentAt,
      },
    });
    if (siteScope === "dekhocampus") await enqueueLeadAutomation(tx, created.id);
    return created;
  });
  setImmediate(() => void linkSavedLeadIntent(input, lead.id, siteScope));
  if (siteScope === "dekhocampus") wakeLeadOutboxWorker();
  return { success: true, lead_id: lead.id, phase, existing_count: existingCount, site_scope: siteScope };
}

async function sharedTargetRoadmap(request) {
  const body = await request.json().catch(() => ({}));
  const token = String(body.token || "").trim();
  if (!/^[A-Za-z0-9_-]{12,128}$/.test(token)) throw new HttpError(400, "INVALID_SHARE_TOKEN", "A valid roadmap share token is required");
  const rows = await prisma.$queryRawUnsafe(
    `SELECT \`target_college\`, \`target_course\`, \`class_level\`, \`stream\`, \`board\`,
            \`current_percent\`, \`state\`, \`hours_per_day\`, \`weaknesses\`, \`roadmap\`, \`share_token\`
       FROM \`target_roadmaps\` WHERE \`share_token\` = ? LIMIT 1`,
    token,
  );
  if (!rows.length) throw new HttpError(404, "ROADMAP_NOT_FOUND", "This shared roadmap is unavailable");
  const row = rows[0];
  if (typeof row.roadmap === "string") {
    try { row.roadmap = JSON.parse(row.roadmap); } catch { row.roadmap = null; }
  }
  return row;
}

async function handleLeadAutomation(request) {
  const body = await request.json().catch(() => ({}));
  if (body.dry_run !== false) return previewLeadAutomation(body.lead || {});
  const leadId = String(body.lead_id || body.lead?.id || "").trim();
  if (!leadId) throw new HttpError(400, "SAVED_LEAD_REQUIRED", "Choose a saved lead before making a real partner push");
  return dispatchLead(leadId);
}

export async function handleRequest(request) {
  const requestId = request.headers.get("x-request-id") || randomUUID();
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: { ...corsHeaders(request), "x-request-id": requestId } });
  const url = new URL(request.url);
  const entityPage = await serveEntityPage(request, { prismaClient: prisma });
  if (entityPage) return entityPage;
  if (url.pathname === "/health/live") {
    return json(200, { ok: true, backend: "node", requestId }, requestId, request);
  }
  if (url.pathname === "/health" || url.pathname === "/v1/status") {
    try {
      await prisma.$queryRawUnsafe("SELECT 1");
      return json(200, {
        ok: true,
        backend: "node",
        database: "mysql",
        orm: "prisma",
        storage: storageConfig().provider,
        requestId,
      }, requestId, request);
    } catch (error) {
      console.error(`[${requestId}] health check failed`, error);
      return json(503, { ok: false, backend: "node", database: "unavailable", requestId }, requestId, request);
    }
  }

  try {
    await auditImpersonatedWrite(request);
    if (url.pathname === "/v1/functions/sarkari-home-feed") {
      if (!["GET", "HEAD"].includes(request.method)) {
        return json(405, { code: "METHOD_NOT_ALLOWED", message: "Use GET or HEAD for the Sarkari homepage feed", requestId }, requestId, request, {
          allow: "GET, HEAD, OPTIONS",
          "cache-control": "no-store",
          "x-content-type-options": "nosniff",
        });
      }
      try {
        // server.mjs overwrites this internal header from the trusted socket /
        // reverse-proxy IP, so credentials, cookies, and URL variants cannot
        // manufacture independent origin-read buckets.
        consumeSarkariHomeFeedReadLimit(request.headers.get("x-dc-client-ip"));
        if (url.search || request.url.endsWith("?")) {
          return json(400, {
            code: "SARKARI_HOME_FEED_QUERY_NOT_ALLOWED",
            message: "The Sarkari homepage feed does not accept query parameters.",
            requestId,
          }, requestId, request, {
            "cache-control": "no-store",
            "x-content-type-options": "nosniff",
          });
        }
        return json(200, await loadSarkariHomeFeed(), requestId, request, {
          "cache-control": "public, max-age=60, s-maxage=300, stale-while-revalidate=600",
          "x-content-type-options": "nosniff",
        });
      } catch (error) {
        const rateLimited = error?.code === "SARKARI_HOME_FEED_RATE_LIMIT" && error?.status === 429;
        if (rateLimited) {
          return json(429, {
            code: "SARKARI_HOME_FEED_RATE_LIMIT",
            message: "Too many Sarkari homepage feed requests. Please retry shortly.",
            requestId,
          }, requestId, request, {
            "cache-control": "no-store",
            "retry-after": String(error.retryAfter || 1),
            "x-content-type-options": "nosniff",
          });
        }
        console.error(`[${requestId}] Sarkari homepage feed failed`, error);
        if (transientDatabaseErrorCode(error)) {
          return json(503, {
            code: "DATABASE_TEMPORARILY_UNAVAILABLE",
            message: "The database is temporarily unavailable. Please retry shortly.",
            requestId,
          }, requestId, request, {
            "cache-control": "no-store",
            "retry-after": String(TRANSIENT_DATABASE_RETRY_AFTER_SECONDS),
            "x-content-type-options": "nosniff",
          });
        }
        return json(500, {
          code: "SARKARI_HOME_FEED_FAILED",
          message: "The Sarkari homepage feed is temporarily unavailable.",
          requestId,
        }, requestId, request, {
          "cache-control": "no-store",
          "x-content-type-options": "nosniff",
        });
      }
    }
    const sitemapResponse = await readPublishedSitemap(request);
    if (sitemapResponse) return sitemapResponse;
    const authResult = await handleAuth(request);
    if (authResult) return json(authResult.status, authResult.body, requestId, request, { "cache-control": "private, no-store" });
    const storageResult = await handleStorage(request);
    if (storageResult instanceof Response) {
      const headers = new Headers(storageResult.headers);
      Object.entries(corsHeaders(request)).forEach(([key, value]) => headers.set(key, value));
      headers.set("x-request-id", requestId);
      return new Response(storageResult.body, { status: storageResult.status, headers });
    }
    if (storageResult) return json(storageResult.status, storageResult.body, requestId, request);
    const rpcMatch = url.pathname.match(/^\/v1\/rest\/rpc\/([A-Za-z0-9_-]+)$/);
    if (rpcMatch) {
      await authorizeRpc(rpcMatch[1], request);
      const result = await handleRpc(rpcMatch[1], request);
      return json(result.status, result.body, requestId, request, result.headers);
    }
    const restMatch = url.pathname.match(/^\/v1\/rest\/([A-Za-z0-9_]+)$/);
    if (restMatch) {
      const table = restMatch[1];
      const authorization = await authorizeRest(table, request);
      // Opt into the existing admin approval queue only after normal edit/create
      // authorisation. This never grants publish permission or changes writer policy.
      if (table === "articles" && ["POST", "PATCH"].includes(request.method)) {
        const payload = await authorization.request.clone().json().catch(() => null);
        if (!Array.isArray(payload) && payload?._request_human_review === true) {
          const identity = await resolveIdentity(request);
          if (!identity) throw new HttpError(401, "AUTH_REQUIRED", "A valid user session is required");
          authorization.actorUserId = identity.id;
          authorization.stageReview = true;
        }
      }
      const articleWriteRequest = table === "articles" ? authorization.request.clone() : null;
      const result = await publicContentCache.read(table, authorization.request, authorization,
        () => handleRest(table, authorization.request, authorization));
      await queuePublishedArticleWrite(articleWriteRequest, result);
      const publicArticleCache = authorization.publicAccess && table === "articles" && result.status < 400
        ? { "cache-control": "public, max-age=60, s-maxage=300, stale-while-revalidate=600" }
        : {};
      return json(result.status, result.body, requestId, request, { ...result.headers, ...publicArticleCache });
    }
    const functionMatch = url.pathname.match(/^\/v1\/functions\/([A-Za-z0-9_-]+)$/);
    if (functionMatch) {
      if (functionMatch[1] === "internal-ad-event") {
        if (request.method !== "POST") throw new HttpError(405, "METHOD_NOT_ALLOWED", "Use POST to record an ad event");
        await recordInternalAdEvent(await readRateLimitedPublicJson(request, "internal_ad_events", 1024));
        return json(204, null, requestId, request);
      }
      if (functionMatch[1] === "internal-ad-stats" && request.method === "GET") {
        const identity = await resolveIdentity(request);
        if (!identity || !(await isAdmin(identity.id))) throw new HttpError(403, "ADMIN_REQUIRED", "Administrator access is required");
        return json(200, await internalAdStats(), requestId, request, { "cache-control": "private, no-store" });
      }
      if (functionMatch[1] === "ai-counselor") {
        if (request.method !== "POST") throw new HttpError(405, "METHOD_NOT_ALLOWED", "Use POST for Diya AI");
        const input = await readRateLimitedPublicJson(request, "ai-counselor", 32 * 1024);
        const answer = await generateCounselorReply(input);
        return new Response(counselorSse(answer), {
          headers: { ...corsHeaders(request), "content-type": "text/event-stream; charset=utf-8", "cache-control": "no-store", "x-content-type-options": "nosniff", "x-request-id": requestId },
        });
      }
      if (functionMatch[1] === "send-otp") return json(200, await sendPhoneOtp(request), requestId, request);
      if (functionMatch[1] === "study-bundle-download") {
        if (request.method !== "POST") throw new HttpError(405, "METHOD_NOT_ALLOWED", "Use POST to request the ZIP");
        const input = await readRateLimitedPublicJson(request, "save-lead", 4096);
        const phone = String(input.phone || "").replace(/\D/g, "").slice(-10);
        if (!/^[6-9]\d{9}$/.test(phone) || !verifyStudyBundleProof(input.study_bundle_token, `+91${phone}`)) {
          throw new HttpError(403, "OTP_REQUIRED", "Verify your mobile number with OTP to download the ZIP");
        }
        if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(input.resource_id || ""))) {
          throw new HttpError(404, "BUNDLE_NOT_FOUND", "This bundle is unavailable");
        }
        const resource = await prisma.study_resources.findUnique({ where: { id: String(input.resource_id || "") }, select: { resource_type: true, file_url: true, is_active: true } });
        if (!resource?.is_active || resource.resource_type !== "combined_10yr" || !resource.file_url) throw new HttpError(404, "BUNDLE_NOT_FOUND", "This bundle is unavailable");
        let path;
        try { path = decodeURIComponent(new URL(resource.file_url).pathname.match(/^\/storage\/v1\/object\/public\/study-material\/(.+\.zip)$/i)?.[1] || ""); } catch { /* Invalid or nonlocal bundle. */ }
        if (!path || path.split("/").includes("..")) throw new HttpError(404, "BUNDLE_NOT_FOUND", "This bundle is unavailable");
        const downloadUrl = await signStorageDownload("study-material", path, { expiresIn: 300, downloadName: path.split("/").at(-1) });
        return json(200, { download_url: downloadUrl }, requestId, request, { "cache-control": "private, no-store" });
      }
      if (functionMatch[1] === "phone-auth") return json(200, await verifyPhoneOtp(request), requestId, request);
      if (functionMatch[1] === "bootstrap") return json(200, await bootstrapPayload(url.searchParams.get("section")), requestId, request, { "cache-control": "public, max-age=30, stale-while-revalidate=60" });
      if (["jee-paper-bundle", "uceed-paper-bundle"].includes(functionMatch[1])) {
        if (request.method !== "POST") throw new HttpError(405, "METHOD_NOT_ALLOWED", "Use POST to request the ZIP");
        const input = await readRateLimitedPublicJson(request, "save-lead", 4096);
        const phone = String(input.phone || "").replace(/\D/g, "").slice(-10);
        if (!/^[6-9]\d{9}$/.test(phone) || !verifyLeadOtpProof(input.otp_verification_token, `+91${phone}`)) throw new HttpError(403, "OTP_REQUIRED", "Verify your mobile number with OTP to download the ZIP");
        const isUceed = functionMatch[1] === "uceed-paper-bundle";
        const path = isUceed ? UCEED_PAPERS_ZIP_PATH : JEE_PAPERS_ZIP_PATH;
        const downloadUrl = await signStorageDownload(isUceed ? "private-study-material" : "study-material", path, { expiresIn: 300, downloadName: path.split("/").at(-1) });
        return json(200, { download_url: downloadUrl }, requestId, request, { "cache-control": "private, no-store" });
      }
      if (functionMatch[1] === "lp-enquiry") {
        if (request.method !== "POST") throw new HttpError(405, "METHOD_NOT_ALLOWED", "Use POST for an admission enquiry");
        if (siteScopeForRequest(request) !== "dekhocampus") throw new HttpError(403, "SITE_SCOPE", "This enquiry belongs to DekhoCampus");
        if (!request.headers.get("content-type")?.toLowerCase().startsWith("application/json")) throw new HttpError(415, "CONTENT_TYPE", "Use application/json");
        const input = await readRateLimitedPublicJson(request, "save-lead", 8192);
        return json(200, await saveLpEnquiry(prisma, input), requestId, request, { "cache-control": "private, no-store" });
      }
      if (functionMatch[1] === "save-lead") return json(200, await saveLead(request), requestId, request);
      if (functionMatch[1] === "cat-experience") {
        return json(200, await handleCatExperience(request), requestId, request, { "cache-control": "private, no-store" });
      }
      if (functionMatch[1] === "shared-target-roadmap") return json(200, await sharedTargetRoadmap(request), requestId, request, { "cache-control": "public, max-age=60, stale-while-revalidate=300" });
      if (functionMatch[1] === "lp-dispatch-lead") {
        const identity = await resolveIdentity(request);
        if (!identity || !(await isAdmin(identity.id))) throw new HttpError(403, "ADMIN_REQUIRED", "Administrator access is required");
        return json(200, await handleLeadAutomation(request), requestId, request, { "cache-control": "private, no-store" });
      }
      if (functionMatch[1] === "integration-status") {
        const identity = await resolveIdentity(request);
        if (!identity || !(await isAdmin(identity.id))) throw new HttpError(403, "ADMIN_REQUIRED", "Administrator access is required");
        return json(200, await integrationStatus(), requestId, request, { "cache-control": "private, no-store" });
      }
      if (functionMatch[1] === "send-email") {
        const identity = await resolveIdentity(request);
        if (!identity || !(await isAdmin(identity.id))) throw new HttpError(403, "ADMIN_REQUIRED", "Administrator access is required");
        return json(200, await handleEmailAdmin(request, identity.id), requestId, request, { "cache-control": "private, no-store" });
      }
      if (functionMatch[1] === "admin-clarity-export") {
        const identity = await resolveIdentity(request);
        if (!identity || !(await isAdmin(identity.id))) throw new HttpError(403, "ADMIN_REQUIRED", "Administrator access is required");
        return json(200, await handleClarityExport(request), requestId, request, { "cache-control": "private, no-store" });
      }
      if (functionMatch[1] === "publish-sitemap") {
        const identity = await resolveIdentity(request);
        if (!identity || !(await isAdmin(identity.id))) throw new HttpError(403, "ADMIN_REQUIRED", "Administrator access is required");
        return json(200, await publishSitemap(request), requestId, request, { "cache-control": "private, no-store" });
      }
      if (functionMatch[1] === "content-reviews") {
        const identity = await resolveIdentity(request);
        if (!identity || !(await isAdmin(identity.id))) throw new HttpError(403, "ADMIN_REQUIRED", "Administrator access is required");
        const result = await handleContentReviews(request, identity.id);
        if (result.published_article_url) queueIndexNowUrls([result.published_article_url]);
        return json(200, result, requestId, request, { "cache-control": "private, no-store" });
      }
      if (functionMatch[1] === "writer-profile") {
        const identity = await resolveIdentity(request);
        if (!identity) throw new HttpError(401, "AUTH_REQUIRED", "A valid user session is required");
        const roles = await prisma.$queryRawUnsafe(
          "SELECT 1 FROM `user_roles` WHERE `user_id` = ? AND `role` = 'content_writer' LIMIT 1",
          identity.id,
        );
        if (!roles.length) throw new HttpError(403, "WRITER_ROLE_REQUIRED", "A content writer account is required");
        return json(200, await handleWriterProfile(request, identity.id, prisma), requestId, request, { "cache-control": "private, no-store" });
      }
      if (functionMatch[1] === "admin-users") {
        const identity = await resolveIdentity(request);
        if (!identity || !(await isAdmin(identity.id))) throw new HttpError(403, "ADMIN_REQUIRED", "Administrator access is required");
        return json(200, await handleAdminUsers(request, identity.id), requestId, request, { "cache-control": "private, no-store" });
      }
      if (functionMatch[1] === "admin-article-cover") {
        const authorization = request.headers.get("authorization");
        await authorizeRest("articles", new Request(request.url, { method: "POST", headers: { ...(authorization ? { authorization } : {}), "content-type": "application/json" }, body: "{}" }));
        return json(200, await handleArticleCover(request), requestId, request, { "cache-control": "private, no-store" });
      }
      if (functionMatch[1] === "article-translation-queue") {
        if (request.method !== "POST") throw new HttpError(405, "METHOD_NOT_ALLOWED", "Use POST to read the translation queue.");
        const identity = await resolveIdentity(request);
        if (!identity) throw new HttpError(401, "AUTH_REQUIRED", "A valid user session is required");
        const roles = await prisma.$queryRawUnsafe("SELECT role FROM user_roles WHERE user_id = ? AND role IN ('admin','manager','content_head','content','content_writer','article_writer')", identity.id);
        const permissions = roles.length ? [] : await prisma.$queryRawUnsafe("SELECT 1 FROM user_permissions WHERE user_id = ? AND (resource = 'articles' OR module = 'articles') AND (can_view = 1 OR can_create = 1) LIMIT 1", identity.id);
        if (!roles.length && !permissions.length) throw new HttpError(403, "PERMISSION_DENIED", "Article editor access is required");
        const access = { actorUserId: identity.id, restrictToOwnDrafts: !roles.some(({ role }) => ["admin", "manager", "content_head"].includes(role)), restrictToOwnArticles: roles.some(({ role }) => role === "article_writer") };
        const body = await request.json().catch(() => null);
        return json(200, await articleTranslationQueueStatus(prisma, body, access), requestId, request, { "cache-control": "private, no-store" });
      }
      if (functionMatch[1] === "admin-ai-usage-summary") {
        const identity = await resolveIdentity(request);
        if (!identity || !(await isAdmin(identity.id))) throw new HttpError(403, "ADMIN_REQUIRED", "Administrator access is required");
        return json(200, await aiUsageSummary(), requestId, request, { "cache-control": "private, no-store" });
      }
      if (["admin-blog-ai-settings", "admin-blog-studio", "admin-blog-agent", "admin-ai-generate"].includes(functionMatch[1])) {
        const identity = await resolveIdentity(request);
        if (!identity || !(await isAdmin(identity.id))) throw new HttpError(403, "ADMIN_REQUIRED", "Administrator access is required");
        const body = functionMatch[1] === "admin-blog-agent" ? await request.json().catch(() => ({})) : null;
        let result;
        if (functionMatch[1] === "admin-blog-agent" && !body.action) {
          const task = runBlogAgent(body);
          const early = await Promise.race([
            task.then((value) => ({ settled: true, value }), (error) => ({ settled: true, error })),
            new Promise((resolve) => setTimeout(() => resolve({ settled: false }), 1_500)),
          ]);
          if (early.settled && early.error) throw early.error;
          result = early.settled
            ? early.value
            : { accepted: true, message: "Blog agent started. Progress is available in the run history." };
          if (!early.settled) void task.catch((error) => console.error("Manual blog agent run failed", error));
        } else {
          result = functionMatch[1] === "admin-blog-ai-settings" ? await handleBlogAiSettings(request, identity.id)
            : functionMatch[1] === "admin-blog-studio" ? await handleBlogStudio(request, identity.id)
            : functionMatch[1] === "admin-blog-agent" ? await runBlogAgent(body)
            : await handleAiGenerate(request);
        }
        return json(200, result, requestId, request, { "cache-control": "private, no-store" });
      }
      if (functionMatch[1] === "admin-data-cleaner") {
        const identity = await resolveIdentity(request);
        if (!identity || !(await isAdmin(identity.id))) throw new HttpError(403, "ADMIN_REQUIRED", "Administrator access is required");
        return json(200, await handleDataCleaner(request, identity.id), requestId, request, { "cache-control": "private, no-store" });
      }
      if (["predict-lead-intent", "intent-export-csv", "summarize-user-session"].includes(functionMatch[1])) {
        const identity = await resolveIdentity(request);
        if (!identity || !(await isAdmin(identity.id))) throw new HttpError(403, "ADMIN_REQUIRED", "Administrator access is required");
        if (functionMatch[1] === "predict-lead-intent") {
          return json(200, await handlePredictLeadIntent(request), requestId, request, { "cache-control": "private, no-store" });
        }
        if (functionMatch[1] === "summarize-user-session") {
          return json(200, await handleSummarizeUserSession(request), requestId, request, { "cache-control": "private, no-store" });
        }
        const exportResponse = await handleIntentExport(request, identity.id);
        const headers = new Headers(exportResponse.headers);
        Object.entries(corsHeaders(request)).forEach(([key, value]) => headers.set(key, value));
        headers.set("x-request-id", requestId);
        return new Response(exportResponse.body, { status: exportResponse.status, headers });
      }
      return json(501, { code: "FUNCTION_NOT_MIGRATED", error: `Function ${functionMatch[1]} has no native Node handler` }, requestId, request);
    }
    return json(404, { error: "Route not found", requestId }, requestId, request);
  } catch (error) {
    const responseError = classifyRequestError(error);
    if (responseError.status >= 500 || !error?.status) console.error(`[${requestId}]`, error);
    const retryHeaders = responseError.retryAfter
      ? { "cache-control": "no-store", "retry-after": String(responseError.retryAfter) }
      : {};
    return json(responseError.status, { code: responseError.code, message: responseError.message, requestId }, requestId, request, retryHeaders);
  }
}
