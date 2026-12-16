import { resolveNativeIdentity } from "./auth.mjs";
import { prisma } from "./db.mjs";
import { CONTENT_EDITOR_RESOURCES } from "./editor-access.mjs";
import { optimizeDocumentPdf } from "./document-pdf.mjs";
import {
  DeleteObjectsCommand,
  GetObjectCommand,
  HeadObjectCommand,
  ListObjectsV2Command,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import sharp from "sharp";

export const JEE_PAPERS_ZIP_PATH = "jee-main/2017-2026/DekhoCampus_JEE_Main_2017_2026_All_171_Papers.zip";
export const LEGACY_JEE_PAPERS_ZIP_PATH = "jee-main/2022-2026/DekhoCampus_JEE_Main_2022_2026_All_106_Papers.zip";
export const UCEED_PAPERS_ZIP_PATH = "uceed/2015-2026/DekhoCampus_UCEED_2015_2026_All_Papers_and_Keys.zip";

const DEFAULT_MAX_UPLOAD_BYTES = 20 * 1024 * 1024;
const USER_DOCUMENT_BUCKET = "user-documents";
const ADMIN_UPLOAD_BUCKET = "admin-uploads";
const PUBLIC_READ_BUCKETS = new Set(["admin-uploads", "ad-images", "legacy-public-assets", "study-material"]);
const userAvatarTypes = new Set(["image/avif", "image/gif", "image/jpeg", "image/png", "image/webp"]);
const userDocumentTypes = new Set([
  "application/msword",
  "application/pdf",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  ...userAvatarTypes,
]);
const allowedUploadTypes = new Set([
  "application/msword",
  "application/pdf",
  "application/vnd.ms-excel",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "image/avif",
  "image/gif",
  "image/jpeg",
  "image/png",
  "image/webp",
  "text/csv",
]);

let s3Client;

export function storageConfig() {
  const bucket = String(process.env.AWS_S3_BUCKET || "").trim();
  const region = String(process.env.AWS_REGION || "ap-south-1").trim();
  const mediaBaseUrl = String(process.env.MEDIA_BASE_URL || "").replace(/\/$/, "");
  if (!bucket || !mediaBaseUrl) {
    throw Object.assign(new Error("Object storage is not configured"), { status: 503, code: "STORAGE_NOT_CONFIGURED" });
  }
  s3Client ||= new S3Client({ region });
  return { provider: "s3", bucket, region, mediaBaseUrl, client: s3Client };
}

export function storageObjectKey(bucket, objectPath) {
  return `${String(bucket).replace(/^\/+|\/+$/g, "")}/${String(objectPath).replace(/^\/+/, "")}`;
}

export function publicMediaUrl(bucket, objectPath) {
  const config = storageConfig();
  return `${config.mediaBaseUrl}/${storageObjectKey(bucket, objectPath).split("/").map(encodeURIComponent).join("/")}`;
}

export async function signStorageDownload(bucket, objectPath, options = {}) {
  const config = storageConfig();
  const expiresIn = Math.min(3600, Math.max(60, Number(options.expiresIn || 600)));
  const command = new GetObjectCommand({
    Bucket: config.bucket,
    Key: storageObjectKey(bucket, objectPath),
    ...(options.downloadName
      ? { ResponseContentDisposition: `attachment; filename=\"${String(options.downloadName).replace(/[\"\\\r\n]/g, "").slice(0, 180)}\"` }
      : {}),
  });
  return getSignedUrl(config.client, command, { expiresIn });
}

export async function uploadStorageObject(bucket, objectPath, body, contentType, options = {}) {
  const config = storageConfig();
  const key = storageObjectKey(bucket, objectPath);
  if (!options.upsert) {
    try {
      await config.client.send(new HeadObjectCommand({ Bucket: config.bucket, Key: key }));
      throw Object.assign(new Error("Object already exists"), { status: 409, code: "STORAGE_OBJECT_EXISTS" });
    } catch (error) {
      if (error?.$metadata?.httpStatusCode !== 404 && error?.name !== "NotFound") throw error;
    }
  }
  await config.client.send(new PutObjectCommand({
    Bucket: config.bucket,
    Key: key,
    Body: body,
    ContentType: contentType,
    CacheControl: options.cacheControl || (bucket === USER_DOCUMENT_BUCKET
      ? "private,no-store"
      : String(contentType).startsWith("image/") ? "public,max-age=31536000,immutable" : "public,max-age=3600"),
    ServerSideEncryption: "AES256",
  }));
  return { key: storageObjectKey(bucket, objectPath), publicUrl: publicMediaUrl(bucket, objectPath) };
}

export async function deleteStorageObjectKeys(keys) {
  const normalized = [...new Set((keys || []).map((key) => String(key || "").replace(/^\/+/, "")).filter(Boolean))];
  if (!normalized.length) return;
  const config = storageConfig();
  await config.client.send(new DeleteObjectsCommand({
    Bucket: config.bucket,
    Delete: { Objects: normalized.map((Key) => ({ Key })) },
  }));
}

async function requireUser(request) {
  const identity = await resolveNativeIdentity(request);
  if (!identity) throw Object.assign(new Error("A valid user session is required for uploads"), { status: 401, code: "AUTH_REQUIRED" });
  return identity;
}

async function isAdmin(userId) {
  const rows = await prisma.$queryRawUnsafe("SELECT 1 FROM `user_roles` WHERE `user_id` = ? AND `role` = 'admin' LIMIT 1", userId);
  return rows.length > 0;
}

export function hasWebsiteMediaPermission(rows = []) {
  return rows.some((row) => {
    const resource = String(row.resource || row.module || "");
    return CONTENT_EDITOR_RESOURCES.has(resource)
      && Boolean(row.allow)
      && (Boolean(row.can_create) || Boolean(row.can_edit));
  });
}

export function hasWebsiteMediaRole(rows = []) {
  return rows.some((row) => ["content", "content_head", "manager"].includes(String(row.role || "")));
}

async function canManageWebsiteMedia(userId) {
  const mediaRoles = await prisma.$queryRawUnsafe(
    "SELECT `role` FROM `user_roles` WHERE `user_id` = ? AND `role` IN ('content','content_head','manager')",
    userId,
  );
  if (hasWebsiteMediaRole(mediaRoles)) return true;
  const permissions = await prisma.$queryRawUnsafe(
    `SELECT \`resource\`,\`module\`,\`allow\`,\`can_create\`,\`can_edit\`
       FROM \`user_permissions\`
      WHERE \`user_id\` = ? AND \`allow\` = 1
        AND (\`can_create\` = 1 OR \`can_edit\` = 1)`,
    userId,
  );
  return hasWebsiteMediaPermission(permissions);
}

function allowsMediaLibraryRequest(request, route, paths) {
  if (route.bucket !== ADMIN_UPLOAD_BUCKET || request.method !== "POST") return false;
  if (route.modifier === "list") return paths.length === 1 && paths[0] === "media-library";
  return route.modifier === null
    && route.objectPath.startsWith("media-library/")
    && request.headers.get("x-upsert") !== "true"
    && userAvatarTypes.has(String(request.headers.get("content-type") || "").split(";", 1)[0].toLowerCase());
}

function routeDetails(pathname) {
  const parts = decodeURIComponent(pathname).split("/").filter(Boolean);
  const modifier = ["public", "authenticated", "list", "sign"].includes(parts[3]) ? parts[3] : null;
  const bucketIndex = modifier ? 4 : 3;
  return {
    modifier,
    bucket: parts[bucketIndex] || "",
    objectPath: parts.slice(bucketIndex + 1).join("/"),
  };
}

function ownsPath(identity, bucket, objectPath) {
  if (bucket === USER_DOCUMENT_BUCKET) return objectPath.startsWith(`${identity.id}/`);
  if (bucket === ADMIN_UPLOAD_BUCKET) return objectPath.startsWith(`user-avatars/${identity.id}/`);
  return false;
}

async function requestedPaths(request, route) {
  if (route.objectPath) return [route.objectPath];
  if (!["POST", "PUT", "PATCH", "DELETE"].includes(request.method)) return [];
  const body = await request.clone().json().catch(() => ({}));
  if (Array.isArray(body.prefixes)) return body.prefixes.map(String);
  if (typeof body.prefix === "string") return [body.prefix];
  return [];
}

async function authorizeStorage(request, route) {
  const identity = await requireUser(request);
  if (await isAdmin(identity.id)) return;

  const paths = await requestedPaths(request, route);
  const ownsEveryPath = paths.length > 0 && paths.every((path) => ownsPath(identity, route.bucket, path));
  if (request.method === "DELETE" && !ownsEveryPath) {
    throw Object.assign(new Error("Only an administrator can permanently delete website files"), { status: 403, code: "ADMIN_REQUIRED" });
  }
  if (allowsMediaLibraryRequest(request, route, paths)) {
    const mediaPermission = await prisma.$queryRawUnsafe(
      "SELECT 1 FROM `user_permissions` WHERE `user_id` = ? AND `resource` = 'media' AND `allow` = 1 AND `can_view` = 1 AND `can_create` = 1 LIMIT 1",
      identity.id,
    );
    if (mediaPermission.length) return;
  }
  const isUpload = ["POST", "PUT"].includes(request.method) && route.modifier === null;
  const contentType = String(request.headers.get("content-type") || "").split(";", 1)[0].trim().toLowerCase();
  const writerRole = await prisma.$queryRawUnsafe(
    "SELECT 1 FROM `user_roles` WHERE `user_id` = ? AND `role` IN ('content_writer','article_writer') LIMIT 1",
    identity.id,
  );
  if (writerRole.length && route.bucket === ADMIN_UPLOAD_BUCKET) {
    const newUpload = request.method === "POST" && isUpload && request.headers.get("x-upsert") !== "true";
    const readMedia = request.method === "POST" && ["list", "sign"].includes(route.modifier);
    if ((newUpload && allowedUploadTypes.has(contentType)) || readMedia) return;
    throw Object.assign(new Error("Content writers can upload new media, but cannot replace or delete existing files"), { status: 403, code: "WRITER_MEDIA_CREATE_ONLY" });
  }
  if (route.bucket === ADMIN_UPLOAD_BUCKET && await canManageWebsiteMedia(identity.id)) {
    if (isUpload && !allowedUploadTypes.has(contentType)) {
      throw Object.assign(new Error("This file type is not allowed for website media"), { status: 415, code: "STORAGE_TYPE_NOT_ALLOWED" });
    }
    if (isUpload || (request.method === "POST" && ["list", "sign"].includes(route.modifier))) return;
  }
  if (route.bucket === USER_DOCUMENT_BUCKET && ownsEveryPath) {
    if (!isUpload || userDocumentTypes.has(contentType)) return;
    throw Object.assign(new Error("This file type is not allowed for user documents"), { status: 415, code: "STORAGE_TYPE_NOT_ALLOWED" });
  }
  if (route.bucket === ADMIN_UPLOAD_BUCKET && route.modifier !== "list" && ownsEveryPath) {
    if (!isUpload || userAvatarTypes.has(contentType)) return;
    throw Object.assign(new Error("Profile photos must use a safe raster image type"), { status: 415, code: "STORAGE_TYPE_NOT_ALLOWED" });
  }

  throw Object.assign(new Error("Administrator access or object ownership is required"), { status: 403, code: "STORAGE_ACCESS_DENIED" });
}

async function checkedBody(request) {
  if (["GET", "HEAD"].includes(request.method)) return undefined;
  const contentTypeHeader = String(request.headers.get("content-type") || "");
  const contentType = contentTypeHeader.split(";", 1)[0].trim().toLowerCase();
  const isObjectUpload = ["POST", "PUT"].includes(request.method) && !contentType.includes("application/json");
  const maxBytes = Number(process.env.STORAGE_MAX_UPLOAD_BYTES || DEFAULT_MAX_UPLOAD_BYTES);
  const declaredBytes = Number(request.headers.get("content-length") || 0);
  const isMultipartUpload = isObjectUpload && contentType === "multipart/form-data";
  if (isObjectUpload && !isMultipartUpload && !allowedUploadTypes.has(contentType)) {
    throw Object.assign(new Error(`File type ${contentType || "unknown"} is not allowed`), { status: 415, code: "STORAGE_TYPE_NOT_ALLOWED" });
  }
  if (declaredBytes > maxBytes) {
    throw Object.assign(new Error(`Uploads cannot exceed ${Math.floor(maxBytes / 1024 / 1024)} MB`), { status: 413, code: "STORAGE_FILE_TOO_LARGE" });
  }
  if (isMultipartUpload) {
    const form = await request.clone().formData().catch(() => null);
    const files = form
      ? [...form.values()].filter((value) => typeof value === "object" && typeof value.arrayBuffer === "function")
      : [];
    if (!files.length || files.some((file) => !allowedUploadTypes.has(String(file.type || "").toLowerCase()))) {
      throw Object.assign(new Error("The multipart upload contains an unsupported file type"), { status: 415, code: "STORAGE_TYPE_NOT_ALLOWED" });
    }
    if (files.some((file) => Number(file.size || 0) > maxBytes)) {
      throw Object.assign(new Error(`Uploads cannot exceed ${Math.floor(maxBytes / 1024 / 1024)} MB`), { status: 413, code: "STORAGE_FILE_TOO_LARGE" });
    }
  }
  const body = Buffer.from(await request.arrayBuffer());
  if (body.byteLength > maxBytes) {
    throw Object.assign(new Error(`Uploads cannot exceed ${Math.floor(maxBytes / 1024 / 1024)} MB`), { status: 413, code: "STORAGE_FILE_TOO_LARGE" });
  }
  return body;
}

function jsonResponse(status, body) {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
}

function objectReadCommand(method, bucket, key, range) {
  if (method === "HEAD") return new HeadObjectCommand({ Bucket: bucket, Key: key });
  return new GetObjectCommand({ Bucket: bucket, Key: key, Range: range || undefined });
}

export async function renderSocialJpeg(bytes) {
  return sharp(bytes, { limitInputPixels: 30_000_000 })
    .flatten({ background: "#ffffff" })
    .resize(1200, 675, { fit: "contain", background: "#ffffff" })
    .jpeg({ quality: 82, mozjpeg: true })
    .toBuffer();
}

async function s3Storage(request, route, config) {
  const key = route.objectPath ? storageObjectKey(route.bucket, route.objectPath) : "";
  if (["POST", "PUT"].includes(request.method) && route.modifier === null && route.objectPath) {
    const contentType = String(request.headers.get("content-type") || "application/octet-stream").split(";", 1)[0];
    const body = await documentUploadBody(request, route);
    const result = await uploadStorageObject(route.bucket, route.objectPath, body, contentType, {
      upsert: request.method === "PUT" || request.headers.get("x-upsert") === "true",
      cacheControl: request.headers.get("cache-control") || undefined,
    });
    return jsonResponse(200, { Key: result.key, key: result.key });
  }
  if (request.method === "POST" && route.modifier === "list") {
    const body = await request.json().catch(() => ({}));
    const prefix = storageObjectKey(route.bucket, String(body.prefix || "").replace(/\/$/, ""));
    const normalizedPrefix = prefix.endsWith("/") ? prefix : `${prefix}/`;
    const limit = Math.min(1000, Math.max(1, Number(body.limit || 100)));
    const newestFirst = ["created_at", "updated_at"].includes(body.sortBy?.column) && body.sortBy?.order === "desc";
    const objects = [];
    const prefixes = [];
    let continuationToken;
    do {
      const response = await config.client.send(new ListObjectsV2Command({
        Bucket: config.bucket,
        Prefix: normalizedPrefix,
        Delimiter: "/",
        MaxKeys: newestFirst ? 1000 : limit,
        ContinuationToken: continuationToken,
      }));
      objects.push(...(response.Contents || []));
      prefixes.push(...(response.CommonPrefixes || []));
      continuationToken = newestFirst ? response.NextContinuationToken : undefined;
    } while (continuationToken);
    const recentObjects = newestFirst
      ? objects.sort((a, b) => new Date(b.LastModified || 0).getTime() - new Date(a.LastModified || 0).getTime()).slice(0, limit)
      : objects;
    const files = recentObjects.filter((object) => object.Key !== normalizedPrefix).map((object) => ({
      id: object.ETag?.replaceAll('"', "") || object.Key,
      name: object.Key.slice(normalizedPrefix.length),
      created_at: object.LastModified?.toISOString() || null,
      updated_at: object.LastModified?.toISOString() || null,
      metadata: { size: object.Size || 0, eTag: object.ETag || null },
    }));
    const folders = prefixes.map((item) => ({ name: String(item.Prefix || "").slice(normalizedPrefix.length).replace(/\/$/, ""), id: null, metadata: null }));
    return jsonResponse(200, [...folders, ...files]);
  }
  if (request.method === "DELETE" && route.modifier === null) {
    const body = await request.json().catch(() => ({}));
    const paths = route.objectPath ? [route.objectPath] : Array.isArray(body.prefixes) ? body.prefixes.map(String) : [];
    if (!paths.length) return jsonResponse(400, { message: "At least one object path is required" });
    await config.client.send(new DeleteObjectsCommand({ Bucket: config.bucket, Delete: { Objects: paths.map((path) => ({ Key: storageObjectKey(route.bucket, path) })) } }));
    return jsonResponse(200, paths.map((path) => ({ name: path })));
  }
  if (request.method === "POST" && route.modifier === "sign" && key) {
    const body = await request.json().catch(() => ({}));
    const expiresIn = Math.min(3600, Math.max(60, Number(body.expiresIn || 300)));
    const signedUrl = await getSignedUrl(config.client, new GetObjectCommand({ Bucket: config.bucket, Key: key }), { expiresIn });
    return jsonResponse(200, { signedUrl, signedURL: signedUrl });
  }
  if (["GET", "HEAD"].includes(request.method) && key) {
    const result = await config.client.send(objectReadCommand(request.method, config.bucket, key, request.headers.get("range")));
    const socialJpeg = route.modifier === "public"
      && request.headers.get("range") === null
      && new URL(request.url).searchParams.get("format") === "jpeg"
      && /\.(?:webp|avif|png|jpe?g)$/i.test(route.objectPath);
    if (socialJpeg && result.ContentLength > 20 * 1024 * 1024) {
      throw Object.assign(new Error("Image is too large for a social preview"), { status: 413, code: "SOCIAL_IMAGE_TOO_LARGE" });
    }
    const headers = new Headers({
      "content-type": socialJpeg ? "image/jpeg" : result.ContentType || "application/octet-stream",
      "cache-control": socialJpeg ? "public,max-age=31536000,immutable" : result.CacheControl || "private,max-age=60",
      "x-content-type-options": "nosniff",
    });
    if (!socialJpeg) {
      headers.set("etag", result.ETag || "");
      headers.set("accept-ranges", "bytes");
      if (result.ContentLength !== undefined) headers.set("content-length", String(result.ContentLength));
      if (result.ContentRange) headers.set("content-range", result.ContentRange);
    }
    if (route.bucket === "study-material" && /^(?:jee-main\/(?:2017-2021|2022-2026)|uceed\/2015-2026)\/[^/]+\.pdf$/i.test(route.objectPath)) headers.set("content-disposition", "attachment");
    if (socialJpeg && request.method === "GET") {
      const bytes = Buffer.from(await result.Body.transformToByteArray());
      if (bytes.byteLength > 20 * 1024 * 1024) throw Object.assign(new Error("Image is too large for a social preview"), { status: 413, code: "SOCIAL_IMAGE_TOO_LARGE" });
      const image = await renderSocialJpeg(bytes);
      headers.set("content-length", String(image.byteLength));
      return new Response(image, { status: 200, headers });
    }
    return new Response(request.method === "HEAD" ? null : result.Body?.transformToWebStream(), { status: result.ContentRange ? 206 : 200, headers });
  }
  return jsonResponse(405, { message: "Storage method is not supported" });
}

async function documentUploadBody(request, route) {
  const body = await checkedBody(request);
  if (route.bucket !== ADMIN_UPLOAD_BUCKET || !route.objectPath.startsWith("editor/documents/")) return body;
  const type = String(request.headers.get("content-type") || "").split(";", 1)[0].trim().toLowerCase();
  if (type !== "application/pdf" || !route.objectPath.endsWith(".pdf")) throw Object.assign(new Error("Document uploads must be PDF files"), { status: 415 });
  return optimizeDocumentPdf(body);
}

export async function handleStorage(request) {
  const url = new URL(request.url);
  if (!url.pathname.startsWith("/storage/v1/")) return null;
  const decodedPath = decodeURIComponent(url.pathname);
  const isObjectRoute = /^\/storage\/v1\/object\/(?:public\/|authenticated\/|list\/|sign\/)?[A-Za-z0-9._-]+(?:\/.*)?$/.test(decodedPath);
  if (!isObjectRoute || decodedPath.split("/").includes("..")) {
    throw Object.assign(new Error("Unsupported storage route"), { status: 404, code: "STORAGE_ROUTE_NOT_FOUND" });
  }
  const route = routeDetails(url.pathname);
  if (route.modifier === "public" && !PUBLIC_READ_BUCKETS.has(route.bucket)) {
    throw Object.assign(new Error("This storage bucket is private"), { status: 403, code: "STORAGE_BUCKET_PRIVATE" });
  }
  if (route.bucket === "study-material" && route.objectPath.toLowerCase().endsWith(".zip") && route.modifier === "public") {
    throw Object.assign(new Error("Verify your mobile number to download this ZIP"), { status: 403, code: "OTP_REQUIRED" });
  }
  const isPublicRead = ["GET", "HEAD"].includes(request.method)
    && route.modifier === "public"
    && PUBLIC_READ_BUCKETS.has(route.bucket);
  if (!isPublicRead) await authorizeStorage(request, route);
  const config = storageConfig();
  return s3Storage(request, route, config);
}

export const storagePolicyInternals = { allowsMediaLibraryRequest, checkedBody, documentUploadBody, hasWebsiteMediaPermission, hasWebsiteMediaRole, objectReadCommand, ownsPath, routeDetails, s3Storage, PUBLIC_READ_BUCKETS };
