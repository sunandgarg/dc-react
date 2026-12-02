import assert from "node:assert/strict";
import test from "node:test";
import { storagePolicyInternals } from "../src/storage.mjs";

const { allowsMediaLibraryRequest, checkedBody, hasWebsiteMediaPermission, hasWebsiteMediaRole, objectReadCommand, ownsPath, routeDetails, s3Storage, PUBLIC_READ_BUCKETS } = storagePolicyInternals;
const identity = { id: "12d8b889-5ab9-4f9d-8725-b73444f418d5" };

test("parses public, list, and direct storage routes", () => {
  assert.deepEqual(routeDetails("/storage/v1/object/public/admin-uploads/college/a.webp"), {
    modifier: "public", bucket: "admin-uploads", objectPath: "college/a.webp",
  });
  assert.deepEqual(routeDetails("/storage/v1/object/list/user-documents"), {
    modifier: "list", bucket: "user-documents", objectPath: "",
  });
  assert.deepEqual(routeDetails("/storage/v1/object/user-documents/user/file.pdf"), {
    modifier: null, bucket: "user-documents", objectPath: "user/file.pdf",
  });
  assert.deepEqual(routeDetails("/storage/v1/object/authenticated/user-documents/user/file.pdf"), {
    modifier: "authenticated", bucket: "user-documents", objectPath: "user/file.pdf",
  });
});

test("keeps identity documents out of the public bucket allowlist", () => {
  assert.equal(PUBLIC_READ_BUCKETS.has("admin-uploads"), true);
  assert.equal(PUBLIC_READ_BUCKETS.has("user-documents"), false);
});

test("uses metadata-only S3 reads for HEAD requests", () => {
  const head = objectReadCommand("HEAD", "media-bucket", "admin-uploads/college.jpg", "bytes=0-99");
  assert.equal(head.constructor.name, "HeadObjectCommand");
  assert.deepEqual(head.input, { Bucket: "media-bucket", Key: "admin-uploads/college.jpg" });

  const get = objectReadCommand("GET", "media-bucket", "admin-uploads/college.jpg", "bytes=0-99");
  assert.equal(get.constructor.name, "GetObjectCommand");
  assert.deepEqual(get.input, { Bucket: "media-bucket", Key: "admin-uploads/college.jpg", Range: "bytes=0-99" });
});

test("scopes normal user uploads to their document and avatar folders", () => {
  assert.equal(ownsPath(identity, "user-documents", `${identity.id}/marksheet.pdf`), true);
  assert.equal(ownsPath(identity, "user-documents", `another-user/marksheet.pdf`), false);
  assert.equal(ownsPath(identity, "admin-uploads", `user-avatars/${identity.id}/avatar.webp`), true);
  assert.equal(ownsPath(identity, "admin-uploads", "college-images/banner.webp"), false);
  assert.equal(ownsPath(identity, "ad-images", `${identity.id}/ad.webp`), false);
});

test("allows website media for editors with create or edit permission", () => {
  assert.equal(hasWebsiteMediaPermission([{ resource: "colleges", allow: true, can_create: true, can_edit: false }]), true);
  assert.equal(hasWebsiteMediaPermission([{ module: "articles", allow: true, can_create: false, can_edit: true }]), true);
  assert.equal(hasWebsiteMediaPermission([{ resource: "colleges", allow: false, can_create: true, can_edit: true }]), false);
  assert.equal(hasWebsiteMediaPermission([{ resource: "all_leads", allow: true, can_create: true, can_edit: true }]), false);
});

test("allows trusted editorial roles to manage website media", () => {
  assert.equal(hasWebsiteMediaRole([{ role: "content_head" }]), true);
  assert.equal(hasWebsiteMediaRole([{ role: "content" }]), true);
  assert.equal(hasWebsiteMediaRole([{ role: "manager" }]), true);
  assert.equal(hasWebsiteMediaRole([{ role: "user" }]), false);
});

