import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { applyEdgeSeo, edgeSeoFor } from "../public/edge-seo.js";

const shell = readFileSync(new URL("../index.html", import.meta.url), "utf8");

test("key public directories have their own initial metadata", () => {
  for (const route of ["/scholarships", "/study-material", "/college-study-material"]) {
    const metadata = edgeSeoFor(`https://dekhocampus.com${route}`);
    const html = applyEdgeSeo(shell, metadata);
    assert.equal(metadata.indexable, true);
    assert.equal(metadata.canonical, `https://dekhocampus.com${route}`);
    assert.equal((html.match(/rel="canonical"/g) || []).length, 1);
    assert.match(html, new RegExp(`<link rel="canonical" href="https://dekhocampus.com${route}">`));
    assert.doesNotMatch(html.match(/<title>(.*?)<\/title>/)?.[1] || "", /Find Colleges, Courses/);
  }
});
