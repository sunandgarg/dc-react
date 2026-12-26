import { searchFields, searchFilterSource } from "./entity-search-index.mjs";
import { assertArticlePublication } from "./article-publication-policy.mjs";
import { queueArticleTranslations } from "./article-translation-queue.mjs";
import { randomUUID } from "node:crypto";
import { prisma, quote, schemaMetadata, tableNames, jsonSafe } from "./db.mjs";
import { recordContentReviews } from "./content-review.mjs";
import { toPublicMediaUrls, toStoredMediaKeys } from "./media-values.mjs";
import { invalidateDirectorySearchCache, searchDirectory } from "./directory-search.mjs";
import { sanitizeCollegePublicContent } from "./college-content-sanitizer.mjs";
import { assertArticleTopicsAvailable, loadArticleCoverage, withArticleWriteLock, prepareStudioArticlePublication, commitStudioArticlePublication } from "./blog-ai.mjs";
import { mergeIntentVisitor, prepareIntentEvents, stampTrackingSiteScope, updateIntentScoresForEvents } from "./intent-intelligence.mjs";
import { normalizeArticleFaqs, saveArticleFaqs } from "./article-faqs.mjs";
import { normalizeArticleEntityLinks, replaceArticleEntityLinks, saveNewArticleEntityLinks } from "./article-entity-links.mjs";
import { publicContentCache } from "./public-content-cache.mjs";

const CONTROL_PARAMS = new Set(["select", "order", "limit", "offset", "on_conflict", "columns"]);
const SHORT_ID_STARTS = { colleges: 10001, courses: 20001, exams: 30001 };
const HOMEPAGE_EXPLORE_TABLES = new Set(["colleges", "courses", "exams"]);
const SITE_SCOPED_UPSERT_TABLES = new Set(["articles", "leads"]);
const ARTICLE_WRITE_BATCH_LIMIT = 50;

export function assertSiteScopedRowOwnership(table, row, existingRow) {
  if (!SITE_SCOPED_UPSERT_TABLES.has(table) || !existingRow) return;
  if (existingRow.site_scope === row.site_scope) return;
  const error = new Error("The supplied ID belongs to another site workspace");
  error.status = 409;
  error.code = "SITE_SCOPE_CONFLICT";
  throw error;
}

export function omitDerivedFields(table, input) {
  if (!["colleges", "articles"].includes(table) || !input || typeof input !== "object") return input;
  const row = { ...input };
  if (table === "colleges") delete row.courses_count;
  if (table === "articles") delete row.published_at;
  return row;
}

export function sanitizePublicWritePayload(table, input) {
  if (table === "articles" && input && (Object.hasOwn(input, "faqs") || Object.hasOwn(input, "entity_links"))) {
    return {
      ...input,
      ...(Object.hasOwn(input, "faqs") ? { faqs: normalizeArticleFaqs(input.faqs) } : {}),
      ...(Object.hasOwn(input, "entity_links") ? { entity_links: normalizeArticleEntityLinks(input.entity_links) } : {}),
    };
  }
  if (table !== "colleges" || !input || typeof input !== "object") return input;
  return sanitizeCollegePublicContent(input).row;
}

function stampHomepageExploreSelection(table, input) {
  if (!HOMEPAGE_EXPLORE_TABLES.has(table) || input?.show_in_explore_by_category === undefined) return input;
  return {
    ...input,
    explore_by_category_checked_at: input.show_in_explore_by_category ? new Date().toISOString() : null,
  };
}

function splitDepth(value, separator = ",") {
  const parts = [];
  let depth = 0;
  let quoted = false;
  let start = 0;
  for (let index = 0; index < value.length; index += 1) {
    const char = value[index];
    if (char === '"' && value[index - 1] !== "\\") quoted = !quoted;
    if (!quoted && ["(", "{"].includes(char)) depth += 1;
    if (!quoted && [")", "}"].includes(char)) depth -= 1;
    if (!quoted && depth === 0 && char === separator) {
      parts.push(value.slice(start, index));
      start = index + 1;
    }
  }
  parts.push(value.slice(start));
  return parts.map((part) => part.trim()).filter(Boolean);
}

function parseSelect(value = "*") {
  return splitDepth(value).map((token) => {
    const open = token.indexOf("(");
    if (open < 0) {
      const [alias, field] = token.includes(":") ? token.split(":", 2) : [null, token];
      return { kind: "field", alias, field: field.trim() };
    }
    const rawName = token.slice(0, open);
    const [alias, relationPart] = rawName.includes(":") ? rawName.split(":", 2) : [null, rawName];
    const relation = relationPart.split("!")[0];
    return { kind: "relation", alias, relation, fields: parseSelect(token.slice(open + 1, -1)) };
  });
}

function parseLiteral(value) {
  const raw = String(value ?? "");
  if (raw === "null") return null;
  if (raw === "true") return true;
  if (raw === "false") return false;
  if (/^-?\d+(\.\d+)?$/.test(raw)) return Number(raw);
  return raw.replace(/^"|"$/g, "").replaceAll('\\"', '"');
}

export function normalizeForDatabase(value, field) {
  if (value === null || value === undefined) return null;
  value = toStoredMediaKeys(value);
  if (field?.type === "Json") return typeof value === "string" ? value : JSON.stringify(value);
  if (field?.type === "Boolean") return value ? 1 : 0;
  if (field?.type === "BigInt") return String(value);
  if (field?.type === "DateTime") {
    if (field.nullable && String(value).trim() === "") return null;
    if (field.format === "date") return String(value).slice(0, 10);
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? value : date.toISOString().replace("T", " ").replace("Z", "");
  }
  return value;
}

export function applyDefaults(table, row) {
  const result = { ...row };
  for (const [name, field] of Object.entries(schemaMetadata[table].fields)) {
    if (result[name] !== undefined) continue;
    const normalizedDefault = String(field.default).toLowerCase();
    if (String(field.default).includes("gen_random_uuid")) result[name] = randomUUID();
    else if (normalizedDefault === "now()") result[name] = new Date().toISOString();
    else if (["current_date", "current_date()"].includes(normalizedDefault)) result[name] = new Date().toISOString().slice(0, 10);
    else if (field.default !== null) result[name] = field.default;
    else if (field.type === "Json" && !field.nullable) {
      result[name] = String(field.format).endsWith("[]") ? [] : {};
    }
  }
  return result;
}

export function forceDraftPayload(table, input) {
  const row = { ...input };
  const fields = schemaMetadata[table]?.fields || {};
  if (fields.is_active) row.is_active = false;
  if (fields.is_published) row.is_published = false;
  if (fields.published) row.published = false;
  if (fields.published_at) row.published_at = null;
  if (["articles", "colleges", "courses"].includes(table) && fields.status) row.status = "Draft";
  if (table === "exams" && fields.status && ["Applications Open", "Applications Closed"].includes(String(row.status || ""))) {
    row.status = "Upcoming";
  }
  return row;
}