test("media-only access permits new images and library listing, not other folders or replacement", () => {
  const upload = (path, upsert) => new Request(`http://localhost/storage/v1/object/admin-uploads/${path}`, {
    method: "POST", headers: { "content-type": "image/webp", ...(upsert ? { "x-upsert": "true" } : {}) },
  });
  const route = (path) => ({ bucket: "admin-uploads", modifier: null, objectPath: path });
  assert.equal(allowsMediaLibraryRequest(upload("media-library/new.webp"), route("media-library/new.webp"), ["media-library/new.webp"]), true);
  assert.equal(allowsMediaLibraryRequest(upload("other/new.webp"), route("other/new.webp"), ["other/new.webp"]), false);
  assert.equal(allowsMediaLibraryRequest(upload("media-library/new.webp", true), route("media-library/new.webp"), ["media-library/new.webp"]), false);
  assert.equal(allowsMediaLibraryRequest(new Request("http://localhost/storage/v1/object/list/admin-uploads", { method: "POST" }), { bucket: "admin-uploads", modifier: "list", objectPath: "" }, ["media-library"]), true);
  assert.equal(allowsMediaLibraryRequest(new Request("http://localhost/storage/v1/object/list/admin-uploads", { method: "POST" }), { bucket: "admin-uploads", modifier: "list", objectPath: "" }, ["other"]), false);
});

test("storage listing returns the newest objects even when they are on a later S3 page", async () => {
  const sent = [];
  const client = { send: async (command) => {
    sent.push(command.input);
    return command.input.ContinuationToken
      ? { Contents: [{ Key: "admin-uploads/media-library/new.webp", LastModified: new Date("2026-12-02"), Size: 2 }] }
      : { Contents: [{ Key: "admin-uploads/media-library/old.webp", LastModified: new Date("2026-11-01"), Size: 1 }], NextContinuationToken: "page-2" };
  } };
  const request = new Request("http://localhost/storage/v1/object/list/admin-uploads", {
    method: "POST", body: JSON.stringify({ prefix: "media-library", limit: 1, sortBy: { column: "created_at", order: "desc" } }),
  });
  const response = await s3Storage(request, { bucket: "admin-uploads", modifier: "list", objectPath: "" }, { client, bucket: "bucket" });
  assert.deepEqual((await response.json()).map(({ name }) => name), ["new.webp"]);
  assert.equal(sent.length, 2);
});

test("rejects unsafe upload types", async () => {
  const request = new Request("http://localhost/storage/v1/object/admin-uploads/file.html", {
    method: "POST", headers: { "content-type": "text/html" }, body: "<script>alert(1)</script>",
  });
  await assert.rejects(() => checkedBody(request), (error) => error.status === 415 && error.code === "STORAGE_TYPE_NOT_ALLOWED");
});

test("rejects active SVG uploads", async () => {
  const request = new Request("http://localhost/storage/v1/object/admin-uploads/file.svg", {
    method: "POST", headers: { "content-type": "image/svg+xml" }, body: "<svg><script>alert(1)</script></svg>",
  });
  await assert.rejects(() => checkedBody(request), (error) => error.status === 415 && error.code === "STORAGE_TYPE_NOT_ALLOWED");
});

test("accepts safe files wrapped by the browser multipart uploader", async () => {
  const form = new FormData();
  form.append("file", new Blob(["safe image"], { type: "image/png" }), "qa.png");
  const request = new Request("http://localhost/storage/v1/object/admin-uploads/qa.png", {
    method: "POST", body: form,
  });
  const body = await checkedBody(request);
  assert.ok(body.byteLength > 0);
});

test("rejects unsafe files inside multipart uploads", async () => {
  const form = new FormData();
  form.append("file", new Blob(["<script></script>"], { type: "text/html" }), "qa.html");
  const request = new Request("http://localhost/storage/v1/object/admin-uploads/qa.html", {
    method: "POST", body: form,
  });
  await assert.rejects(() => checkedBody(request), (error) => error.status === 415 && error.code === "STORAGE_TYPE_NOT_ALLOWED");
});

test("rejects upload bodies over the configured limit", async () => {
  const previous = process.env.STORAGE_MAX_UPLOAD_BYTES;
  process.env.STORAGE_MAX_UPLOAD_BYTES = "4";
  try {
    const request = new Request("http://localhost/storage/v1/object/admin-uploads/file.png", {
      method: "POST", headers: { "content-type": "image/png" }, body: "12345",
    });
    await assert.rejects(() => checkedBody(request), (error) => error.status === 413 && error.code === "STORAGE_FILE_TOO_LARGE");
  } finally {
    if (previous === undefined) delete process.env.STORAGE_MAX_UPLOAD_BYTES;
    else process.env.STORAGE_MAX_UPLOAD_BYTES = previous;
  }
});
