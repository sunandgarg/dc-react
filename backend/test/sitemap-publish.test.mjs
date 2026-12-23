import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import { nextSitemapRefreshDelay, publishSitemap, readPublishedSitemap } from "../src/sitemap-publish.mjs";

test("daily sitemap refresh runs at 02:30 IST", () => {
  assert.equal(nextSitemapRefreshDelay(Date.parse("2026-11-28T20:59:00Z")), 60_000);
  assert.equal(nextSitemapRefreshDelay(Date.parse("2026-11-28T21:01:00Z")), 23 * 60 * 60_000 + 59 * 60_000);
});

test("live sitemap drops nonindexable helper presets from an older seed", async () => {
  const repository = memoryRepository();
  const kept = ["/lock-target", "/eligibility-checker", "/college-predictor", "/resources", "/tools/compare-colleges"];
  const excluded = [
    "/tools/lock-target", "/achieve-target", "/roadmap", "/dream-college-roadmap",
    "/lock-target/iit-bombay-cse", "/achieve-target/iit-bombay-cse",
    "/roadmap/iit-bombay-cse", "/dream-college-roadmap/iit-bombay-cse",
    "/eligibility-checker/obc-jee-above-90", "/college-predictor/jee-main-rank-under-1000",
    "/resources/cbse-class-12-physics-pyq",
  ];
  repository.objects.set("system-sitemaps/public/sitemap.xml", {
    body: `<?xml version="1.0"?><urlset>${[...kept, ...excluded].map((path) => `<url><loc>https://dekhocampus.com${path}</loc></url>`).join("")}</urlset>`,
  });
  const result = await publishSitemap(request(), { prismaClient: populatedDb(), repository });
  const xml = publishedChunk(repository, result.generation);
  for (const path of kept) assert.match(xml, new RegExp(`<loc>https://dekhocampus\\.com${path}</loc>`));
  for (const path of excluded) assert.doesNotMatch(xml, new RegExp(`<loc>https://dekhocampus\\.com${path}</loc>`));
});

const request = (body = {}) => new Request("https://api.example/v1/functions/publish-sitemap", {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify(body),
});