export function publishReviewedWriterPayload(table, input) {
  const row = { ...input };
  const fields = schemaMetadata[table]?.fields || {};
  if (fields.is_active) row.is_active = true;
  if (fields.is_published) row.is_published = true;
  if (fields.published) row.published = true;
  if (["articles", "colleges", "courses"].includes(table) && fields.status) row.status = "Published";
  if (fields.published_at && !row.published_at) row.published_at = new Date().toISOString();
  return row;
}

export function nextShortIdValue(table, currentMax) {
  const start = SHORT_ID_STARTS[table];
  if (!start) return undefined;
  if (currentMax === null || currentMax === undefined) return start;
  return Math.max(start, Number(currentMax) + 1);
}

export function resolveConflictColumns(table, requestedColumns = "") {
  const explicit = String(requestedColumns)
    .split(",")
    .map((column) => column.trim())
    .filter((column) => schemaMetadata[table].fields[column]);
  return explicit.length ? explicit : schemaMetadata[table].primaryKeys;
}

export function assertAllowedArticleConflictColumns(table, conflictColumns, requestedColumns = "") {
  if (table !== "articles") return;
  const requested = String(requestedColumns).split(",").map((column) => column.trim()).filter(Boolean);
  const target = requested.length ? requested : conflictColumns;
  const matchesResolved = target.length === conflictColumns.length
    && target.every((column, index) => column === conflictColumns[index]);
  const allowed = matchesResolved && (target.length === 1 && target[0] === "id"
    || target.length === 2 && target[0] === "site_scope" && target[1] === "slug");
  if (allowed) return;
  const error = new Error("Article upserts require on_conflict=id or on_conflict=site_scope,slug");
  error.status = 400;
  error.code = "INVALID_ARTICLE_CONFLICT_TARGET";
  throw error;
}

export function upsertUpdateColumns(table, input, conflictColumns) {
  const allowed = schemaMetadata[table]?.fields || {};
  const primaryKeys = new Set(schemaMetadata[table]?.primaryKeys || []);
  const conflicts = new Set(conflictColumns);
  return Object.keys(input || {}).filter((column) =>
    allowed[column] && !primaryKeys.has(column) && !conflicts.has(column));
}

function isDuplicateKeyError(error) {
  const detail = `${error?.message || ""} ${error?.meta?.message || ""} ${error?.meta?.code || ""}`;
  return error?.code === "P2002" || /duplicate entry|\b1062\b/i.test(detail);
}

function canonicalArticleScope(value) {
  return value === "sarkari" ? "sarkari" : "dekhocampus";
}

