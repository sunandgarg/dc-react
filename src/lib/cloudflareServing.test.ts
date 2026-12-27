import { afterEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import worker from "../../public/_worker.js";
import { courseStreams, examCategories } from "@/data/indianLocations";

const shellHtml = readFileSync("index.html", "utf8");
const routeConfig = JSON.parse(readFileSync("public/_routes.json", "utf8"));
const env = { ASSETS: { fetch: async () => new Response(shellHtml, { headers: { "content-type": "text/html" } }) } };
const context = { waitUntil: () => undefined };
const routes = ["/news/existing-article", "/colleges/existing-college-12345", "/courses/existing-course-12345", "/exams/existing-exam-12345"];
const serve = (path: string) => worker.fetch(new Request(`https://dekhocampus.com${path}`), env, context);
const rowsResponse = (rows: unknown) => new Response(JSON.stringify(rows), { headers: { "content-type": "application/json" } });

afterEach(() => { vi.restoreAllMocks(); vi.useRealTimers(); });

describe("Cloudflare serving failure classification", () => {
  it("redirects the corrected Amity article slug before looking up the old page", async () => {
    const response = await serve("/news/amity-noida-btech-ai-data-science-2027-eligibility-curriculu");
    expect(response.status).toBe(301);
    expect(response.headers.get("location")).toBe("https://dekhocampus.com/news/amity-noida-btech-ai-data-science-2027-eligibility");
  });
  it("routes only the configured document families and API endpoints through the Worker", () => {
    const helperRoutes = [
      "tools", "resources", "cat-universe", "eligibility-checker",
      "college-predictor", "lock-target", "achieve-target", "roadmap",
      "dream-college-roadmap",
    ].flatMap((root) => [`/${root}`, `/${root}/*`]);
    expect(routeConfig.include).toEqual(["/api/blog-agent-cron", "/v1/functions/lp-enquiry", "/sitemap.xml", "/sitemap-index.xml", "/sitemap-0.xml", "/sitemap-files/*", "/news-sitemap.xml", "/news/*", "/share-image/*", "/storage/v1/object/public", "/colleges", "/colleges/*", "/courses", "/courses/*", "/exams", "/exams/*", "/study-material/*", "/college-study-material/*", "/lp", "/lp/*", "/lp.html", "/sitemap-admissions.xml", "/lpu", "/lpu/", "/cucet", "/cucet/", "/cucet-data/*", ...helperRoutes]);
    expect(readFileSync("public/_redirects", "utf8")).not.toContain("/* /index.html 200");
    expect(readFileSync("public/_headers", "utf8")).toMatch(/\/news\/\*\s+Cache-Control: no-cache, no-store, must-revalidate/);
    expect(routeConfig.exclude).toEqual([]);
  });
  it("serves the standalone LPU page at /lpu without the app shell", async () => {
    const landingHtml = readFileSync("public/lpu/index.html", "utf8");
    const assetFetch = vi.fn(async (_request: Request) => new Response(landingHtml, { headers: { "content-type": "text/html" } }));
    const response = await worker.fetch(new Request("https://dekhocampus.com/lpu"), { ASSETS: { fetch: assetFetch } }, context);
    expect(new URL(assetFetch.mock.calls[0][0].url).pathname).toBe("/lpu/index.html");
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-cache, no-store, must-revalidate");
    expect(await response.text()).toContain("https://aws-origin.dekhocampus.com/storage/v1/object/public/ad-images/lpu/lp-resources/css/lp-style.css");
  });
  it("serves the standalone CUCET page at /cucet", async () => {
    const landingHtml = readFileSync("public/cucet/index.html", "utf8");
    const assetFetch = vi.fn(async (_request: Request) => new Response(landingHtml, { headers: { "content-type": "text/html" } }));
    const response = await worker.fetch(new Request("https://dekhocampus.com/cucet"), { ASSETS: { fetch: assetFetch } }, context);
    expect(new URL(assetFetch.mock.calls[0][0].url).pathname).toBe("/cucet/index.html");
    expect(response.status).toBe(200);
    expect(await response.text()).toContain("CUCET Application Form <span>2027</span>");
  });
  it("only proxies the CUCET program finder methods", async () => {
    const upstream = vi.spyOn(globalThis, "fetch").mockResolvedValue(rowsResponse({ d: "<option>Engineering</option>" }));
    const request = new Request("https://dekhocampus.com/cucet-data/DisplayStreams", { method: "POST", body: "{Type:'',Campus:'CU'}" });
    const response = await worker.fetch(request, env, context);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ d: "<option>Engineering</option>" });
    expect(String(upstream.mock.calls[0][0])).toBe("https://cucet.cuchd.in/index.aspx/DisplayStreams");
    expect(upstream.mock.calls[0][1]?.body).toBe("{Type:'',Campus:'CU'}");
    expect((await serve("/cucet-data/Unknown")).status).toBe(404);
    expect((await serve("/cucet-data/DisplayPrograms")).status).toBe(405);
    expect(upstream).toHaveBeenCalledOnce();
  });
  it("recovers valid document routes when Pages has a static 404 fallback", async () => {
    const fallback = shellHtml;
    const pagesEnv = { ASSETS: { fetch: async (request: Request) => new URL(request.url).pathname === "/"
      ? new Response(shellHtml, { headers: { "content-type": "text/html" } })
      : new Response(fallback, { status: 404, headers: { "content-type": "text/html" } }) } };
    const valid = await worker.fetch(new Request("https://dekhocampus.com/about-us"), pagesEnv, context);
    const landing = await worker.fetch(new Request("https://dekhocampus.com/ad/jee-main-2027"), pagesEnv, context);
    expect(landing.status).toBe(200);
    const missing = await worker.fetch(new Request("https://dekhocampus.com/not-a-real-page"), pagesEnv, context);
    const missingFile = await worker.fetch(new Request("https://dekhocampus.com/assets/missing.js"), pagesEnv, context);
    expect(valid.status).toBe(200);
    expect(missing.status).toBe(404);
    expect(missingFile.status).toBe(404);
    expect(missingFile.headers.get("cache-control")).not.toContain("immutable");
  });
  it.each(["/not-a-real-page", "/about-us/not-a-real-page", "/news/not-a-real-page/extra"])('returns a real, navigable HTML 404 for unknown routes: %s', async (route) => {
    const response = await serve(route);
    const html = await response.text();
    expect(response.status).toBe(404);
    expect(html).toContain('content="noindex, follow, noarchive"');
    expect(html).toContain("<h1>Oops! Page not found</h1>");
    expect(html).toContain('<a href="/">Return to Home</a>');
    expect(html).toContain("<header");
    expect(html).toContain("<footer");
    expect(html).not.toContain("Discover Your Ideal Path");
  });
  it.each([
    "/colleges/existing-college-12345/not-a-tab",
    "/courses/existing-course-12345/not-a-tab",
    "/exams/existing-exam-12345/not-a-tab",
  ])("returns a real noindex 404 for an unknown entity tab: %s", async (route) => {
    const api = vi.spyOn(globalThis, "fetch");
    const response = await serve(route);
    const html = await response.text();
    expect(response.status).toBe(404);
    expect(html).toContain('content="noindex, follow, noarchive"');
    expect(html).toContain("<h1>Oops! Page not found</h1>");
    expect(api).not.toHaveBeenCalled();
  });
  it.each([
    ["/colleges/existing-college-12345/gallery", "/colleges/existing-college-12345"],
    ["/courses/existing-course-12345/fees", "/courses/existing-course-12345"],
    ["/exams/existing-exam-12345/syllabus", "/exams/existing-exam-12345/syllabus"],
  ])("keeps a valid entity tab and its preferred canonical: %s", async (route, canonicalPath) => {
    const slug = route.split("/")[2].replace(/-12345$/, "");
    vi.spyOn(globalThis, "fetch").mockImplementation(async () => rowsResponse([{
      slug, short_id: 12345, name: "Existing entity", description: "Specific details for the existing page.",
      syllabus: ["Current exam syllabus topics and sections"],
    }]));
    const response = await serve(route);
    const html = await response.text();
    expect(response.status).toBe(200);
    expect(html).toContain(`rel="canonical" href="https://dekhocampus.com${canonicalPath}"`);
    expect(html).toContain('content="index, follow');
  });
  it("keeps a real static deep link live", async () => {
    const response = await serve("/about-us");
    expect(response.status).toBe(200);
    expect(await response.text()).toContain('content="index, follow');
  });
  it("keeps a one-article tag archive readable but out of the index", async () => {
    const api = vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const query = new URL(String(input)).searchParams;
      return rowsResponse(query.get("or")?.includes('tags.cs.["admissions calendar"]')
        ? [{ slug: "admissions-story", title: "Admissions story", created_at: "2026-12-20T00:00:00Z" }]
        : []);
    });
    const response = await serve("/news/tag/admissions-calendar");
    const html = await response.text();
    expect(response.status).toBe(200);
    expect(html).toContain('<h1>Admissions Calendar News and Updates</h1>');
    expect(html).toContain('<a href="/news/admissions-story">Admissions story</a>');
    expect(html).toContain('rel="canonical" href="https://dekhocampus.com/news/tag/admissions-calendar"');
    expect(html).toContain('content="noindex, follow, noarchive"');
    expect(html).not.toContain("Discover Your Ideal Path");
    const query = new URL(String(api.mock.calls[0][0])).searchParams;
    expect(query.get("limit")).toBe("11");
    expect(query.getAll("or")).toContain("(language_code.eq.en,language_code.is.null)");
  });
  it("indexes only matching English articles, including legacy rows without a language code", async () => {
    const records = [
      { slug: "admissions-story", title: "Admissions story", tags: ["admissions calendar"], language_code: null, created_at: "2026-12-20T00:00:00Z" },
      { slug: "admissions-deadline", title: "Admissions deadline", tags: ["admissions calendar"], language_code: "en", created_at: "2026-12-19T00:00:00Z" },
      { slug: "unrelated-story", title: "Unrelated story", tags: ["engineering"], language_code: "en", created_at: "2026-12-18T00:00:00Z" },
      { slug: "hindi-story", title: "Hindi story", tags: ["admissions calendar"], language_code: "hi", created_at: "2026-12-17T00:00:00Z" },
    ];
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const groups = new URL(String(input)).searchParams.getAll("or");
      const hasTagFilter = groups.some((group) => group.includes('tags.cs.["admissions calendar"]'));
      const hasEnglishFilter = groups.includes("(language_code.eq.en,language_code.is.null)");
      return rowsResponse(records.filter((row) => hasTagFilter && row.tags.includes("admissions calendar")
        && hasEnglishFilter && (row.language_code === "en" || row.language_code === null)));
    });
    const response = await serve("/news/tag/admissions-calendar");
    const html = await response.text();
    expect(response.status).toBe(200);
    expect(html).toContain('content="index, follow');
    expect(html).toContain('<a href="/news/admissions-story">Admissions story</a>');
    expect(html).toContain('<a href="/news/admissions-deadline">Admissions deadline</a>');
    expect(html).not.toContain("Unrelated story");
    expect(html).not.toContain("Hindi story");
  });
  it("keeps a paginated tag view noindex with the clean first-page canonical", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(rowsResponse([
      { slug: "older-story", title: "Older story", created_at: "2026-11-20T00:00:00Z" },
    ]));
    const response = await serve("/news/tag/admissions-calendar?page=2");
    const html = await response.text();
    expect(response.status).toBe(200);
    expect(html).toContain('content="noindex, follow, noarchive"');
    expect(html).toContain('rel="canonical" href="https://dekhocampus.com/news/tag/admissions-calendar"');
    expect(html).toContain('href="/news/tag/admissions-calendar">Newer articles</a>');
  });
  it("returns a real 404 for a tag archive without matching articles", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(rowsResponse([]));
    const response = await serve("/news/tag/no-matching-stories");
    const html = await response.text();
    expect(response.status).toBe(404);
    expect(html).toContain('content="noindex, follow, noarchive"');
    expect(html).not.toContain("Articles tagged No Matching Stories");
  });

  it("prerenders school subject and chapter paths with the subject canonical", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const { pathname } = new URL(String(input));
      const rows = pathname.endsWith("/study_boards") ? [{ slug: "cbse", name: "CBSE" }]
        : pathname.endsWith("/study_subjects") ? [{ id: "subject-1", slug: "physics", name: "Physics", description: "Electricity and optics preparation." }]
          : pathname.endsWith("/study_chapters") ? [{ id: "chapter-1", slug: "electricity", name: "Current Electricity", description: "Circuit problems." }]
            : pathname.endsWith("/study_resources") ? [{ title: "CBSE Physics sample paper", chapter_id: "chapter-1", file_url: "https://dekhocampus.com/storage/v1/object/public/study-material/cbse-physics.pdf" }] : [];
      return rowsResponse(rows);
    });
    const response = await serve("/study-material/class-12/cbse/physics/electricity");
    const html = await response.text();
    expect(response.status).toBe(200);
    expect(html).toContain('rel="canonical" href="https://dekhocampus.com/study-material/class-12/cbse/physics"');
    expect(html).toContain("<h1>Class 12 Physics</h1>");
    expect(html).toContain("Current Electricity");
    expect(html).toContain("CBSE Physics sample paper");
    expect(html).toContain('<a href="https://dekhocampus.com/storage/v1/object/public/study-material/cbse-physics.pdf">CBSE Physics sample paper</a>');
    expect(html).not.toContain("Discover Your Ideal Path");
    expect(html).toContain("Class 12 Physics Study Material for CBSE | DekhoCampus");
    expect(html).not.toContain("Last 10 Year Papers");
    expect((html.match(/rel="canonical"/g) || []).length).toBe(1);
  });

  it("hides mechanical school seeds and does not index a subject with no useful material", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const pathname = new URL(String(input)).pathname;
      return rowsResponse(pathname.endsWith("/study_boards") ? [{ slug: "cbse", name: "CBSE" }]
        : pathname.endsWith("/study_subjects") ? [{ id: "physics-id", slug: "physics", name: "Physics", description: "Physics subject" }]
          : pathname.endsWith("/study_chapters") ? [{ id: "seed-chapter-1", slug: "physics-ch-1", name: "Chapter 1 - Physics Topic 1", description: "Seed topic" }]
            : pathname.endsWith("/study_resources") ? [
              { title: "Seed Resource 342 - NCERT", file_url: "" },
              { title: "Physics example paper", file_url: "https://example.com/seed/resource-7.pdf" },
            ] : []);
    });
    const subject = await serve("/study-material/class-12/cbse/physics");
    const html = await subject.text();
    expect(subject.status).toBe(200);
    expect(html).toContain('content="noindex, follow, noarchive"');
    expect(html).not.toContain("Chapter 1 - Physics Topic 1");
    expect(html).not.toContain("Seed Resource 342 - NCERT");
    expect(html).not.toContain("Physics example paper");
    const chapter = await serve("/study-material/class-12/cbse/physics/physics-ch-1");
    expect(chapter.status).toBe(404);
    expect(await chapter.text()).toContain('content="noindex, follow, noarchive"');
  });

  it("omits short unsupported chapters while retaining substantive chapters", async () => {
    const explanation = "This Class 12 chapter explains the underlying principles, gives worked examples, and shows how to apply the key equations to examination questions. ".repeat(2);
    const shortChapters = Array.from({ length: 8 }, (_, index) => ({
      id: `legacy-${index + 1}`, slug: `legacy-topic-${index + 1}`,
      name: `Old topic ${index + 1}`, description: "A short overview.",
    }));
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const pathname = new URL(String(input)).pathname;
      return rowsResponse(pathname.endsWith("/study_boards") ? [{ slug: "cbse", name: "CBSE" }]
        : pathname.endsWith("/study_subjects") ? [{ id: "physics-id", slug: "physics", name: "Physics", description: "Class 12 Physics." }]
          : pathname.endsWith("/study_chapters") ? [
            ...shortChapters,
            { id: "chapter-electrostatics", slug: "electrostatics", name: "Electrostatics", description: explanation },
            { id: "chapter-optics", slug: "ray-optics", name: "Ray Optics", description: "Ray optics notes." },
          ]
            : pathname.endsWith("/study_resources") ? [
              ...shortChapters.map((chapter) => ({
                title: `Unlinked notes ${chapter.id}`, chapter_id: chapter.id, file_url: "https://example.edu/sample.pdf",
              })),
              { title: "Ray Optics worked notes", chapter_id: "chapter-optics", file_url: "", content_html: explanation },
            ] : []);
    });
    const subject = await serve("/study-material/class-12/cbse/physics");
    const html = await subject.text();
    expect(subject.status).toBe(200);
    expect(html).toContain("Electrostatics");
    expect(html).toContain("Ray Optics");
    expect(html).not.toContain("Old topic");
    expect(html).not.toContain("Unlinked notes");
    const unsupported = await serve("/study-material/class-12/cbse/physics/legacy-topic-1");
    expect(unsupported.status).toBe(404);
    expect(await unsupported.text()).toContain('content="noindex, follow, noarchive"');
    const supported = await serve("/study-material/class-12/cbse/physics/electrostatics");
    expect(supported.status).toBe(200);
  });

  it("keeps substantive school explanations indexable without inventing downloads", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const pathname = new URL(String(input)).pathname;
      return rowsResponse(pathname.endsWith("/study_boards") ? [{ slug: "cbse", name: "CBSE" }]
        : pathname.endsWith("/study_subjects") ? [{ id: "physics-id", slug: "physics", name: "Physics", description: "This class covers motion, electricity and optics. Work through each derivation, check the units in every equation, and compare the diagrams with the prescribed school textbook before solving practice questions." }]
          : pathname.endsWith("/study_resources") ? [{ title: "Unlinked worksheet", file_url: "", description: "" }] : []);
    });
    const response = await serve("/study-material/class-12/cbse/physics");
    const html = await response.text();
    expect(response.status).toBe(200);
    expect(html).toContain('content="index, follow');
    expect(html).not.toContain("Unlinked worksheet");
  });

  it("validates college study records and keeps semester navigation on the university canonical", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const { pathname } = new URL(String(input));
      const rows = pathname.endsWith("/college_programs") ? [{ slug: "btech", name: "B.Tech", short_description: "Engineering subjects" }]
        : pathname.endsWith("/college_universities") ? [{ slug: "aktu", name: "Dr A.P.J. Abdul Kalam Technical University", short_name: "AKTU", description: "Engineering university" }]
          : pathname.endsWith("/college_semesters") ? [{ semester_num: 1, title: "Semester 1", description: "Foundational subjects" }]
            : pathname.endsWith("/college_subjects") ? [{ id: "subject-1", slug: "physics", name: "Engineering Physics", code: "BAS-101", description: "Core concepts" }]
              : pathname.endsWith("/college_resources") ? [{ title: "Physics notes", description: "Unit 1", file_url: "https://dekhocampus.com/storage/v1/object/public/study-material/physics-notes.pdf" }] : [];
      return rowsResponse(rows);
    });
    const semester = await serve("/college-study-material/btech/aktu/semester-1");
    const semesterHtml = await semester.text();
    expect(semester.status).toBe(200);
    expect(semesterHtml).toContain('rel="canonical" href="https://dekhocampus.com/college-study-material/btech/aktu"');
    expect(semesterHtml).toContain("Engineering Physics");
    expect(semesterHtml).toContain("Foundational subjects");
    const subject = await serve("/college-study-material/btech/aktu/semester-1/physics");
    const subjectHtml = await subject.text();
    expect(subject.status).toBe(200);
    expect(subjectHtml).toContain('rel="canonical" href="https://dekhocampus.com/college-study-material/btech/aktu/semester-1/physics"');
    expect(subjectHtml).toContain("<h1>Engineering Physics</h1>");
    expect(subjectHtml).toContain("Physics notes");
    expect(subjectHtml).toContain('<a href="https://dekhocampus.com/storage/v1/object/public/study-material/physics-notes.pdf">Physics notes</a>');
    expect(subjectHtml).toContain("Engineering Physics - AKTU B.Tech Semester 1 | DekhoCampus");
    expect(subjectHtml).not.toContain("Notes & PYQs | DekhoCampus");
    expect((subjectHtml.match(/rel="canonical"/g) || []).length).toBe(1);
  });

  it("does not index an empty college subject or promote an unlinked resource as a download", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const pathname = new URL(String(input)).pathname;
      return rowsResponse(pathname.endsWith("/college_programs") ? [{ slug: "btech", name: "B.Tech" }]
        : pathname.endsWith("/college_universities") ? [{ slug: "aktu", name: "AKTU" }]
          : pathname.endsWith("/college_semesters") ? [{ semester_num: 1, title: "Semester 1" }]
            : pathname.endsWith("/college_subjects") ? [{ id: "math-id", slug: "engineering-maths", name: "Engineering Maths", description: "" }]
              : pathname.endsWith("/college_resources") ? [
                { title: "Question paper", description: "", file_url: "", external_url: "javascript:alert(1)" },
                { title: "Sample notes", description: "", file_url: "https://placeholder.dekhocampus.com/sample.pdf", external_url: "" },
                { title: "Sample PDF", description: "", file_url: "https://www.africau.edu/images/default/sample.pdf", external_url: "" },
              ] : []);
    });
    const response = await serve("/college-study-material/btech/aktu/semester-1/engineering-maths");
    const html = await response.text();
    expect(response.status).toBe(200);
    expect(html).toContain('content="noindex, follow, noarchive"');
    expect(html).not.toContain("Question paper");
    expect(html).not.toContain("Sample notes");
    expect(html).not.toContain("Sample PDF");
    expect(html).not.toContain("javascript:alert");
  });

  it("does not make fabricated seed study records indexable", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const pathname = new URL(String(input)).pathname;
      if (pathname.endsWith("/college_programs")) return rowsResponse([{ slug: "seed-prog-1", name: "Seed Programme" }]);
      if (pathname.endsWith("/college_universities")) return rowsResponse([{ slug: "seed-univ-1", name: "Seed University" }]);
      if (pathname.endsWith("/college_semesters")) return rowsResponse([{ semester_num: 1, title: "Semester 1" }]);
      if (pathname.endsWith("/college_subjects")) return rowsResponse([{ id: "seed-id", slug: "seed-subj-1", name: "Seed Subject" }]);
      return rowsResponse([]);
    });
    const response = await serve("/college-study-material/seed-prog-1/seed-univ-1/semester-1/seed-subj-1");
    expect(response.status).toBe(200);
    expect(await response.text()).toContain('content="noindex, follow, noarchive"');
  });

  it("returns noindex 404 without database requests for malformed study paths", async () => {
    const api = vi.spyOn(globalThis, "fetch");
    for (const path of [
      "/college-study-material/btech/aktu/semester-NaN/physics",
      "/college-study-material/btech/aktu/sem-1/physics",
      "/college-study-material/%ZZ",
      "/study-material/class-13/cbse/physics",
    ]) {
      const response = await serve(path);
      expect(response.status).toBe(404);
      expect(await response.text()).toContain('content="noindex, follow, noarchive"');
    }
    expect(api).not.toHaveBeenCalled();
  });
  it("distinguishes a missing study record from a temporary origin failure", async () => {
    const api = vi.spyOn(globalThis, "fetch").mockImplementation(async () => rowsResponse([]));
    const missing = await serve("/college-study-material/missing-program");
    expect(missing.status).toBe(404);
    expect(await missing.text()).toContain('content="noindex, follow, noarchive"');
    expect(api).toHaveBeenCalled();
    api.mockImplementation(async () => new Response("Unavailable", { status: 503 }));
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const unavailable = await serve("/college-study-material/btech");
    expect(unavailable.status).toBe(503);
    expect(unavailable.headers.get("retry-after")).toBe("60");
    expect(await unavailable.text()).not.toContain("noindex");
  });
  it.each(["/scholarships", "/author", "/premium-programs", "/careers", "/jobs", "/vacancies", "/legal", "/landing"])("checks database-backed detail pages before choosing 404: %s", async (root) => {
    const api = vi.spyOn(globalThis, "fetch").mockImplementation(async () => rowsResponse([]));
    expect((await serve(`${root}/missing-entry`)).status).toBe(404);
    expect(api).toHaveBeenCalledOnce();
    api.mockClear();
    api.mockImplementation(async () => rowsResponse([{ slug: "existing-entry", name: "Existing entry", title: "Existing entry" }]));
    expect((await serve(`${root}/existing-entry`)).status).toBe(200);
    const query = new URL(String(api.mock.calls[0][0])).searchParams;
    expect(query.get("select")).toBe(root === "/author" || root === "/careers" ? "slug,name" : "slug");
    expect(query.get("is_active")).toBe(["/author", "/legal", "/landing"].includes(root) ? "eq.true" : null);
  });
  it("does not call an unavailable scholarship missing", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response("Unavailable", { status: 503 }));
    const response = await serve("/scholarships/existing-entry");
    expect(response.status).toBe(503);
    expect((await response.text())).not.toContain("noindex");
  });
  it("embeds only the anonymous public detail response as inert JSON", async () => {
    const row = { id: "a1", slug: "existing-article", title: "News", content: '<p>Text</p></script><script>alert(1)</script>', is_active: true, status: "Published", site_scope: "dekhocampus" };
    const api = vi.spyOn(globalThis, "fetch").mockImplementation(async () => rowsResponse([row]));
    const response = await serve("/news/existing-article");
    const html = await response.text();
    const json = html.match(/<script id="dc-initial-page-data" type="application\/json">(.*?)<\/script>/)?.[1];
    expect(JSON.parse(json!)).toEqual({ table: "articles", routeSlug: "existing-article", row });
    expect(json).not.toContain("<");
    const query = new URL(String(api.mock.calls[0][0])).searchParams;
    expect(query.get("site_scope")).toBe("eq.dekhocampus");
    expect(query.get("status")).toBe("eq.Published");
    expect(api.mock.calls[0][1]?.headers).toEqual({ accept: "application/json" });
    const options = api.mock.calls[0][1] as RequestInit & { cf: { cacheTtlByStatus: Record<string, number> } };
    expect(options.cf.cacheTtlByStatus["200-299"]).toBe(30);
  });
  it("serves an updated article from the database instead of a stale static snapshot", async () => {
    const snapshot = '<html><head><link rel="canonical" href="https://dekhocampus.com/news/existing-article"></head><body><main data-dc-edge-prerender><h1>Old article</h1></main><script id="dc-initial-page-data" type="application/json">{}</script></body></html>';
    const assets = { ASSETS: { fetch: async (request: Request) => new Response(new URL(request.url).pathname === "/" ? shellHtml : snapshot, { headers: { "content-type": "text/html" } }) } };
    const api = vi.spyOn(globalThis, "fetch").mockImplementation(async () => rowsResponse([{ slug: "existing-article", title: "Updated article", content: "<p>New information from the editor.</p>", status: "Published", is_active: true }]));
    const response = await worker.fetch(new Request("https://dekhocampus.com/news/existing-article"), assets, context);
    expect(response.status).toBe(200);
    const html = await response.text();
    expect(html).toContain("<h1>Updated article</h1>");
    expect(html).toContain("New information from the editor.");
    expect(html).not.toContain("Old article");
    expect((html.match(/rel="canonical"/g) || []).length).toBe(1);
    expect((html.match(/id="dc-initial-page-data"/g) || []).length).toBe(1);
    expect(api).toHaveBeenCalledOnce();
  });
  it("returns 404 when a once-prerendered article is unpublished", async () => {
    const snapshot = '<html><head><link rel="canonical" href="https://dekhocampus.com/news/existing-article"></head><body><main data-dc-edge-prerender><h1>Old article</h1></main></body></html>';
    const assets = { ASSETS: { fetch: async (request: Request) => new Response(new URL(request.url).pathname === "/" ? shellHtml : snapshot, { headers: { "content-type": "text/html" } }) } };
    vi.spyOn(globalThis, "fetch").mockImplementation(async () => rowsResponse([]));
    const response = await worker.fetch(new Request("https://dekhocampus.com/news/existing-article"), assets, context);
    expect(response.status).toBe(404);
    expect(await response.text()).not.toContain("Old article");
  });
  it.each(routes)("keeps a successful existing lookup indexable: %s", async (route) => {
    const slug = route.split("/").at(-1)!.replace(/-12345$/, "");
    vi.spyOn(globalThis, "fetch").mockImplementation(async () => rowsResponse([{ slug, short_id: 12345, name: "Existing entity", title: "Existing article", description: "Verified page details", content: "<p>Existing article body</p>" }]));
    const response = await serve(route);
    const html = await response.text();
    expect(response.status).toBe(200);
    expect(html).toContain(`rel="canonical" href="https://dekhocampus.com${route}"`);
    expect(html).toContain('content="index, follow');
    expect(html).toContain("Verified page details");
  });

  it.each(routes)("only confirms absence after successful empty lookups: %s", async (route) => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async () => rowsResponse([]));
    const response = await serve(route);
    expect(response.status).toBe(404);
    expect(await response.text()).toContain('content="noindex, follow, noarchive"');
  });

  it.each(["colleges", "courses", "exams"])("does not reuse an old slug lookup after editing %s", async (table) => {
    const cached = new Map<string, string>();
    let slug = "original-name";
    const api = vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      if (!cached.has(url)) {
        const query = new URL(url).searchParams;
        cached.set(url, JSON.stringify(query.get("slug") === `eq.${slug}`
          ? [{ slug, short_id: 12345, name: "Existing entity", description: "Verified page details" }] : []));
      }
      return new Response(cached.get(url), { headers: { "content-type": "application/json" } });
    });
    expect((await serve(`/${table}/${slug}-12345`)).status).toBe(200);
    slug = "edited-name";
    const response = await serve(`/${table}/${slug}-12345`);
    expect(response.status).toBe(200);
    expect(await response.text()).toContain(`rel="canonical" href="https://dekhocampus.com/${table}/${slug}-12345"`);
    expect(api).toHaveBeenCalledTimes(2);
    expect(new URL(String(api.mock.calls[1][0])).searchParams.get("short_id")).toBe("eq.12345");
  });

  for (const failure of ["http503", "http404", "network", "invalidJson", "errorObject", "wrappedError", "invalidRows", "missingFields"]) {
    it.each(routes)(`${failure} remains temporary instead of removing %s`, async (route) => {
      vi.spyOn(console, "error").mockImplementation(() => undefined);
      vi.spyOn(globalThis, "fetch").mockImplementation(async () => {
        if (failure === "network") throw new TypeError("Connection unavailable");
        if (failure === "http503" || failure === "http404") return new Response("Unavailable", { status: failure === "http503" ? 503 : 404 });
        if (failure === "invalidJson") return new Response("<html>Proxy failure</html>");
        if (failure === "errorObject") return rowsResponse({ error: "Database unavailable" });
        if (failure === "wrappedError") return rowsResponse({ data: [], error: "Database unavailable" });
        return rowsResponse({ data: failure === "missingFields" ? [{}] : [null] });
      });
      const response = await serve(route);
      expect(response.status).toBe(503);
      expect(response.headers.get("cache-control")).toBe("no-store");
      expect(response.headers.get("retry-after")).toBe("60");
      expect(response.headers.get("x-content-type-options")).toBe("nosniff");
      const html = await response.text();
      expect(html).toContain("temporarily unavailable");
      expect(html).toContain('href="/fonts/site-font.css"');
      expect(html).toContain("font-family:var(--font-site,sans-serif)");
      expect(html).not.toContain("noindex");
      expect(html).not.toContain("Database unavailable");
    });
  }

  it("bounds a stalled lookup and clears the timeout", async () => {
    vi.useFakeTimers();
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    vi.spyOn(globalThis, "fetch").mockImplementation((_input, init) => new Promise((_resolve, reject) => {
      init?.signal?.addEventListener("abort", () => reject(new DOMException("Aborted", "AbortError")), { once: true });
    }));
    const request = serve(routes[0]);
    await vi.advanceTimersByTimeAsync(8_000);
    expect((await request).status).toBe(503);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("does not turn a failed optional author lookup into a missing article", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => String(input).includes("/authors?")
      ? new Response("Unavailable", { status: 503 })
      : rowsResponse([{ title: "Existing article", slug: "existing-article", author_id: "author-1", author: "Verified historical author", content: "<p>Article body</p>" }]));
    const response = await serve(routes[0]);
    expect(response.status).toBe(200);
    expect(await response.text()).toContain("Verified historical author");
  });

  it("returns a retryable API failure without caching upstream errors", async () => {
    const api = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response("Database unavailable", { status: 503 }));
    // jsdom's Request.signal is not compatible with Node's native Request copy constructor.
    const request = { url: "https://dekhocampus.com/health", method: "GET", headers: new Headers() } as Request;
    const response = await worker.fetch(request, env, context);
    expect(api).toHaveBeenCalledOnce();
    expect(response.status).toBe(503);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(response.headers.get("retry-after")).toBe("60");
  });

  it("does not serve a misleading archive when its feed is unavailable", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response("Unavailable", { status: 503 }));
    const response = await serve("/news?page=2");
    expect(response.status).toBe(503);
    expect(await response.text()).not.toContain("noindex");
  });

  it.each([404, 503])("keeps HEAD status consistent with GET for HTTP %s", async (status) => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    vi.spyOn(globalThis, "fetch").mockImplementation(async () => status === 404 ? rowsResponse([]) : new Response("Unavailable", { status: 503 }));
    const response = await worker.fetch(new Request(`https://dekhocampus.com${routes[0]}`, { method: "HEAD" }), env, context);
    expect(response.status).toBe(status);
    expect(await response.text()).toBe("");
  });
});