function populatedDb(coreCount = 1, articleRows) {
  return {
    async $queryRawUnsafe(sql) {
      if (sql.includes("COUNT(*)")) return [{ count: BigInt(coreCount) }];
      const table = sql.match(/FROM `([^`]+)`/)?.[1];
      if (coreCount === 0 && ["colleges", "courses", "exams", "articles"].includes(table)) return [];
      const base = { slug: `${table}-sample`, short_id: 101, updated_at: new Date("2026-08-27T00:00:00Z"), image: "https://cdn.dekhocampus.com/catalog/sample.webp" };
      if (table === "colleges") return [1, 2, 3].map((number) => ({ ...base, slug: number === 1 ? base.slug : `${base.slug}-${number}`, short_id: 100 + number, name: `CAT Management College ${number}`, state: "Delhi NCR", city: "New Delhi", type: "Private", category: "Management", fees: "₹50,000 - ₹2,50,000 / year", tags: ["CAT"], approvals: ["UGC"], naac_grade: "A++", logo: "https://old-origin.example/storage/v1/object/public/admin-uploads/logos/sample.webp", carousel_images: [{ url: "https://www.youtube.com/embed/not-an-image", caption: "Campus tour" }], gallery_images: [] }));
      if (table === "courses") return [1, 2, 3].map((number) => ({ ...base, slug: number === 1 ? base.slug : `${base.slug}-${number}`, short_id: 100 + number, name: `MBA Business Analytics ${number}`, full_name: "Master of Business Administration", category: "Management", mode: "Full Time", duration: "2 Years", specializations: ["Business Analytics"] }));
      if (table === "exams") return [1, 2, 3].map((number) => ({
        ...base, slug: number === 1 ? base.slug : `${base.slug}-${number}`, short_id: 100 + number,
        category: "Management", exam_type: "Entrance", level: "PG", categories: ["MBA/PGDM"],
        sample_paper_url: number === 1 ? "https://example.com/paper.pdf" : "", question_papers: [],
        question_paper: number === 1 ? "The official answer key lists each section's correct response and explains how to check the provisional answers before the challenge window closes. Candidates should compare their recorded response sheet with that answer key." : "",
      }));
      if (table === "course_fees") return [1, 2, 3].map((number) => ({ college_slug: number === 1 ? "colleges-sample" : `colleges-sample-${number}`, course_slug: number === 1 ? "courses-sample" : `courses-sample-${number}`, course_group: "MBA / PGDM", specialization: "Business Analytics" }));
      if (table === "articles") return articleRows ?? [{ ...base, title: "Articles sample", created_at: new Date("2026-08-27T10:00:00Z"), tags: ["Admissions", "https://aws-origin.dekhocampus.com/storage/v1/object/public/study-material"], featured_image: "https://cdn.dekhocampus.com/news/sample.webp", content: '<p>Campus guide</p><img src="https://cdn.dekhocampus.com/news/inline-campus.jpg" alt="Sample campus">' }];
      if (table === "study_subjects") return [{ ...base, id: "subject-1", class_num: 12, board_slug: "cbse" }];
      if (table === "study_chapters") return [{ ...base, subject_id: "subject-1" }];
      if (table === "study_resources") return [{ subject_id: "subject-1", title: "Physics practice paper", file_url: "https://dekhocampus.com/storage/v1/object/public/study-material/physics.pdf" }];
      if (table === "college_universities") return [{ ...base, program_slug: "btech" }];
      if (table === "college_semesters") return [{ semester_num: 1, program_slug: "btech", university_slug: "sample-university", updated_at: base.updated_at }];
      if (table === "college_subjects") return [{ ...base, id: "college-subject-1", semester_num: 1, program_slug: "btech", university_slug: "sample-university" }];
      if (table === "college_resources") return [{ subject_id: "college-subject-1", title: "Engineering maths notes", file_url: "https://dekhocampus.com/storage/v1/object/public/study-material/maths.pdf" }];
      return [base];
    },
  };
}

function trackedDb() {
  const delegate = populatedDb();
  let active = 0;
  let peak = 0;
  return {
    client: {
      async $queryRawUnsafe(...args) {
        active += 1;
        peak = Math.max(peak, active);
        await new Promise((resolve) => setTimeout(resolve, 2));
        try {
          return await delegate.$queryRawUnsafe(...args);
        } finally {
          active -= 1;
        }
      },
    },
    peak: () => peak,
  };
}

function memoryRepository() {
  const objects = new Map([
    ["system-sitemaps/public/sitemap.xml", { body: '<?xml version="1.0"?><urlset><url><loc>https://dekhocampus.com/</loc><priority>1.0</priority></url><url><loc>https://dekhocampus.com/colleges?group=Unverified&amp;state=Nowhere</loc></url></urlset>' }],
    ["system-sitemaps/generations/old-generation/sitemap-1.xml", { body: "old", lastModified: new Date("2026-01-01T00:00:00Z") }],
  ]);
  const reads = [];
  const writes = [];
  return {
    objects,
    reads,
    writes,
    async get(key) { reads.push(key); return objects.get(key) || null; },
    async put(key, body, contentType) { writes.push(key); objects.set(key, { body, contentType, lastModified: new Date("2026-08-28T00:00:00Z") }); },
    async list(prefix) { return [...objects.entries()].filter(([key]) => key.startsWith(prefix)).map(([key, value]) => ({ key, lastModified: value.lastModified })); },
    async delete(keys) { keys.forEach((key) => objects.delete(key)); },
  };
}

function publishedChunk(repository, generation) {
  return [...repository.objects.entries()]
    .filter(([key]) => key.startsWith(`system-sitemaps/generations/${generation}/`))
    .map(([, object]) => object.body)
    .join("\n");
}

test("sitemap publishing rejects incomplete core catalog data", async () => {
  await assert.rejects(
    publishSitemap(request(), { prismaClient: populatedDb(0), repository: memoryRepository() }),
    (error) => error.code === "SITEMAP_SOURCE_INCOMPLETE" && error.status === 409,
  );
});

test("DekhoCampus sitemap SQL excludes Sarkari articles", async () => {
  const source = await readFile(new URL("../src/sitemap-publish.mjs", import.meta.url), "utf8");
  assert.equal((source.match(/`site_scope` = 'dekhocampus'/g) || []).length, 1);
});

test("sitemap source queries reject empty or whitespace-only slugs", async () => {
  const sql = [];
  const source = populatedDb();
  const prismaClient = {
    async $queryRawUnsafe(query) {
      sql.push(query);
      return source.$queryRawUnsafe(query);
    },
  };
  await publishSitemap(request(), { prismaClient, repository: memoryRepository() });
  const slugQueries = sql.filter((query) => /FROM `(?:colleges|courses|exams|articles|study_subjects|college_subjects)`/.test(query));
  assert.equal(slugQueries.length, 6);
  for (const query of slugQueries) assert.match(query, /`slug` IS NOT NULL AND TRIM\(`slug`\) <> ''/);
});

test("only tags shared by two distinct English articles enter the sitemap", async () => {
  const date = new Date("2026-08-27T10:00:00Z");
  const makeArticle = (slug, tags, language_code = "en") => ({
    slug, title: slug, tags, language_code, created_at: date, updated_at: date, content: "Article content",
  });
  const articleRows = [
    makeArticle("first-article", ["Shared Topic", "Shared Topic", "Single Topic"]),
    makeArticle("second-article", ["shared-topic", "Duplicate Slug"]),
    makeArticle("second-article", ["Duplicate Slug"]),
    makeArticle("hindi-article", ["Hindi Only"], "hi"),
  ];
  const repository = memoryRepository();
  const result = await publishSitemap(request(), { prismaClient: populatedDb(1, articleRows), repository });
  const chunk = publishedChunk(repository, result.generation);
  assert.match(chunk, /\/news\/tag\/shared-topic<\/loc>/);
  assert.doesNotMatch(chunk, /\/news\/tag\/(?:single-topic|duplicate-slug|hindi-only)<\/loc>/);
  assert.match(chunk, /\/news\/first-article<\/loc>/);
  assert.match(chunk, /\/news\/second-article<\/loc>/);
});

test("generated college-study placeholder families do not enter the sitemap", async () => {
  const base = populatedDb();
  const updated_at = new Date("2026-08-27T00:00:00Z");
  const prismaClient = {
    async $queryRawUnsafe(sql) {
      const rows = await base.$queryRawUnsafe(sql);
      const table = sql.match(/FROM `([^`]+)`/)?.[1];
      if (table === "college_programs") return [...rows, { slug: "seed-prog-mtech-4", updated_at }];
      if (table === "college_universities") return [
        ...rows,
        { slug: "seed-univ-238", program_slug: "btech", updated_at },
        { slug: "real-university", program_slug: "seed-prog-mtech-4", updated_at },
      ];
      if (table === "college_subjects") return [
        ...rows,
        { slug: "seed-subj-238", program_slug: "btech", university_slug: "sample-university", semester_num: 1, updated_at },
        { slug: "real-subject", program_slug: "btech", university_slug: "seed-univ-238", semester_num: 1, updated_at },
        { slug: "real-subject", program_slug: "seed-prog-mtech-4", university_slug: "real-university", semester_num: 1, updated_at },
      ];
      return rows;
    },
  };
  const repository = memoryRepository();
  const result = await publishSitemap(request(), { prismaClient, repository });
  const chunk = publishedChunk(repository, result.generation);
  assert.doesNotMatch(chunk, /\/college-study-material\/[^<]*seed-(?:prog|univ|subj)-/);
  assert.match(chunk, /\/college-study-material\/college_programs-sample<\/loc>/);
  assert.match(chunk, /\/college-study-material\/btech\/college_universities-sample<\/loc>/);
  assert.match(chunk, /\/college-study-material\/btech\/sample-university\/semester-1\/college_subjects-sample<\/loc>/);
});