function upsertLookupColumnSets(table, conflictColumns) {
  const sets = table === "articles"
    ? [["id"], ["site_scope", "slug"]]
    : [conflictColumns, schemaMetadata[table]?.primaryKeys || []];
  const seen = new Set();
  return sets.filter((columns) => {
    if (!columns.length) return false;
    const key = columns.join("\u0000");
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

async function findExactRow(table, row, columns, client, lock = false) {
  const allowed = schemaMetadata[table]?.fields || {};
  if (!columns.length || columns.some((column) => !allowed[column])) return null;
  const rawValues = columns.map((column) => row[column]);
  // A nullable unique key cannot identify the row MySQL will conflict with,
  // because MySQL permits multiple NULL values in a unique index.
  if (rawValues.some((value) => value === undefined || value === null)) return null;
  const values = rawValues.map((value, index) => normalizeForDatabase(value, allowed[columns[index]]));
  const where = columns.map((column) => `${quote(column)} = ?`).join(" AND ");
  const rows = await client.$queryRawUnsafe(
    `SELECT * FROM ${quote(table)} WHERE ${where} LIMIT 1${lock ? " FOR UPDATE" : ""}`,
    ...values,
  );
  return rows[0] || null;
}

function persistedRowKey(table, row) {
  if (row?.id !== undefined && row?.id !== null) return `id:${row.id}`;
  const primaryKeys = schemaMetadata[table]?.primaryKeys || [];
  return primaryKeys.map((column) => `${column}:${String(row?.[column])}`).join("|") || JSON.stringify(row);
}

/**
 * Resolve only rows addressed by the caller's exact upsert target (plus the
 * primary key). This supports article self-exclusion and prevents a malformed
 * target from silently moving a scoped record between workspaces.
 */
export async function findExistingUpsertRows(table, inputs, conflictColumns, client = prisma, { lock = false } = {}) {
  assertAllowedArticleConflictColumns(table, conflictColumns);
  const lookupSets = upsertLookupColumnSets(table, conflictColumns);
  const matchesByInput = [];
  for (const input of inputs) {
    const matches = new Map();
    const matchesByColumns = new Map();
    for (const columns of lookupSets) {
      const existing = await findExactRow(table, input, columns, client, lock);
      if (!existing) continue;
      assertSiteScopedRowOwnership(table, input, existing);
      matches.set(persistedRowKey(table, existing), existing);
      matchesByColumns.set(columns.join("\u0000"), existing);
    }
    if (matches.size > 1) {
      const error = new Error("The supplied upsert keys identify different existing rows");
      error.status = 409;
      error.code = "UPSERT_TARGET_CONFLICT";
      throw error;
    }
    if (table === "articles") {
      const targetKey = conflictColumns.join("\u0000");
      const target = matchesByColumns.get(targetKey) || null;
      const nonTarget = [...matchesByColumns.entries()].find(([key]) => key !== targetKey)?.[1] || null;
      if (!target && nonTarget) {
        const error = new Error("The article conflicts with a unique key outside the declared upsert target");
        error.status = 409;
        error.code = "ARTICLE_NON_TARGET_UNIQUE_CONFLICT";
        throw error;
      }
      matchesByInput.push(target ? [target] : []);
    } else {
      matchesByInput.push([...matches.values()]);
    }
  }
  return matchesByInput;
}

/**
 * Run the strict topic gate without collapsing a mixed-site batch onto its
 * first row. Exact upsert targets are excluded per candidate, never globally.
 */
export async function assertArticleBatchTopicsAvailable(candidates, {
  client = prisma,
  excludeIdsByCandidate = [],
} = {}) {
  const originals = candidates.map((candidate, index) => ({ candidate, ids: excludeIdsByCandidate[index] || [] })).filter(({ candidate }) => !candidate.english_article_id);
  candidates = originals.map(({ candidate }) => candidate);
  excludeIdsByCandidate = originals.map(({ ids }) => ids);
  if (!candidates.length) return true;

  // Check candidates against one another first, partitioned by their own
  // site_scope inside the canonical strict gate.
  await assertArticleTopicsAvailable(candidates, {
    client: { articles: { findMany: async () => [] } },
  });

  const coverageByScope = new Map();
  for (const candidate of candidates) {
    const scope = canonicalArticleScope(candidate?.site_scope);
    if (!coverageByScope.has(scope)) {
      coverageByScope.set(scope, await loadArticleCoverage(scope, client));
    }
  }

  for (let index = 0; index < candidates.length; index += 1) {
    const candidate = candidates[index];
    const scope = canonicalArticleScope(candidate?.site_scope);
    const coverage = coverageByScope.get(scope) || [];
    await assertArticleTopicsAvailable([candidate], {
      client: { articles: { findMany: async () => coverage } },
      excludeIds: excludeIdsByCandidate[index] || [],
      siteScope: scope,
    });
  }
  return true;
}

export function shouldEnforceArticleTopicGate(table, context = {}) {
  return table === "articles" && context.allowManualArticleTopicDuplicate !== true;
}

export function assertArticleSiteScopeUnchanged(input, existingRows) {
  if (!Object.hasOwn(input || {}, "site_scope")) return;
  const requestedScope = input.site_scope;
  if (existingRows.some((row) => row.site_scope !== requestedScope)) {
    const error = new Error("An article cannot be moved between site workspaces");
    error.status = 409;
    error.code = "ARTICLE_SITE_SCOPE_IMMUTABLE";
    throw error;
  }
}

function explicitDatabaseFields(table, input) {
  const allowed = schemaMetadata[table]?.fields || {};
  return Object.fromEntries(Object.entries(input || {}).filter(([column]) => allowed[column]));
}

export function prepareStagedArticleUpsertReviews(explicitRows, stagedRows, existingByCandidate, conflictColumns = []) {
  const creates = [];
  const updatesBefore = [];
  const updatesAfter = [];
  const responseRows = [];
  const gateCandidates = [];
  const excludeIdsByCandidate = [];

  for (let index = 0; index < stagedRows.length; index += 1) {
    const existing = existingByCandidate[index]?.[0] || null;
    if (!existing) {
      creates.push(stagedRows[index]);
      responseRows.push(stagedRows[index]);
      gateCandidates.push(stagedRows[index]);
      excludeIdsByCandidate.push([]);
      continue;
    }
    const updateColumns = new Set(upsertUpdateColumns("articles", explicitRows[index], conflictColumns));
    const explicitUpdates = Object.fromEntries(Object.entries(explicitDatabaseFields("articles", explicitRows[index]))
      .filter(([column]) => updateColumns.has(column)));
    const after = { ...existing, ...explicitUpdates, id: existing.id, site_scope: existing.site_scope };
    if (Object.hasOwn(explicitRows[index], "faqs")) after.faqs = explicitRows[index].faqs;
    if (Object.hasOwn(explicitRows[index], "entity_links")) after.entity_links = explicitRows[index].entity_links;
    updatesBefore.push(existing);
    updatesAfter.push(after);
    responseRows.push(after);
    gateCandidates.push(after);
    excludeIdsByCandidate.push(existing.id ? [existing.id] : []);
  }

  return { creates, updatesBefore, updatesAfter, responseRows, gateCandidates, excludeIdsByCandidate };
}

export function decodeRow(table, row) {
  for (const [name, field] of Object.entries(schemaMetadata[table].fields)) {
    if (field.type === "Json" && typeof row[name] === "string") {
      try { row[name] = JSON.parse(row[name]); } catch { /* retain legacy non-JSON text */ }
    }
    if (field.type === "Decimal" && row[name] !== null && row[name] !== undefined) {
      row[name] = typeof row[name]?.toNumber === "function" ? row[name].toNumber() : Number(row[name]);
    }
    if (field.type === "Boolean" && row[name] !== null && row[name] !== undefined) {
      row[name] = row[name] === true || row[name] === 1;
    }
  }
  return toPublicMediaUrls(toStoredMediaKeys(row));
}

function columnFor(table, rawColumn) {
  const column = rawColumn.split(".").at(-1);
  if (!schemaMetadata[table]?.fields[column]) throw new Error(`Unknown column ${table}.${column}`);
  return column;
}

function filterSql(table, rawColumn, expression, params, searchIndex = false) {
  const column = columnFor(table, rawColumn);
  const field = schemaMetadata[table].fields[column];
  let value = String(expression);
  let negate = false;
  if (value.startsWith("not.")) {
    negate = true;
    value = value.slice(4);
  }
  const dot = value.indexOf(".");
  const operator = dot < 0 ? "eq" : value.slice(0, dot);
  const rawValue = dot < 0 ? value : value.slice(dot + 1);
  const sqlColumn = quote(column);
  const wrap = (sql) => negate ? `NOT (${sql})` : sql;

  if (operator === "is") {
    if (rawValue === "null") return wrap(`${sqlColumn} IS NULL`);
    params.push(rawValue === "true" ? 1 : 0);
    return wrap(`${sqlColumn} = ?`);
  }
  if (operator === "in") {
    const values = splitDepth(rawValue.replace(/^\(|\)$/g, "")).map(parseLiteral);
    if (!values.length) return negate ? "1=1" : "1=0";
    params.push(...values.map((item) => normalizeForDatabase(item, field)));
    return wrap(`${sqlColumn} IN (${values.map(() => "?").join(",")})`);
  }
  if (["like", "ilike"].includes(operator)) {
    params.push(rawValue.replaceAll("*", "%"));
    const comparison = operator === "ilike" ? `LOWER(${sqlColumn}) LIKE LOWER(?)` : `${sqlColumn} LIKE ?`;
    const source = searchIndex && !negate && searchFilterSource(table, column);
    return wrap(source ? `id IN (${source}${comparison})` : comparison);
  }
  if (["fts", "plfts", "phfts", "wfts"].includes(operator)) {
    params.push(`%${rawValue}%`);
    return wrap(`${sqlColumn} LIKE ?`);
  }
  if (["cs", "cd", "ov"].includes(operator)) {
    params.push(rawValue);
    const comparison = operator === "ov" ? `JSON_OVERLAPS(${sqlColumn}, ?)`
      : operator === "cd" ? `JSON_CONTAINS(?, ${sqlColumn})` : `JSON_CONTAINS(${sqlColumn}, ?)`;
    const source = searchIndex && !negate && searchFilterSource(table, column);
    return wrap(source ? `id IN (${source}${comparison})` : comparison);
  }
  const sqlOperator = { eq: "=", neq: "!=", gt: ">", gte: ">=", lt: "<", lte: "<=" }[operator];
  if (!sqlOperator) throw new Error(`Unsupported filter operator: ${operator}`);
  params.push(normalizeForDatabase(parseLiteral(rawValue), field));
  return wrap(`${sqlColumn} ${sqlOperator} ?`);
}

function booleanGroupSql(table, value, joiner, params, searchIndex = false) {
  const body = String(value).replace(/^\(|\)$/g, "");
  const clauses = splitDepth(body).map((clause) => {
    const first = clause.indexOf(".");
    if (first < 0) throw new Error(`Invalid ${joiner} filter`);
    return filterSql(table, clause.slice(0, first), clause.slice(first + 1), params, searchIndex);
  });
  return clauses.length ? `(${clauses.join(` ${joiner} `)})` : "1=1";
}

function buildWhere(table, url, params, searchIndex = false) {
  const clauses = [];
  for (const [key, value] of url.searchParams.entries()) {
    if (CONTROL_PARAMS.has(key)) continue;
    if (key === "or") clauses.push(booleanGroupSql(table, value, "OR", params, searchIndex));
    else if (key === "and") clauses.push(booleanGroupSql(table, value, "AND", params, searchIndex));
    else clauses.push(filterSql(table, key, value, params, searchIndex));
  }
  return clauses.length ? ` WHERE ${clauses.join(" AND ")}` : "";
}

function selectSql(table, nodes) {
  const fields = nodes.filter((node) => node.kind === "field");
  if (!fields.length || fields.some((node) => node.field === "*")) return "*";
  return fields.map((node) => {
    const field = columnFor(table, node.field);
    return node.alias ? `${quote(field)} AS ${quote(node.alias)}` : quote(field);
  }).join(",");
}

function relationSourceFields(table, nodes) {
  const fields = [];
  for (const node of nodes.filter((item) => item.kind === "relation" && tableNames.has(item.relation))) {
    const outbound = Object.entries(schemaMetadata[table].fields).find(([, field]) => field.foreignKey?.[0] === node.relation);
    const inbound = Object.entries(schemaMetadata[node.relation].fields).find(([, field]) => field.foreignKey?.[0] === table);
    if (outbound) fields.push(outbound[0]);
    else if (inbound) fields.push(inbound[1].foreignKey[1]);
  }
  return [...new Set(fields)];
}

function orderSql(table, value) {
  if (!value) return "";
  const items = splitDepth(value).flatMap((item) => {
    const [field, direction = "asc"] = item.split(".");
    if (field.includes("(") || !schemaMetadata[table].fields[field]) return [];
    return [`${quote(field)} ${direction.toLowerCase() === "desc" ? "DESC" : "ASC"}`];
  });
  return items.length ? ` ORDER BY ${items.join(",")}` : "";
}

async function hydrateRelations(table, rows, nodes) {
  const relationNodes = nodes.filter((node) => node.kind === "relation" && tableNames.has(node.relation));
  for (const node of relationNodes) {
    const related = node.relation;
    const outputName = node.alias || related;
    const outbound = Object.entries(schemaMetadata[table].fields).find(([, field]) => field.foreignKey?.[0] === related);
    const inbound = Object.entries(schemaMetadata[related].fields).find(([, field]) => field.foreignKey?.[0] === table);
    if (outbound) {
      const [foreignField, field] = outbound;
      const targetField = field.foreignKey[1];
      const values = [...new Set(rows.map((row) => row[foreignField]).filter((value) => value !== null && value !== undefined))];
      if (!values.length) { rows.forEach((row) => { row[outputName] = null; }); continue; }
      const params = [...values];
      const relatedRows = await prisma.$queryRawUnsafe(`SELECT ${selectSql(related, node.fields)}, ${quote(targetField)} AS ${quote("__relation_key")} FROM ${quote(related)} WHERE ${quote(targetField)} IN (${values.map(() => "?").join(",")})`, ...params);
      const byKey = new Map(relatedRows.map((row) => {
        const key = String(row.__relation_key);
        delete row.__relation_key;
        return [key, decodeRow(related, row)];
      }));
      rows.forEach((row) => { row[outputName] = byKey.get(String(row[foreignField])) || null; });
    } else if (inbound) {
      const [foreignField, field] = inbound;
      const sourceField = field.foreignKey[1];
      const values = [...new Set(rows.map((row) => row[sourceField]).filter((value) => value !== null && value !== undefined))];
      if (!values.length) { rows.forEach((row) => { row[outputName] = []; }); continue; }
      const relatedRows = await prisma.$queryRawUnsafe(`SELECT ${selectSql(related, node.fields)}, ${quote(foreignField)} AS ${quote("__relation_key")} FROM ${quote(related)} WHERE ${quote(foreignField)} IN (${values.map(() => "?").join(",")})`, ...values);
      const groups = new Map();
      for (const relatedRow of relatedRows) {
        const key = String(relatedRow.__relation_key);
        delete relatedRow.__relation_key;
        groups.set(key, [...(groups.get(key) || []), decodeRow(related, relatedRow)]);
      }
      rows.forEach((row) => { row[outputName] = groups.get(String(row[sourceField])) || []; });
    } else {
      rows.forEach((row) => { row[outputName] = null; });
    }
  }
  return rows;
}

function responseHeaders(total, start, count) {
  const end = count ? start + count - 1 : start;
  return { "content-range": `${start}-${end}/${total === null ? "*" : total}`, "range-unit": "items" };
}

function representationBody(request, rows) {
  const safe = jsonSafe(rows);
  const wantsObject = String(request.headers.get("accept") || "").includes("application/vnd.pgrst.object");
  if (!wantsObject) return safe;
  if (safe.length !== 1) {
    const error = new Error(`JSON object requested, ${safe.length} rows returned`);
    error.code = "PGRST116";
    throw error;
  }
  return safe[0];
}

async function handleGet(table, request, url, context) {
  const nodes = parseSelect(url.searchParams.get("select") || "*");
  if (context.publicAccess && nodes.some((node) => node.kind === "relation")) {
    const error = new Error("Nested relation reads require an authenticated administrator");
    error.status = 403;
    error.code = "PUBLIC_RELATION_NOT_ALLOWED";
    throw error;
  }
  const requestedFields = new Set(nodes.filter((node) => node.kind === "field").map((node) => node.field));
  const selectingAll = requestedFields.has("*") || requestedFields.size === 0;
  const hiddenRelationFields = selectingAll ? [] : relationSourceFields(table, nodes).filter((field) => !requestedFields.has(field));
  const params = [];
  const nameFields = new Set(["id", ...(searchFields[table] || [])]);
  const nameFiltersOnly = [...url.searchParams.keys()].every(key =>
    CONTROL_PARAMS.has(key) || nameFields.has(key)) &&
    (url.searchParams.get("order") || "").split(",").every(order => !order || nameFields.has(order.split(".")[0]));
  const namesOnly = !!context.actorUserId && nameFiltersOnly && !selectingAll && !nodes.some(node => node.kind === "relation") &&
    [...requestedFields].every(field => field === "id" || searchFields[table]?.includes(field));
  let source = namesOnly && searchFields[table]
    ? `(SELECT * FROM entity_search_names WHERE entity_table='${table}') AS search_names`
    : quote(table);
  const jsonLookup = !namesOnly && [...url.searchParams].find(([field, expression]) =>
    searchFields[table]?.includes(field) && schemaMetadata[table].fields[field]?.type === "Json" && expression.startsWith("cs."));
  const orFilter = url.searchParams.get("or");
  const compactOr = !namesOnly && orFilter && splitDepth(orFilter.replace(/^\(|\)$/g, "")).every(clause =>
    searchFields[table]?.includes(clause.slice(0, clause.indexOf("."))));
  if (jsonLookup || compactOr) {
    let condition;
    if (compactOr) condition = booleanGroupSql(table, orFilter, "OR", params);
    else {
      const [field, expression] = jsonLookup;
      params.push(expression.slice(3));
      condition = `JSON_CONTAINS(${quote(field)}, ?)`;
    }
    // Materialize matches before sorting content rows; the priority index otherwise drives a full content scan.
    source = `(SELECT id AS matched_id FROM entity_search_names WHERE entity_table='${table}' AND ${condition} GROUP BY id) AS matched STRAIGHT_JOIN ${quote(table)} ON ${quote(table)}.id=matched.matched_id`;
  }
  const where = buildWhere(table, url, params, !namesOnly);
  const wantsCount = /(?:^|,)\s*count=(?:exact|planned|estimated)(?:,|$)/i.test(request.headers.get("prefer") || "");
  const total = wantsCount
    ? Number((await prisma.$queryRawUnsafe(`SELECT COUNT(*) AS total FROM ${source}${where}`, ...params))[0]?.total || 0)
    : null;
  const range = request.headers.get("range")?.split("-").map(Number);
  const offset = Number(url.searchParams.get("offset") ?? range?.[0] ?? 0);
  const requestedLimit = Number(url.searchParams.get("limit") ?? (range ? range[1] - range[0] + 1 : 1000));
  const limit = Math.max(0, Math.min(1000, Number.isFinite(requestedLimit) ? requestedLimit : 1000));
  const selection = [selectSql(table, nodes), ...hiddenRelationFields.map(quote)].join(",");
  const query = `SELECT ${selection} FROM ${source}${where}${orderSql(table, url.searchParams.get("order"))} LIMIT ${limit} OFFSET ${Math.max(0, offset)}`;
  let rows = request.method === "HEAD" ? [] : await prisma.$queryRawUnsafe(query, ...params);
  rows = rows.map((row) => decodeRow(table, row));
  if (table === "articles" && context.publicAccess) {
    const tagFields = new Set(["tags", ...nodes.filter((node) => node.kind === "field" && node.field === "tags").map((node) => node.alias || "tags")]);
    for (const row of rows) for (const key of tagFields) {
      let tags = row[key];
      if (typeof tags === "string") { try { tags = JSON.parse(tags); } catch { continue; } }
      if (Array.isArray(tags)) row[key] = tags.filter((tag) => tag !== "blog-studio");
    }
  }
  rows = await hydrateRelations(table, rows, nodes);
  rows.forEach((row) => hiddenRelationFields.forEach((field) => delete row[field]));
  const safe = jsonSafe(rows);
  const wantsObject = String(request.headers.get("accept") || "").includes("application/vnd.pgrst.object");
  if (wantsObject) {
    if (safe.length !== 1) return { status: 406, body: { code: "PGRST116", message: `JSON object requested, ${safe.length} rows returned` }, headers: responseHeaders(total, offset, safe.length) };
    return { status: 200, body: safe[0], headers: responseHeaders(total, offset, 1) };
  }
  return { status: 200, body: safe, headers: responseHeaders(total, offset, safe.length) };
}

async function executeArticleUpsert(input, row, conflictColumns, client) {
  const table = "articles";
  const allowed = schemaMetadata[table].fields;
  const columns = Object.keys(row).filter((column) => allowed[column]);
  const values = columns.map((column) => normalizeForDatabase(row[column], allowed[column]));
  const existing = (await findExistingUpsertRows(table, [row], conflictColumns, client))[0]?.[0] || null;

  if (existing) {
    const updates = upsertUpdateColumns(table, input, conflictColumns);
    if (updates.length) {
      try {
        await client.$executeRawUnsafe(
          `UPDATE ${quote(table)} SET ${updates.map((column) => `${quote(column)} = ?`).join(",")} WHERE \`id\` = ? AND \`site_scope\` = ?`,
          ...updates.map((column) => normalizeForDatabase(row[column], allowed[column])),
          existing.id,
          existing.site_scope,
        );
      } catch (error) {
        if (!isDuplicateKeyError(error)) throw error;
        // This re-resolution either identifies the conflicting non-target row
        // and throws a precise 409, or confirms an otherwise unknown unique
        // collision which is still returned as a deterministic conflict.
        await findExistingUpsertRows(table, [row], conflictColumns, client);
        const conflict = new Error("The article update conflicts with an existing unique key");
        conflict.status = 409;
        conflict.code = "ARTICLE_UNIQUE_CONFLICT";
        throw conflict;
      }
    }
  } else {
    try {
      await client.$executeRawUnsafe(
        `INSERT INTO ${quote(table)} (${columns.map(quote).join(",")}) VALUES (${columns.map(() => "?").join(",")})`,
        ...values,
      );
    } catch (error) {
      if (!isDuplicateKeyError(error)) throw error;
      const raced = (await findExistingUpsertRows(table, [row], conflictColumns, client))[0]?.[0] || null;
      const conflict = new Error(raced
        ? "The article upsert target changed during this request; retry with the persisted row"
        : "The article conflicts with an existing unique key");
      conflict.status = 409;
      conflict.code = raced ? "ARTICLE_UPSERT_RACE" : "ARTICLE_UNIQUE_CONFLICT";
      if (raced?.id) conflict.conflict_id = raced.id;
      throw conflict;
    }
  }

  const persisted = (await findExistingUpsertRows(table, [row], conflictColumns, client))[0]?.[0];
  if (!persisted) {
    const error = new Error("The persisted article changed during this request; retry the upsert");
    error.status = 409;
    error.code = "ARTICLE_UPSERT_RACE";
    throw error;
  }
  return decodeRow(table, persisted);
}

export async function insertRow(table, input, merge, conflictColumns, client = prisma, materializedRow = null) {
  const row = materializedRow || applyDefaults(table, input);
  const allowed = schemaMetadata[table].fields;
  const providedColumns = Object.keys(row).filter((column) => allowed[column]);
  if (merge && conflictColumns.length) {
    const rawConflictValues = conflictColumns.map((column) => row[column]);
    if (rawConflictValues.every((value) => value !== undefined)) {
      const conflictValues = rawConflictValues.map((value, index) => normalizeForDatabase(value, allowed[conflictColumns[index]]));
      const columns = providedColumns;
      const values = columns.map((column) => normalizeForDatabase(row[column], allowed[column]));
      const updates = upsertUpdateColumns(table, input, conflictColumns);
      const duplicateClause = updates.map((column) => `${quote(column)} = VALUES(${quote(column)})`).join(",");
      const insertSql = `INSERT INTO ${quote(table)} (${columns.map(quote).join(",")}) VALUES (${columns.map(() => "?").join(",")})`;
      if (table === "articles") return executeArticleUpsert(input, row, conflictColumns, client);
      let existing = (await findExistingUpsertRows(table, [row], conflictColumns, client))[0];
      if (updates.length) {
        await client.$executeRawUnsafe(`${insertSql} ON DUPLICATE KEY UPDATE ${duplicateClause}`, ...values);
      } else if (conflictValues.some((value) => value === null)) {
        // MySQL unique indexes allow multiple NULL values, so no conflict row
        // can be identified safely in this case.
        await client.$executeRawUnsafe(insertSql, ...values);
      } else if (!existing.length) {
        try {
          await client.$executeRawUnsafe(insertSql, ...values);
        } catch (error) {
          if (!isDuplicateKeyError(error)) throw error;
          existing = (await findExistingUpsertRows(table, [row], conflictColumns, client))[0];
          if (!existing.length) throw error;
        }
      }
      const persisted = (await findExistingUpsertRows(table, [row], conflictColumns, client))[0]?.[0];
      if (!persisted) {
        const error = new Error(`Unable to resolve persisted ${table} upsert row`);
        error.status = 500;
        error.code = "UPSERT_RESULT_NOT_FOUND";
        throw error;
      }
      return decodeRow(table, persisted);
    }
  }

  const generateShortId = row.short_id === undefined && SHORT_ID_STARTS[table];
  for (let attempt = 0; attempt < 4; attempt += 1) {
    if (generateShortId) {
      const maximum = await client.$queryRawUnsafe(`SELECT MAX(${quote("short_id")}) AS maximum FROM ${quote(table)}`);
      row.short_id = nextShortIdValue(table, maximum[0]?.maximum);
    }
    const columns = Object.keys(row).filter((column) => allowed[column]);
    if (!columns.length) throw new Error("Insert contains no known columns");
    const values = columns.map((column) => normalizeForDatabase(row[column], allowed[column]));
    try {
      await client.$executeRawUnsafe(`INSERT INTO ${quote(table)} (${columns.map(quote).join(",")}) VALUES (${columns.map(() => "?").join(",")})`, ...values);
      return row;
    } catch (error) {
      if (!generateShortId || !isDuplicateKeyError(error) || attempt === 3) throw error;
    }
  }
  throw new Error(`Unable to allocate short_id for ${table}`);
}

async function handlePost(table, request, url, context) {
  const input = await request.json();
  const inputRows = Array.isArray(input) ? input : [input];
  if (table === "articles" && inputRows.length > ARTICLE_WRITE_BATCH_LIMIT) {
    const error = new Error(`Article writes are limited to ${ARTICLE_WRITE_BATCH_LIMIT} rows per request`);
    error.status = 413;
    error.code = "ARTICLE_BATCH_TOO_LARGE";
    throw error;
  }
  let sourceRows = inputRows
    .map((row) => sanitizePublicWritePayload(table, stampHomepageExploreSelection(table, omitDerivedFields(table, row))));
  if (["intent_events", "user_events"].includes(table) && context.trackingUserId) {
    sourceRows = sourceRows.map((row) => ({ ...row, user_id: context.trackingUserId }));
  }
  if (table === "intent_events") sourceRows = await prepareIntentEvents(sourceRows, context.siteScope);
  else if (table === "user_events") sourceRows = stampTrackingSiteScope(sourceRows, context.siteScope);
  const rows = context.forceDraft
    ? sourceRows.map((row) => forceDraftPayload(table, row))
    : context.publishOnApproval
      ? sourceRows.map((row) => publishReviewedWriterPayload(table, row))
      : sourceRows;
  const prefer = String(request.headers.get("prefer") || "");
  const merge = prefer.includes("resolution=merge-duplicates");
  const requestedConflictColumns = url.searchParams.get("on_conflict") || "";
  const conflictColumns = merge
    ? resolveConflictColumns(table, requestedConflictColumns)
    : [];
  if (merge) assertAllowedArticleConflictColumns(table, conflictColumns, requestedConflictColumns);
  if (table === "articles" && !merge && rows.some((row) => row.faqs?.some((faq) => faq.id))) {
    throw Object.assign(new Error("New articles cannot attach existing FAQ IDs"), { status: 400, code: "INVALID_ARTICLE_FAQS" });
  }
  if (context.stageReview) {
    const staged = rows.map((row) => applyDefaults(table, row));
    if (table === "articles") {
      const existingByCandidate = merge
        ? await findExistingUpsertRows(table, staged, conflictColumns)
        : staged.map(() => []);
      const reviews = prepareStagedArticleUpsertReviews(rows, staged, existingByCandidate, conflictColumns);
      if (shouldEnforceArticleTopicGate(table, context)) {
        await assertArticleBatchTopicsAvailable(reviews.gateCandidates, {
          excludeIdsByCandidate: reviews.excludeIdsByCandidate,
        });
      }
      await recordContentReviews({
        table,
        operation: "create",
        actorUserId: context.actorUserId,
        afterRows: reviews.creates,
      });
      await recordContentReviews({
        table,
        operation: "update",
        actorUserId: context.actorUserId,
        beforeRows: reviews.updatesBefore,
        afterRows: reviews.updatesAfter,
      });
      return {
        status: 202,
        body: prefer.includes("return=representation") ? representationBody(request, reviews.responseRows) : null,
        headers: { "x-dc-review-status": "pending" },
      };
    }
    await recordContentReviews({ table, operation: "create", actorUserId: context.actorUserId, afterRows: staged });
    return {
      status: 202,
      body: prefer.includes("return=representation") ? representationBody(request, staged) : null,
      headers: { "x-dc-review-status": "pending" },
    };
  }
  const prepared = rows.map((row) => applyDefaults(table, row));
  const studioReviews = [];
  if (table === "articles") {
    const existing = merge ? await findExistingUpsertRows(table, prepared, conflictColumns) : prepared.map(() => []);
    const candidates = prepareStagedArticleUpsertReviews(rows, prepared, existing, conflictColumns).gateCandidates;
    for (let index = 0; index < candidates.length; index += 1) {
      studioReviews.push(await prepareStudioArticlePublication(existing[index]?.[0] || null, candidates[index], { allowFaqDelete: Boolean(context.allowArticleFaqDelete) }));
    }
  }
  const inserted = table === "articles"
    ? await withArticleWriteLock(async (tx) => {
      const existingByCandidate = merge
        ? await findExistingUpsertRows(table, prepared, conflictColumns, tx, { lock: true })
        : prepared.map(() => []);
      if (shouldEnforceArticleTopicGate(table, context)) {
        await assertArticleBatchTopicsAvailable(prepared, {
          client: tx,
          excludeIdsByCandidate: existingByCandidate.map((matches) => matches.map((row) => row.id).filter(Boolean)),
        });
      }
      const saved = [];
      const candidates = prepareStagedArticleUpsertReviews(rows, prepared, existingByCandidate, conflictColumns).gateCandidates;
      for (let index = 0; index < prepared.length; index += 1) {
        await assertArticlePublication(tx, candidates[index], existingByCandidate[index]?.[0] || null);
        await commitStudioArticlePublication(tx, existingByCandidate[index]?.[0] || null, candidates[index], studioReviews[index]);
        const article = await insertRow(table, rows[index], merge, conflictColumns, tx, prepared[index]);
        await saveArticleFaqs(tx, { ...article, ...(Object.hasOwn(rows[index], "faqs") ? { faqs: rows[index].faqs } : {}) }, {
          previousSlug: existingByCandidate[index]?.[0]?.slug || article.slug,
          allowDelete: Boolean(context.allowArticleFaqDelete),
          isNewArticle: !existingByCandidate[index]?.length,
        });
        if (existingByCandidate[index]?.length) await replaceArticleEntityLinks(tx, { ...article, entity_links: rows[index].entity_links });
        else await saveNewArticleEntityLinks(tx, { ...article, entity_links: rows[index].entity_links });
        await queueArticleTranslations(tx, article, existingByCandidate[index]?.[0] || null);
        saved.push(article);
      }
      return saved;
    }, [...new Set(prepared.map((row) => canonicalArticleScope(row.site_scope)))].sort())
    : await (async () => {
      const saved = [];
      for (let index = 0; index < prepared.length; index += 1) {
        saved.push(await insertRow(table, rows[index], merge, conflictColumns, prisma, prepared[index]));
      }
      return saved;
    })();
  if (table === "intent_events") await updateIntentScoresForEvents(inserted, context.siteScope);
  await recordContentReviews({ table, operation: "create", actorUserId: context.actorUserId, afterRows: inserted });
  return { status: 201, body: prefer.includes("return=representation") ? representationBody(request, inserted) : null };
}

async function handlePatch(table, request, url, context) {
  const source = sanitizePublicWritePayload(
    table,
    stampHomepageExploreSelection(table, omitDerivedFields(table, await request.json())),
  );
  const input = context.forceDraft ? forceDraftPayload(table, source) : source;
  const allowed = schemaMetadata[table].fields;
  if (allowed.updated_at && input.updated_at === undefined) input.updated_at = new Date().toISOString();
  const columns = Object.keys(input).filter((column) => allowed[column]);
  const params = columns.map((column) => normalizeForDatabase(input[column], allowed[column]));
  const where = buildWhere(table, url, params);
  if (!where) throw new Error("Refusing unfiltered update");
  const prefer = String(request.headers.get("prefer") || "");
  const checkArticleTopic = shouldEnforceArticleTopicGate(table, context)
    && (Object.hasOwn(input, "title") || Object.hasOwn(input, "slug"));
  const checkArticleScope = table === "articles" && Object.hasOwn(input, "site_scope");
  const checkArticleFaqs = table === "articles" && Object.hasOwn(input, "faqs");
  const checkArticleLinks = table === "articles" && Object.hasOwn(input, "entity_links");
  const checkStudioPublication = table === "articles";
  const needsBefore = prefer.includes("return=representation") || Boolean(context.actorUserId) || checkArticleTopic || checkArticleScope || checkArticleFaqs || checkArticleLinks || checkStudioPublication;
  const whereParams = params.slice(columns.length);
  let before = [];
  if (context.stageReview) {
    if (needsBefore) before = await prisma.$queryRawUnsafe(`SELECT * FROM ${quote(table)}${where}`, ...whereParams);
    if (checkArticleScope) assertArticleSiteScopeUnchanged(input, before);
    const body = before.map((row) => ({ ...row, ...input }));
    if (checkArticleTopic) {
      const excludedIds = before.map((row) => row.id).filter(Boolean);
      await assertArticleBatchTopicsAvailable(body, {
        excludeIdsByCandidate: body.map(() => excludedIds),
      });
    }
    await recordContentReviews({ table, operation: "update", actorUserId: context.actorUserId, beforeRows: before, afterRows: body });
    return {
      status: 202,
      body: prefer.includes("return=representation") ? representationBody(request, body) : null,
      headers: { "x-dc-review-status": "pending" },
    };
  }
  let body;
  const studioReviews = new Map();
  if (checkStudioPublication) {
    before = await prisma.$queryRawUnsafe(`SELECT * FROM ${quote(table)}${where}`, ...whereParams);
    for (const row of before) studioReviews.set(row.id, await prepareStudioArticlePublication(row, { ...row, ...input }, { allowFaqDelete: Boolean(context.allowArticleFaqDelete) }));
  }
  if (checkArticleTopic || checkArticleScope || checkArticleFaqs || checkArticleLinks || checkStudioPublication) {
    ({ before, body } = await withArticleWriteLock(async (tx) => {
      const lockedBefore = await tx.$queryRawUnsafe(`SELECT * FROM ${quote(table)}${where} FOR UPDATE`, ...whereParams);
      if (checkArticleScope) assertArticleSiteScopeUnchanged(input, lockedBefore);
      const nextRows = lockedBefore.map((row) => ({ ...row, ...input }));
      for (let index = 0; index < nextRows.length; index += 1) await assertArticlePublication(tx, nextRows[index], lockedBefore[index]);
      if (checkArticleTopic) {
        const excludedIds = lockedBefore.map((row) => row.id).filter(Boolean);
        await assertArticleBatchTopicsAvailable(nextRows, {
          client: tx,
          excludeIdsByCandidate: nextRows.map(() => excludedIds),
        });
      }
      for (let index = 0; index < nextRows.length; index += 1) await commitStudioArticlePublication(tx, lockedBefore[index], nextRows[index], studioReviews.get(lockedBefore[index].id));
      if (columns.length) await tx.$executeRawUnsafe(`UPDATE ${quote(table)} SET ${columns.map((column) => `${quote(column)} = ?`).join(",")}${where}`, ...params);
      for (let index = 0; index < nextRows.length; index += 1) {
        await saveArticleFaqs(tx, nextRows[index], {
          previousSlug: lockedBefore[index].slug,
          allowDelete: Boolean(context.allowArticleFaqDelete),
        });
        await replaceArticleEntityLinks(tx, nextRows[index]);
        await queueArticleTranslations(tx, nextRows[index], lockedBefore[index]);
      }
      return { before: lockedBefore, body: nextRows };
    }, ["dekhocampus", "sarkari"]));
  } else {
    if (needsBefore) before = await prisma.$queryRawUnsafe(`SELECT * FROM ${quote(table)}${where}`, ...whereParams);
    body = before.map((row) => ({ ...row, ...input }));
    await prisma.$executeRawUnsafe(`UPDATE ${quote(table)} SET ${columns.map((column) => `${quote(column)} = ?`).join(",")}${where}`, ...params);
  }
  await recordContentReviews({ table, operation: "update", actorUserId: context.actorUserId, beforeRows: before, afterRows: body });
  return { status: 200, body: prefer.includes("return=representation") ? representationBody(request, body) : null };
}

async function handleDelete(table, request, url) {
  const params = [];
  const where = buildWhere(table, url, params);
  if (!where) throw new Error("Refusing unfiltered delete");
  const prefer = String(request.headers.get("prefer") || "");
  const rows = prefer.includes("return=representation") ? await prisma.$queryRawUnsafe(`SELECT * FROM ${quote(table)}${where}`, ...params) : [];
  await prisma.$executeRawUnsafe(`DELETE FROM ${quote(table)}${where}`, ...params);
  return { status: 200, body: prefer.includes("return=representation") ? representationBody(request, rows) : null };
}

export async function handleRest(table, request, context = {}) {
  if (!tableNames.has(table)) return { status: 404, body: { code: "PGRST205", message: `Table ${table} is unavailable` } };
  const url = new URL(request.url);
  if (["GET", "HEAD"].includes(request.method)) return handleGet(table, request, url, context);
  if (schemaMetadata[table].ignored) return { status: 405, body: { code: "25006", message: `Resource ${table} is read-only` } };
  let result;
  if (request.method === "POST") result = await handlePost(table, request, url, context);
  else if (request.method === "PATCH") result = await handlePatch(table, request, url, context);
  else if (request.method === "DELETE") result = await handleDelete(table, request, url);
  if (result) {
    if (result.status >= 200 && result.status < 300 && result.status !== 202) await publicContentCache.invalidate(table);
    if (["colleges", "courses", "exams", "career_profiles"].includes(table) && result.status < 400) invalidateDirectorySearchCache();
    return result;
  }
  return { status: 405, body: { message: "Method not allowed" } };
}

export async function handleRpc(name, request) {
  const body = request.method === "GET" ? Object.fromEntries(new URL(request.url).searchParams) : await request.json().catch(() => ({}));
  if (name === "has_role") {
    const rows = await prisma.$queryRawUnsafe("SELECT 1 FROM `user_roles` WHERE `user_id` = ? AND `role` = ? LIMIT 1", body._user_id, body._role);
    return { status: 200, body: rows.length > 0 };
  }
  if (name === "clear_featured_rank" || name === "set_featured_rank") {
    if (!tableNames.has(body._table) || !schemaMetadata[body._table].fields.featured_rank) throw new Error("Invalid featured table");
    await prisma.$executeRawUnsafe(`UPDATE ${quote(body._table)} SET \`featured_rank\` = ? WHERE \`id\` = ?`, name === "clear_featured_rank" ? null : body._rank, body._id);
    await publicContentCache.invalidate(body._table);
    return { status: 200, body: null };
  }
  if (name === "set_ai_emergency_stop") {
    const stopped = body._stopped ?? body._enabled ?? false;
    await prisma.$executeRawUnsafe("UPDATE `ai_runtime_controls` SET `is_enabled` = ?, `stop_reason` = ?, `updated_at` = CURRENT_TIMESTAMP(3)", stopped ? 0 : 1, body._reason || null);
    return { status: 200, body: null };
  }
  if (name === "intent_merge_visitor") {
    await mergeIntentVisitor(body._visitor_id, body._user_id, body._site_scope);
    return { status: 200, body: null };
  }
  if (name === "increment_url_clicks") {
    await prisma.$executeRawUnsafe("UPDATE `url_mappings` SET `clicks` = COALESCE(`clicks`, 0) + 1 WHERE `id` = ?", body.p_url_id || body.mapping_id || body._mapping_id);
    return { status: 200, body: null };
  }
  if (name === "is_user_approved") {
    const rows = await prisma.$queryRawUnsafe("SELECT 1 FROM `user_roles` WHERE `user_id` = ? LIMIT 1", body._user_id);
    return { status: 200, body: rows.length > 0 };
  }
  if (name === "search_directory_fast") {
    const query = String(body.p_query || "").trim().toLowerCase().slice(0, 120);
    const limit = Math.max(1, Math.min(Number(body.p_limit || 10), 15));
    if (query.length < 2) return { status: 200, body: [] };
    const rows = await searchDirectory(query, limit);
    return { status: 200, body: rows, headers: { "cache-control": "public, max-age=60, stale-while-revalidate=300" } };
  }
  if (name === "get_data_cleaning_coverage") {
    const mappings = [
      ["colleges", "colleges"], ["courses", "courses"], ["exams", "exams"],
      ["careers", "career_profiles"], ["scholarships", "scholarships"], ["articles", "articles"],
      ["study_material", "study_subjects"], ["college_study", "college_universities"], ["cat_universe", "cat_universe_modules"],
    ];
    const rows = [];
    for (const [entityType, table] of mappings) {
      const articleScope = table === "articles" ? " WHERE `site_scope` = 'dekhocampus'" : "";
      const [row] = await prisma.$queryRawUnsafe(`SELECT COUNT(*) AS total_records, SUM(data_clean_attempts = 0) AS never_checked, SUM(data_clean_attempts > 0) AS checked_records, SUM(data_clean_successes > 0) AS cleaned_records, SUM(data_clean_state = 'awaiting_review') AS pending_reviews, SUM(data_clean_state = 'failed') AS failed_checks, COALESCE(MIN(data_clean_attempts), 0) + 1 AS current_pass FROM ${quote(table)}${articleScope}`);
      rows.push({ entity_type: entityType, ...jsonSafe(row) });
    }
    return { status: 200, body: rows };
  }
  return { status: 501, body: { code: "RPC_NOT_MIGRATED", message: `RPC ${name} has not been ported to MySQL` } };
}
