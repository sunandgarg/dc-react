import assert from "node:assert/strict";
import test from "node:test";
import { applyEdgeSeo, articleEdgeSeo, edgeSeoFor } from "../public/edge-seo.js";
import { readFile } from "node:fs/promises";
import sharp from "sharp";

const origin = "https://dekhocampus.com";

test("document routes declare one absolute preferred canonical", () => {
  const cases = [
    ["/", "/"],
    ["/colleges/example-10001", "/colleges/example-10001"],
    ["/colleges/example-10001/fees", "/colleges/example-10001"],
    ["/courses/example-10001/eligibility", "/courses/example-10001"],
    ["/exams/example-10001/syllabus", "/exams/example-10001/syllabus"],
    ["/scholarships/example", "/scholarships/example"],
    ["/news/example", "/news/example"],
    ["/news/tag/Affiliation", "/news/tag/affiliation"],
    ["/study-material/class-12/cbse/physics", "/study-material/class-12/cbse/physics"],
    ["/colleges/example-10001?utm_source=test", "/colleges/example-10001"],
  ];
  const shell = '<html><head><link rel="canonical" href="https://dekhocampus.com/"><link href="https://bad.example" rel="canonical"></head><body></body></html>';
  for (const [path, preferred] of cases) {
    const metadata = edgeSeoFor(`${origin}${path}`);
    const canonical = preferred === "/" ? origin : `${origin}${preferred}`;
    assert.equal(metadata.canonical, canonical);
    const html = applyEdgeSeo(shell, metadata);
    assert.deepEqual([...html.matchAll(/<link\b[^>]*\brel="canonical"[^>]*>/gi)].map((match) => match[0]), [`<link rel="canonical" href="${canonical}">`]);
  }
});

test("article share tags use a same-site JPEG while the visible cover stays original", () => {
  const sourceImage = "https://aws-origin.dekhocampus.com/storage/v1/object/public/admin-uploads/blog-covers/hammer-success-story.webp";
  const metadata = articleEdgeSeo({
    title: "Hammer Success Story",
    slug: "hammer-success-story",
    featured_image: sourceImage,
    description: "How the company grew.",
    content: "<p>A story.</p>",
  }, new URL(`${origin}/news/hammer-success-story`));
  const shell = '<html><head><meta property="og:type" content="website"><meta property="og:image" content="https://dekhocampus.com/og-image.jpg"><meta name="twitter:image" content="https://dekhocampus.com/og-image.jpg"></head><body><div id="root"></div></body></html>';
  const html = applyEdgeSeo(shell, metadata);
  const shareImage = `${origin}/share-image/admin-uploads/blog-covers/hammer-success-story.webp.jpg`;
  assert.match(html, new RegExp(`<meta property="og:image" content="${shareImage.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}">`));
  assert.match(html, /<meta property="og:type" content="article">/);
  assert.match(html, /<meta property="og:image:type" content="image\/jpeg">/);
  assert.match(html, /<meta property="og:image:width" content="1200">/);
  assert.match(html, /<meta property="og:image:height" content="675">/);
  assert.match(html, /<meta name="twitter:image" content="https:\/\/dekhocampus.com\/share-image\/admin-uploads\/blog-covers\/hammer-success-story.webp.jpg">/);
  assert.match(html, /<img src="https:\/\/aws-origin.dekhocampus.com\/storage\/v1\/object\/public\/admin-uploads\/blog-covers\/hammer-success-story.webp"/);
});

test("article JPEG covers and missing covers have fetchable share images", async () => {
  const jpeg = articleEdgeSeo({ title: "Example", featured_image: `${origin}/storage/v1/object/public/admin-uploads/covers/example.jpg` }, new URL(`${origin}/news/example`));
  assert.equal(jpeg.image, `${origin}/share-image/admin-uploads/covers/example.jpg.jpg`);

  const fallback = articleEdgeSeo({ title: "Example" }, new URL(`${origin}/news/example`));
  assert.equal(fallback.image, `${origin}/og-image.jpg`);
  const image = await readFile(new URL("../public/og-image.jpg", import.meta.url));
  assert.deepEqual(await sharp(image).metadata().then(({ format, width, height }) => ({ format, width, height })), {
    format: "jpeg", width: 1200, height: 675,
  });
});