test("empty and generated-resource subject pages stay out of the sitemap", async () => {
  const base = populatedDb();
  const prismaClient = {
    async $queryRawUnsafe(sql) {
      const table = sql.match(/FROM `([^`]+)`/)?.[1];
      if (table === "study_subjects") return [
        { id: "school-empty", slug: "empty-physics", class_num: 12, board_slug: "cbse" },
        { id: "school-placeholder", slug: "placeholder-physics", class_num: 12, board_slug: "cbse" },
        { id: "school-text", slug: "text-physics", class_num: 12, board_slug: "cbse" },
        { id: "school-ready", slug: "ready-physics", class_num: 12, board_slug: "cbse" },
      ];
      if (table === "study_resources") return [
        { subject_id: "school-empty", title: "Seed Resource 32 - NCERT", file_url: "https://example.com/seed.pdf" },
        { subject_id: "school-placeholder", title: "Physics practice paper", file_url: "https://placeholder.dekhocampus.com/paper.pdf" },
        { subject_id: "school-text", title: "Electricity worked example", file_url: "", content_html: "<p>" + "A current through a resistor produces a potential difference. ".repeat(4) + "</p>" },
        { subject_id: "school-ready", title: "Physics revision paper", file_url: "https://dekhocampus.com/storage/v1/object/public/study-material/revision.pdf" },
      ];
      if (table === "college_subjects") return [
        { id: "college-empty", slug: "empty-maths", semester_num: 1, program_slug: "btech", university_slug: "sample-university" },
        { id: "college-ready", slug: "ready-maths", semester_num: 1, program_slug: "btech", university_slug: "sample-university" },
      ];
      if (table === "college_resources") return [
        { subject_id: "college-empty", title: "Entry with no target", file_url: "", external_url: "", description: "Engineering mathematics studies derivatives and integrals. ".repeat(4) },
        { subject_id: "college-ready", title: "Maths notes", file_url: "", external_url: "https://aktu.ac.in/maths" },
      ];
      return base.$queryRawUnsafe(sql);
    },
  };
  const repository = memoryRepository();
  const result = await publishSitemap(request(), { prismaClient, repository });
  const chunk = publishedChunk(repository, result.generation);
  assert.doesNotMatch(chunk, /\/study-material\/class-12\/cbse\/empty-physics<\/loc>/);
  assert.doesNotMatch(chunk, /\/study-material\/class-12\/cbse\/placeholder-physics<\/loc>/);
  assert.match(chunk, /\/study-material\/class-12\/cbse\/text-physics<\/loc>/);
  assert.match(chunk, /\/study-material\/class-12\/cbse\/ready-physics<\/loc>/);
  assert.doesNotMatch(chunk, /\/college-study-material\/btech\/sample-university\/semester-1\/empty-maths<\/loc>/);
  assert.match(chunk, /\/college-study-material\/btech\/sample-university\/semester-1\/ready-maths<\/loc>/);
});

test("sitemap publishing leaves one Prisma connection free", async () => {
  const database = trackedDb();
  const result = await publishSitemap(request(), { prismaClient: database.client, repository: memoryRepository() });
  assert.equal(result.status, "published");
  assert.equal(database.peak(), 2);
  assert.deepEqual(result.source_counts, { colleges: 3, courses: 3, exams: 3, articles: 1 });
});

test("workflow publishing reads its immutable build seed instead of the large live generation", async () => {
  const repository = memoryRepository();
  const buildSeedSha = "a".repeat(40);
  const seedPrefix = `system-sitemaps/build-seeds/${buildSeedSha}`;
  repository.objects.set(`${seedPrefix}/sitemap.xml`, {
    body: '<?xml version="1.0"?><sitemapindex><sitemap><loc>https://dekhocampus.com/sitemap-1.xml</loc></sitemap></sitemapindex>',
  });
  repository.objects.set(`${seedPrefix}/sitemap-1.xml`, {
    body: '<?xml version="1.0"?><urlset><url><loc>https://dekhocampus.com/</loc></url><url><loc>https://dekhocampus.com/colleges</loc></url><url><loc>https://dekhocampus.com/courses</loc></url><url><loc>https://dekhocampus.com/exams</loc></url><url><loc>https://dekhocampus.com/colleges?state=Nowhere</loc></url><url><loc>https://dekhocampus.com/courses?duration=1-2</loc></url><url><loc>https://dekhocampus.com/exams?category=Unverified</loc></url><url><loc>https://dekhocampus.com/tools/build-owned-route</loc></url><url><loc>https://dekhocampus.com/news/tag/single-article-tag</loc></url><url><loc>https://dekhocampus.com/study-material/class-12/cbse/study_subjects-sample/study_chapters-sample</loc></url><url><loc>https://dekhocampus.com/college-study-material/btech/sample-university/semester-1</loc></url><url><loc>https://dekhocampus.com/college-study-material/seed-prog-mtech-4/seed-univ-238/semester-6/seed-subj-238</loc></url></urlset>',
  });

  const result = await publishSitemap(request({ build_seed_sha: buildSeedSha }), {
    prismaClient: populatedDb(),
    repository,
  });

  assert.equal(result.status, "published");
  assert.deepEqual(repository.reads.slice(0, 2), [`${seedPrefix}/sitemap.xml`, `${seedPrefix}/sitemap-1.xml`]);
  assert.equal(repository.reads.includes("system-sitemaps/public/sitemap.xml"), false);
  const chunk = publishedChunk(repository, result.generation);
  assert.match(chunk, /\/tools\/build-owned-route/);
  for (const root of ["colleges", "courses", "exams"]) {
    assert.match(chunk, new RegExp(`/${root}<\\/loc>`));
    assert.doesNotMatch(chunk, new RegExp(`/${root}\\?`));
  }
  assert.doesNotMatch(chunk, /\/news\/tag\/single-article-tag/);
  assert.doesNotMatch(chunk, /\/study-material\/class-12\/cbse\/study_subjects-sample\/study_chapters-sample/);
  assert.doesNotMatch(chunk, /\/college-study-material\/btech\/sample-university\/semester-1<\/loc>/);
  assert.doesNotMatch(chunk, /\/college-study-material\/seed-prog-mtech-4\//);
});

test("an incomplete immutable build seed leaves the live sitemap pointer unchanged", async () => {
  const repository = memoryRepository();
  const buildSeedSha = "b".repeat(40);
  const seedPrefix = `system-sitemaps/build-seeds/${buildSeedSha}`;
  const originalRoot = repository.objects.get("system-sitemaps/public/sitemap.xml").body;
  repository.objects.set(`${seedPrefix}/sitemap.xml`, {
    body: '<?xml version="1.0"?><sitemapindex><sitemap><loc>https://dekhocampus.com/sitemap-1.xml</loc></sitemap></sitemapindex>',
  });

  await assert.rejects(
    publishSitemap(request({ build_seed_sha: buildSeedSha }), { prismaClient: populatedDb(), repository }),
    (error) => error.code === "SITEMAP_SEED_INCOMPLETE" && error.status === 503,
  );
  assert.equal(repository.objects.get("system-sitemaps/public/sitemap.xml").body, originalRoot);
  assert.deepEqual(repository.writes, []);
});

test("build seed identifiers cannot escape the immutable sitemap prefix", async () => {
  const repository = memoryRepository();
  await assert.rejects(
    publishSitemap(request({ build_seed_sha: "../../public" }), { prismaClient: populatedDb(), repository }),
    (error) => error.code === "INVALID_SITEMAP_SEED" && error.status === 400,
  );
  assert.deepEqual(repository.writes, []);
});

test("sitemap publishing replaces the root index with AWS-backed immutable chunks", async () => {
  const repository = memoryRepository();
  const result = await publishSitemap(request({ target: "https://dekhocampus.com" }), {
    prismaClient: populatedDb(),
    repository,
    now: new Date("2026-08-28T00:00:00Z").getTime(),
  });
  assert.equal(result.status, "published");
  assert.ok(result.url_count > 20);
  assert.equal(result.sitemap_url, "https://dekhocampus.com/sitemap.xml");
  const index = repository.objects.get("system-sitemaps/public/sitemap.xml").body;
  assert.match(index, /https:\/\/dekhocampus\.com\/news-sitemap\.xml/);
  assert.match(index, /https:\/\/dekhocampus\.com\/sitemap-0\.xml/);
  assert.match(index, new RegExp(`/sitemap-files/${result.generation}/colleges-1\\.xml`));
  assert.match(index, new RegExp(`/sitemap-files/${result.generation}/courses-1\\.xml`));
  assert.match(index, new RegExp(`/sitemap-files/${result.generation}/exams-1\\.xml`));
  for (const filename of ["colleges-1.xml", "courses-1.xml", "exams-1.xml"]) {
    const response = await readPublishedSitemap(new Request(`https://dekhocampus.com/sitemap-files/${result.generation}/${filename}`), { repository });
    assert.equal(response.status, 200);
    assert.match(response.headers.get("content-type"), /application\/xml/);
    const xml = await response.text();
    const root = filename.split("-")[0];
    assert.match(xml, new RegExp(`https://dekhocampus\\.com/${root}(?:/|\\?)`));
    assert.doesNotMatch(xml, new RegExp(`https://dekhocampus\\.com/(?:${["colleges", "courses", "exams"].filter((name) => name !== root).join("|")})(?:/|\\?)`));
  }
  const chunk = publishedChunk(repository, result.generation);
  assert.match(chunk, /\/colleges\/colleges-sample-101<\/loc>/);
  assert.match(chunk, /\/courses\/courses-sample-101<\/loc>/);
  assert.match(chunk, /\/exams\/exams-sample-101<\/loc>/);
  assert.match(chunk, /xmlns:image="http:\/\/www\.google\.com\/schemas\/sitemap-image\/1\.1"/);
  assert.match(chunk, /<image:loc>https:\/\/cdn\.dekhocampus\.com\/news\/sample\.webp<\/image:loc>/);
  assert.match(chunk, /<image:loc>https:\/\/cdn\.dekhocampus\.com\/news\/inline-campus\.jpg<\/image:loc>/);
  assert.match(chunk, /<image:loc>https:\/\/dekhocampus\.com\/storage\/v1\/object\/public\/admin-uploads\/logos\/sample\.webp<\/image:loc>/);
  assert.doesNotMatch(chunk, /<(?:changefreq|priority)>/);
  assert.doesNotMatch(chunk, /youtube\.com|Campus tour/);
  assert.doesNotMatch(chunk, /news\/tag\/https|aws-origin\.dekhocampus\.com/);
  assert.doesNotMatch(chunk, /\/(?:colleges|courses|exams)\?/);
  assert.doesNotMatch(chunk, /\/colleges\/colleges-sample-101\/courses<\/loc>/);
  assert.equal((chunk.match(/\/colleges\/colleges-sample-101\/[^<]+<\/loc>/g) || []).length, 0);
  assert.doesNotMatch(chunk, /\/colleges\/colleges-sample-101\/(?:reviews|contact)<\/loc>/);
  assert.doesNotMatch(chunk, /\/courses\/courses-sample-101\//);
  assert.match(chunk, /\/exams\/exams-sample-101\/answer-key/);
  assert.match(chunk, /\/exams\/exams-sample-101\/sample-paper/);
  assert.doesNotMatch(chunk, /\/exams\/exams-sample-101\/(?:overview|highlights|results)<\/loc>/);
  assert.match(chunk, /\/exams\/exams-sample-101\/(?:colleges|faq)<\/loc>/);
  assert.doesNotMatch(chunk, /\/exams\/exams-sample-102\/answer-key<\/loc>/);
  assert.doesNotMatch(chunk, /\/exams\/exams-sample-102\/sample-paper/);
  assert.doesNotMatch(chunk, /\/exams\/exams-sample-101\/15-minute-preparation-tips/);
  assert.match(chunk, /\/study-material\/class-12\/cbse\/study_subjects-sample<\/loc>/);
  assert.match(chunk, /\/college-study-material\/btech\/college_universities-sample<\/loc>/);
  assert.match(chunk, /\/college-study-material\/btech\/sample-university\/semester-1\/college_subjects-sample<\/loc>/);
  assert.doesNotMatch(chunk, /\/college-study-material\/btech\/sample-university\/semester-1<\/loc>/);
  assert.doesNotMatch(chunk, /\/study-material\/class-12\/cbse\/study_subjects-sample\/study_chapters-sample<\/loc>/);
  assert.match(chunk, /\/colleges\/top-engineering-colleges-in-india/);
  assert.match(chunk, /\/courses\/top-online-courses-in-india/);
  assert.match(chunk, /\/exams\/top-national-entrance-exams-in-india/);
  const newsSitemap = repository.objects.get("system-sitemaps/public/news-sitemap.xml")?.body || "";
  assert.match(newsSitemap, /xmlns:news="http:\/\/www\.google\.com\/schemas\/sitemap-news\/0\.9"/);
  assert.match(newsSitemap, /<news:name>DekhoCampus<\/news:name>/);
  assert.match(newsSitemap, /<news:title>Articles sample<\/news:title>/);
  assert.equal(result.news_url_count, 1);
  assert.match(repository.objects.get("system-sitemaps/public/sitemap-0.xml")?.body || "", /\/news\/articles-sample<\/loc>/);
  assert.equal(result.news_feed_url, "https://dekhocampus.com/news-feed.xml");
  const newsFeed = repository.objects.get("system-sitemaps/public/news-feed.xml")?.body || "";
  assert.match(newsFeed, /<rss version="2\.0"/);
  assert.match(newsFeed, /<title>Articles sample<\/title>/);
  assert.match(newsFeed, /<media:content url="https:\/\/cdn\.dekhocampus\.com\/news\/sample\.webp"/);
  assert.equal(result.removed_objects, 1);
  assert.ok(result.image_count > 0);
  assert.equal(result.filter_url_count, 0);
  assert.equal(repository.writes.at(-1), "system-sitemaps/public/sitemap.xml");
  assert.ok(repository.writes.indexOf("system-sitemaps/public/manifest.json") < repository.writes.indexOf("system-sitemaps/public/sitemap.xml"));
  assert.equal(repository.objects.has("system-sitemaps/generations/old-generation/sitemap-1.xml"), false);
});

test("published sitemap files are served with XML cache headers", async () => {
  const repository = memoryRepository();
  const response = await readPublishedSitemap(new Request("https://example.com/sitemap.xml"), { repository });
  assert.equal(response.status, 200);
  assert.match(response.headers.get("content-type"), /xml/);
  assert.match(await response.text(), /<urlset>/);
});

test("published Google News sitemap is served from the public sitemap store", async () => {
  const repository = memoryRepository();
  repository.objects.set("system-sitemaps/public/news-sitemap.xml", { body: '<?xml version="1.0"?><urlset xmlns:news="http://www.google.com/schemas/sitemap-news/0.9"></urlset>' });
  const response = await readPublishedSitemap(new Request("https://dekhocampus.com/news-sitemap.xml"), { repository });
  assert.equal(response.status, 200);
  assert.match(await response.text(), /sitemap-news/);
});

test("live recent sitemap includes newly active content without a full catalog rebuild", async () => {
  const now = new Date("2026-09-23T12:00:00Z").getTime();
  const articles = [
    { slug: "new-story", title: "New story", site_scope: "dekhocampus", status: "Published", is_active: true, created_at: new Date(now - 60_000), updated_at: new Date(now - 60_000) },
    { slug: "older-draft-now-live", title: "Older draft now live", site_scope: "dekhocampus", status: "Published", is_active: true, created_at: new Date(now - 7 * 86_400_000), updated_at: new Date(now - 30_000) },
    { slug: "private-draft", title: "Private draft", site_scope: "dekhocampus", status: "Draft", is_active: false, created_at: new Date(now - 60_000), updated_at: new Date(now - 60_000) },
    { slug: "sarkari-story", title: "Sarkari story", site_scope: "sarkari", status: "Published", is_active: true, created_at: new Date(now - 60_000), updated_at: new Date(now - 60_000) },
  ];
  const prismaClient = { articles: { async findMany({ where, orderBy, take }) {
    return articles
      .filter((article) => article.site_scope === where.site_scope && article.status === where.status && article.is_active === where.is_active)
      .filter((article) => !where.created_at || article.created_at >= where.created_at.gte)
      .sort((left, right) => right[Object.keys(orderBy[0])[0]].getTime() - left[Object.keys(orderBy[0])[0]].getTime())
      .slice(0, take);
  } } };
  const emptyEntities = ["colleges", "courses", "exams", "scholarships", "career_profiles", "jobs", "landing_pages", "promoted_programs", "authors"];
  for (const name of emptyEntities) prismaClient[name] = { async findMany() { return []; } };
  prismaClient.colleges.findMany = async () => [{ slug: "new-college", short_id: 101, updated_at: new Date(now - 10_000) }];
  prismaClient.courses.findMany = async () => [{ slug: "new-course", short_id: 202, updated_at: new Date(now - 20_000) }];
  prismaClient.exams.findMany = async () => [{ slug: "new-exam", short_id: 303, updated_at: new Date(now - 30_000) }];
  prismaClient.scholarships.findMany = async ({ where }) => {
    assert.deepEqual(where, { is_active: true });
    return [{ slug: "new-scholarship", updated_at: new Date(now - 40_000) }];
  };

  const recent = await readPublishedSitemap(new Request("https://dekhocampus.com/sitemap-0.xml"), { prismaClient, now });
  const recentXml = await recent.text();
  assert.equal(recent.status, 200);
  assert.match(recent.headers.get("cache-control"), /max-age=30/);
  assert.match(recentXml, /\/news\/new-story<\/loc>/);
  assert.match(recentXml, /\/news\/older-draft-now-live<\/loc>/);
  assert.match(recentXml, /\/colleges\/new-college-101<\/loc>/);
  assert.match(recentXml, /\/courses\/new-course-202<\/loc>/);
  assert.match(recentXml, /\/exams\/new-exam-303<\/loc>/);
  assert.match(recentXml, /\/scholarships\/new-scholarship<\/loc>/);
  assert.doesNotMatch(recentXml, /private-draft|sarkari-story/);

  const news = await readPublishedSitemap(new Request("https://dekhocampus.com/news-sitemap.xml"), { prismaClient, now });
  const newsXml = await news.text();
  assert.match(newsXml, /\/news\/new-story<\/loc>/);
  assert.doesNotMatch(newsXml, /older-draft-now-live|private-draft|sarkari-story/);
});

test("published RSS news feed is served from the public sitemap store", async () => {
  const repository = memoryRepository();
  repository.objects.set("system-sitemaps/public/news-feed.xml", { body: '<?xml version="1.0"?><rss version="2.0"><channel></channel></rss>', contentType: "application/rss+xml; charset=utf-8" });
  const response = await readPublishedSitemap(new Request("https://dekhocampus.com/news-feed.xml"), { repository });
  assert.equal(response.status, 200);
  assert.match(response.headers.get("content-type"), /rss\+xml/);
  assert.match(await response.text(), /<rss/);
});

test("missing submitted generation chunks fall back to the current matching chunk", async () => {
  const repository = memoryRepository();
  const currentGeneration = "11111111-1111-4111-8111-111111111111";
  repository.objects.set("system-sitemaps/public/sitemap.xml", {
    body: `<?xml version="1.0"?><sitemapindex><sitemap><loc>https://dekhocampus.com/sitemap-files/${currentGeneration}/sitemap-1.xml</loc></sitemap></sitemapindex>`,
  });
  repository.objects.set(`system-sitemaps/generations/${currentGeneration}/sitemap-1.xml`, {
    body: '<?xml version="1.0"?><urlset><url><loc>https://dekhocampus.com/</loc></url></urlset>',
  });
  const response = await readPublishedSitemap(new Request("https://dekhocampus.com/sitemap-files/22222222-2222-4222-8222-222222222222/sitemap-1.xml"), { repository });
  assert.equal(response.status, 200);
  assert.match(await response.text(), /<urlset>/);
});
