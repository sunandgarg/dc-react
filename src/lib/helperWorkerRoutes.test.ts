import { afterEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import worker from "../../public/_worker.js";

const shellHtml = readFileSync("index.html", "utf8");
const env = { ASSETS: { fetch: async () => new Response(shellHtml, { headers: { "content-type": "text/html" } }) } };
const context = { waitUntil: () => undefined };
const serve = (path: string) => worker.fetch(new Request(`https://dekhocampus.com${path}`), env, context);
const rowsResponse = (rows: unknown, status = 200) => new Response(JSON.stringify(rows), {
  status, headers: { "content-type": "application/json" },
});

afterEach(() => vi.restoreAllMocks());

async function expectCanonicalNoindex(path: string, canonical: string) {
  const response = await serve(path);
  const html = await response.text();
  expect(response.status, path).toBe(200);
  expect(html).toContain(`rel="canonical" href="https://dekhocampus.com${canonical}"`);
  expect(html).toContain('content="noindex, follow, noarchive"');
  expect((html.match(/rel="canonical"/g) || []).length).toBe(1);
}

async function expectNotFound(path: string) {
  const response = await serve(path);
  const html = await response.text();
  expect(response.status, path).toBe(404);
  expect(html).toContain('content="noindex, follow, noarchive"');
  expect(html).toContain("<h1>Oops! Page not found</h1>");
}

describe("helper detail route validation before a selective Worker rollout", () => {
  it("allows precisely the implemented ToolPage components", async () => {
    const page = readFileSync("src/pages/ToolPage.tsx", "utf8");
    const registry = page.match(/const toolRegistry:[\s\S]*?= \{([\s\S]*?)\n\};/)?.[1];
    expect(registry).toBeTruthy();
    const slugs = [...registry!.matchAll(/^\s+"([^"]+)":/gm)].map((match) => match[1]);
    const workerSource = readFileSync("public/_worker.js", "utf8");
    const workerRegistry = workerSource.match(/const TOOL_PAGE_CONTENT = \{([\s\S]*?)\n\};/)?.[1];
    expect(workerRegistry).toBeTruthy();
    const workerSlugs = [...workerRegistry!.matchAll(/^\s+"([^"]+)":/gm)].map((match) => match[1]);
    expect(workerSlugs.sort()).toEqual(slugs.sort());
    expect(slugs).toHaveLength(11);
    for (const slug of slugs) {
      const response = await serve(`/tools/${slug}`);
      expect(response.status, slug).toBe(200);
    }
    await expectNotFound("/tools/lock-target");
    await expectNotFound("/tools/not-an-implemented-tool");
  });

  it("keeps recognized resource filters usable without indexing them", async () => {
    for (const slug of [
      "cbse-class-12-physics-pyq", "icse-class-10-sample-papers",
      "class-11-chemistry-revision-notes", "business-studies-class-12",
    ]) {
      await expectCanonicalNoindex(`/resources/${slug}`, "/resources");
    }
    for (const slug of ["cbse-class-12-made-up-pyq", "cbse-cbse-physics", "class-13-physics", "unknown"]) {
      await expectNotFound(`/resources/${slug}`);
    }
  });

  it("preserves valid eligibility and predictor share URLs but rejects malformed ones", async () => {
    for (const slug of ["general-jee-above-90", "engineering-80-90-in-uttar-pradesh", "obc-law"]) {
      await expectCanonicalNoindex(`/eligibility-checker/${slug}`, "/eligibility-checker");
    }
    for (const slug of ["general-unknown-above-90", "engineering-above-100", "obc-"]) {
      await expectNotFound(`/eligibility-checker/${slug}`);
    }
    for (const slug of [
      "jee-main-rank-under-10000-cse", "neet-rank-above-100000-general-in-maharashtra",
      "custom-exam-rank-under-5000-obc-ncl-in-delhi",
    ]) {
      await expectCanonicalNoindex(`/college-predictor/${slug}`, "/college-predictor");
    }
    for (const slug of ["jee-main-rank-10000", "neet-rank-under-5000-madeup", "rank-under-100"]) {
      await expectNotFound(`/college-predictor/${slug}`);
    }
  });

  it("keeps target and roadmap share links functional with the preferred parent canonical", async () => {
    for (const root of ["lock-target", "achieve-target", "roadmap", "dream-college-roadmap"]) {
      await expectCanonicalNoindex(`/${root}/iit-bombay-cse`, "/lock-target");
      await expectCanonicalNoindex(`/${root}/my-custom-college-btech`, "/lock-target");
      await expectNotFound(`/${root}/invalid--target`);
    }
    for (const root of ["achieve-target", "roadmap", "dream-college-roadmap"]) {
      await expectCanonicalNoindex(`/${root}`, "/lock-target");
    }
    await expectCanonicalNoindex("/lock-target?s=saved-roadmap-token", "/lock-target");
  });

  it("accepts only active CAT modules and the three exact static detail routes", async () => {
    const api = vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = new URL(String(input));
      const slug = url.searchParams.get("slug");
      return rowsResponse(slug === "eq.cat-score-calculator"
        ? [{ slug: "cat-score-calculator", section_slug: "pre-exam", is_active: true,
          title: "CAT Score Calculator", description: "Estimate a CAT score from your section results." }]
        : []);
    });
    for (const slug of ["cat-2026-preparation-kit", "ai-interview-practice", "ai-coach"]) {
      expect((await serve(`/cat-universe/${slug}`)).status).toBe(200);
    }
    expect(api).not.toHaveBeenCalled();
    const active = await serve("/cat-universe/cat-score-calculator");
    expect(active.status).toBe(200);
    const activeHtml = await active.text();
    expect(activeHtml).toContain("<h1>CAT Score Calculator</h1>");
    expect(activeHtml).toContain('rel="canonical" href="https://dekhocampus.com/cat-universe/cat-score-calculator"');
    expect(activeHtml).toContain('content="index, follow');
    const url = new URL(String(api.mock.calls[0][0]));
    expect(url.pathname).toBe("/v1/rest/cat_universe_modules");
    expect(url.searchParams.get("is_active")).toBe("eq.true");
    await expectNotFound("/cat-universe/deactivated-module");
  });

  it("treats a CAT module lookup failure as temporary unavailability, not a false 404", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(rowsResponse({ error: "upstream unavailable" }, 503));
    const response = await serve("/cat-universe/cat-score-calculator");
    expect(response.status).toBe(503);
    expect(response.headers.get("retry-after")).toBe("60");
  });

  it("does not accept an inactive CAT row even if an upstream filter is ignored", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(rowsResponse([{
      slug: "old-module", section_slug: "pre-exam", title: "Old module",
      description: "This module is no longer available.", is_active: false,
    }]));
    await expectNotFound("/cat-universe/old-module");
  });

  it("sends page-specific root HTML rather than the homepage shell", async () => {
    for (const [path, heading] of [
      ["/tools", "Helpful tools for students"],
      ["/resources", "Study resources"],
      ["/cat-universe", "CAT Universe"],
      ["/eligibility-checker", "Check college eligibility"],
      ["/college-predictor", "Explore colleges by exam rank"],
      ["/lock-target", "Plan a route to your target college"],
    ]) {
      const response = await serve(path);
      const html = await response.text();
      expect(response.status, path).toBe(200);
      expect(html).toContain(`<h1>${heading}</h1>`);
      expect(html).toContain(`rel="canonical" href="https://dekhocampus.com${path}"`);
      expect(html).not.toContain("Discover Your Ideal Path");
      expect(html).not.toContain("Explore colleges, courses and exams in India");
    }
  });
});