describe("Curated listing discovery", () => {
  const publisher = readFileSync("backend/src/sitemap-publish.mjs", "utf8");
  const curatedBlock = publisher.match(/const CURATED_DISCOVERY_ENTRIES = \[([\s\S]*?)\]\.map/)![1];
  const curatedPaths = [...curatedBlock.matchAll(/"([^\"]+)"/g)].map((match) => match[1]);

  it("covers all 30 known sitemap landing routes", () => expect(curatedPaths).toHaveLength(30));

  it.each([
    ["colleges", "Top Colleges in India"],
    ["courses", "Top Courses in India"],
    ["exams", "Top Entrance Exams in India"],
  ])("serves the %s directory root with its own heading and real links", async (section, heading) => {
    const api = vi.spyOn(globalThis, "fetch").mockResolvedValue(rowsResponse([
      { name: "Real & active entry", slug: "real-entry", short_id: 12345, category: "Education" },
    ]));
    const response = await serve(`/${section}`);
    const html = await response.text();
    expect(response.status).toBe(200);
    expect(html).toContain(`rel="canonical" href="https://dekhocampus.com/${section}"`);
    expect(html).toContain('content="index, follow');
    expect(html).toContain(`<h1>${heading}</h1>`);
    expect(html).toContain(`href="/${section}/real-entry-12345"`);
    expect(html).toContain("Real &amp; active entry");
    expect(html).not.toContain("Discover Your Ideal Path");
    expect((html.match(/<h1\b/g) || []).length).toBe(1);
    expect(api).toHaveBeenCalledOnce();
    const query = new URL(String(api.mock.calls[0][0])).searchParams;
    expect(query.get("is_active")).toBe("eq.true");
    expect(query.get("limit")).toBe("18");
  });

  it("renders matching state and city college records in the initial HTML", async () => {
    const api = vi.spyOn(globalThis, "fetch").mockResolvedValue(rowsResponse([
      { name: "Gurgaon & Delhi College", slug: "gurgaon-delhi-college", short_id: 12345, city: "Gurgaon", state: "Delhi NCR" },
    ]));
    const response = await serve("/colleges?state=Delhi+NCR&city=Gurgaon");
    const html = await response.text();
    expect(response.status).toBe(200);
    expect(html).toContain('rel="canonical" href="https://dekhocampus.com/colleges?state=Delhi+NCR&amp;city=Gurgaon"');
    expect(html).toContain('content="index, follow');
    expect(html).toContain('<h1>Colleges in Gurgaon, Delhi NCR</h1>');
    expect(html).toContain('href="/colleges/gurgaon-delhi-college-12345"');
    expect(html).toContain('Gurgaon &amp; Delhi College');
    expect(html).not.toContain("Discover Your Ideal Path");
    expect((html.match(/<h1\b/g) || []).length).toBe(1);
    expect(api).toHaveBeenCalledOnce();
    const query = new URL(String(api.mock.calls[0][0])).searchParams;
    expect(query.get("state")).toBe("eq.Delhi NCR");
    expect(query.get("city")).toBe("eq.Gurgaon");
    expect(query.get("is_active")).toBe("eq.true");
  });

  it("keeps empty state and city combinations visible but out of the index", async () => {
    const api = vi.spyOn(globalThis, "fetch").mockResolvedValue(rowsResponse([]));
    const response = await serve("/colleges?state=Delhi+NCR&city=Gurgaon");
    const html = await response.text();
    expect(response.status).toBe(200);
    expect(html).toContain('content="noindex, follow, noarchive"');
    expect(html).toContain('<h1>Colleges in Gurgaon, Delhi NCR</h1>');
    expect(html).toContain("No matching active entries are currently available.");
    expect(html).not.toContain("Discover Your Ideal Path");
    expect(api).toHaveBeenCalledOnce();
  });

  it.each([
    "/colleges?stream=Medical&state=Telangana",
    "/colleges?state=Delhi+NCR&state=Telangana",
    "/colleges?state=%20Delhi+NCR%20",
  ])("noindexes unsupported filters without claiming they have matching records: %s", async (route) => {
    const api = vi.spyOn(globalThis, "fetch");
    const response = await serve(route);
    const html = await response.text();
    expect(response.status).toBe(200);
    expect(html).toContain('content="noindex, follow, noarchive"');
    expect(html).toContain('<h1>Filter colleges</h1>');
    expect(html).not.toContain("Discover Your Ideal Path");
    expect(api).not.toHaveBeenCalled();
  });

  it("keeps the Worker facet allowlists aligned with the course and exam controls", () => {
    const source = readFileSync("public/_worker.js", "utf8");
    const workerValues = (name: string) => {
      const body = source.match(new RegExp(`const ${name} = new Set\\(\\[([\\s\\S]*?)\\]\\);`))?.[1];
      expect(body).toBeTruthy();
      return [...body!.matchAll(/"([^"]+)"/g)].map((match) => match[1]);
    };
    expect(workerValues("INDEXABLE_COURSE_STREAMS")).toEqual(courseStreams);
    expect(workerValues("INDEXABLE_EXAM_CATEGORIES")).toEqual(examCategories);
  });

  it.each([
    ["/courses?stream=Engineering", "courses", "category", "Engineering", "Top Engineering Courses in India"],
    ["/exams?category=Entrance", "exams", "listing_category", "Entrance", "Top Entrance Exams in India"],
    ["/exams?category=Board", "exams", "listing_category", "Board", "Top Board Exams in India"],
    ["/exams?category=Sarkari", "exams", "listing_category", "Sarkari", "Top Sarkari Exams in India"],
    ["/exams?category=Study+Abroad", "exams", "listing_category", "Study Abroad", "Top Study Abroad Exams in India"],
  ])("renders a supported %s facet with real first-response links", async (route, section, column, value, heading) => {
    const api = vi.spyOn(globalThis, "fetch").mockResolvedValue(rowsResponse([
      { name: "Matching & active entry", slug: "matching-entry", short_id: 12345, category: value, listing_category: value },
    ]));
    const response = await serve(route);
    const html = await response.text();
    expect(response.status).toBe(200);
    expect(html).toContain(`rel="canonical" href="https://dekhocampus.com${route}"`);
    expect(html).toContain('content="index, follow');
    expect(html).toContain(`<h1>${heading}</h1>`);
    expect(html).toContain(`href="/${section}/matching-entry-12345"`);
    expect(html).toContain("Matching &amp; active entry");
    expect(html).not.toContain("Discover Your Ideal Path");
    expect((html.match(/<h1\b/g) || []).length).toBe(1);
    const query = new URL(String(api.mock.calls[0][0])).searchParams;
    expect(query.get(column)).toBe(`eq.${value}`);
    expect(query.get("is_active")).toBe("eq.true");
    expect(query.get("limit")).toBe("18");
  });

  it.each([
    ["/courses?stream=Data%20Science", "/courses?stream=Data+Science", "Data Science"],
    ["/exams?category=Study%20Abroad", "/exams?category=Study+Abroad", "Study Abroad"],
  ])("normalizes equivalent filtered URLs to one preferred canonical: %s", async (route, preferred, value) => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(rowsResponse([
      { name: "Matching entry", slug: "matching-entry", short_id: 12345, category: value, listing_category: value },
    ]));
    const response = await serve(route);
    const html = await response.text();
    expect(response.status).toBe(200);
    expect(html).toContain(`rel="canonical" href="https://dekhocampus.com${preferred}"`);
    expect((html.match(/rel="canonical"/g) || []).length).toBe(1);
    if (route.startsWith("/exams")) {
      expect(html).toContain("Explore study abroad exams in India.");
      expect(html).not.toContain("Explore entrance exams and compare");
    }
  });

  it("describes Board and Sarkari filters as their actual exam categories", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const category = new URL(String(input)).searchParams.get("listing_category")?.replace(/^eq\./, "") || "";
      return rowsResponse([{ name: `${category} exam`, slug: "matching-exam", listing_category: category }]);
    });
    const board = await serve("/exams?category=Board");
    expect(await board.text()).toContain("Explore board exams in India.");
    const sarkari = await serve("/exams?category=Sarkari");
    expect(await sarkari.text()).toContain("Explore sarkari exams in India.");
  });

  it.each([
    ["/courses?stream=Engineering", "Top Engineering Courses in India"],
    ["/exams?category=Board", "Top Board Exams in India"],
  ])("noindexes an empty filtered directory: %s", async (route, heading) => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(rowsResponse([]));
    const response = await serve(route);
    const html = await response.text();
    expect(response.status).toBe(200);
    expect(html).toContain('content="noindex, follow, noarchive"');
    expect(html).toContain(`<h1>${heading}</h1>`);
    expect(html).toContain("No matching active entries are currently available.");
  });

  it.each([
    ["/courses?stream=Engineering&group=B.Tech", "courses"],
    ["/courses?stream=Engineering&stream=Science", "courses"],
    ["/courses?stream=Atlantis", "courses"],
    ["/courses?utm_source=test", "courses"],
    ["/exams?category=Board&level=12th", "exams"],
    ["/exams?category=Board&category=Entrance", "exams"],
    ["/exams?category=Atlantis", "exams"],
    ["/exams?utm_source=test", "exams"],
  ])("noindexes an unsupported directory query without fake records: %s", async (route, section) => {
    const api = vi.spyOn(globalThis, "fetch");
    const response = await serve(route);
    const html = await response.text();
    expect(response.status).toBe(200);
    expect(html).toContain('content="noindex, follow, noarchive"');
    expect(html).toContain(`<h1>Filter ${section}</h1>`);
    if (route.includes("utm_source")) {
      expect(html).toContain(`rel="canonical" href="https://dekhocampus.com/${section}"`);
    }
    expect(html).not.toContain("Discover Your Ideal Path");
    expect(api).not.toHaveBeenCalled();
  });

  it.each(["/courses?stream=Engineering", "/exams?category=Board"])("does not turn an upstream outage into a fake indexable listing: %s", async (route) => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response("Unavailable", { status: 503 }));
    const response = await serve(route);
    expect(response.status).toBe(503);
    expect(response.headers.get("retry-after")).toBe("60");
    expect(await response.text()).not.toContain("Top Engineering Courses in India");
  });

  it.each(curatedPaths)("prerenders useful links instead of an entity 404: %s", async (route) => {
    const api = vi.spyOn(globalThis, "fetch").mockImplementation(async () => rowsResponse([{ name: "Matching <entry>", slug: "matching-entry", short_id: 12345, category: "Engineering" }]));
    const response = await serve(route);
    const html = await response.text();
    expect(response.status).toBe(200);
    expect(html).toContain(`rel="canonical" href="https://dekhocampus.com${route}"`);
    expect(html).toContain('content="index, follow');
    expect(html).toContain(`href="/${route.split("/")[1]}/matching-entry-12345"`);
    expect(html).toContain("Matching &lt;entry&gt;");
    expect((html.match(/<h1\b/g) || []).length).toBe(1);
    expect(api).toHaveBeenCalledOnce();
    const query = new URL(String(api.mock.calls[0][0])).searchParams;
    expect(query.has("slug")).toBe(false);
    expect(query.get("limit")).toBe("18");
    expect(query.get("is_active")).toBe("eq.true");
    if (/top-(national|state)-/.test(route)) {
      expect(query.get("level")).toBe(route.includes("national") ? "eq.National" : "eq.State");
      expect(query.has("education_levels")).toBe(false);
    }
  });

  it.each(["top-not-a-curated-route", "constructor", "__proto__"])("keeps unknown slugs as genuine missing pages: %s", async (slug) => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async () => rowsResponse([]));
    expect((await serve(`/colleges/${slug}`)).status).toBe(404);
  });

  it("keeps curated feed outages temporary", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response("Unavailable", { status: 503 }));
    const response = await serve(curatedPaths[0]);
    expect(response.status).toBe(503);
    expect(await response.text()).not.toContain("noindex");
  });

  it("blocks exact authentication paths without blocking author profiles", () => {
    for (const path of ["public/robots.txt", "scripts/apply-site-metadata.ts"]) {
      const robots = readFileSync(path, "utf8");
      expect(robots).not.toMatch(/^Disallow: \/auth$/m);
      expect((robots.match(/^Disallow: \/auth\$$/gm) || []).length).toBe(4);
      expect((robots.match(/^Disallow: \/auth\/$/gm) || []).length).toBe(4);
      expect(robots).not.toContain("Disallow: /author");
    }
  });
});
