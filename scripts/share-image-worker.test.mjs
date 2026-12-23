import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import worker from "../public/_worker.js";

test("the malformed bare public storage path returns a noindex 404 without routing real media", async () => {
  const routes = JSON.parse(await readFile(new URL("../public/_routes.json", import.meta.url), "utf8"));
  assert.ok(routes.include.includes("/storage/v1/object/public"));
  assert.ok(!routes.include.some((route) => route.startsWith("/storage/v1/object/public/")));

  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => { throw new Error("Bare storage path must not reach origin"); };
  try {
    for (const method of ["GET", "HEAD"]) {
      const response = await worker.fetch(new Request("https://dekhocampus.com/storage/v1/object/public", { method }), {}, {});
      assert.equal(response.status, 404);
      assert.equal(response.headers.get("x-robots-tag"), "noindex");
      assert.equal(response.headers.get("content-type"), "text/plain; charset=utf-8");
      assert.equal(response.headers.get("cache-control"), "no-store");
      assert.equal(method === "HEAD" ? response.body : await response.text(), method === "HEAD" ? null : "Not Found");
    }
  } finally {
    globalThis.fetch = originalFetch;
  }
  const validMediaPath = "/storage/v1/object/public/admin-uploads/blog-covers/working.webp";
  assert.ok(!routes.include.some((route) => route === validMediaPath || route.endsWith("*") && validMediaPath.startsWith(route.slice(0, -1))));
});

test("the public social image route reaches the JPEG storage transformer", async () => {
  const routes = JSON.parse(await readFile(new URL("../public/_routes.json", import.meta.url), "utf8"));
  assert.ok(routes.include.includes("/share-image/*"));

  const originalFetch = globalThis.fetch;
  const originalCaches = globalThis.caches;
  let upstreamUrl;
  globalThis.fetch = async (request) => {
    upstreamUrl = request.url;
    return new Response(new Uint8Array([0xff, 0xd8, 0xff, 0xd9]), { headers: { "content-type": "image/jpeg" } });
  };
  globalThis.caches = { default: { match: async () => undefined, put: async () => undefined } };
  try {
    const response = await worker.fetch(
      new Request("https://dekhocampus.com/share-image/admin-uploads/blog-covers/hammer-success-story.webp.jpg"),
      {},
      { waitUntil: () => {} },
    );
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("content-type"), "image/jpeg");
    assert.equal(upstreamUrl, "https://aws-origin.dekhocampus.com/storage/v1/object/public/admin-uploads/blog-covers/hammer-success-story.webp?format=jpeg");
  } finally {
    globalThis.fetch = originalFetch;
    globalThis.caches = originalCaches;
  }
});

test("the public social image route accepts an existing JPEG cover", async () => {
  const originalFetch = globalThis.fetch;
  const originalCaches = globalThis.caches;
  let upstreamUrl;
  globalThis.fetch = async (request) => {
    upstreamUrl = request.url;
    return new Response(new Uint8Array([0xff, 0xd8, 0xff, 0xd9]), { headers: { "content-type": "image/jpeg" } });
  };
  globalThis.caches = { default: { match: async () => undefined, put: async () => undefined } };
  try {
    const response = await worker.fetch(
      new Request("https://dekhocampus.com/share-image/admin-uploads/covers/example.jpg.jpg"),
      {},
      { waitUntil: () => {} },
    );
    assert.equal(response.status, 200);
    assert.equal(upstreamUrl, "https://aws-origin.dekhocampus.com/storage/v1/object/public/admin-uploads/covers/example.jpg?format=jpeg");
  } finally {
    globalThis.fetch = originalFetch;
    globalThis.caches = originalCaches;
  }
});
