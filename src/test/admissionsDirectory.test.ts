import { existsSync } from "node:fs";
import { transferableAbortController } from "node:util";
import { afterEach, expect, it, vi } from "vitest";
import { admissionsDirectoryCards } from "../../scripts/admissions/cards";
import colleges from "../../public/lp/data/colleges.json";
import worker from "../../public/_worker.js";

afterEach(() => vi.unstubAllGlobals());

it("renders the same complete, linked card for every published campus", () => {
  const html = new DOMParser().parseFromString(admissionsDirectoryCards(), "text/html");
  const cards = Array.from(html.querySelectorAll("[data-college-card]"));
  expect(cards).toHaveLength(colleges.length);
  cards.forEach((card, index) => {
    const college = colleges[index];
    expect(card.querySelector("h3")?.textContent).toBe(college.name);
    expect(card.querySelectorAll("dl > div")).toHaveLength(3);
    expect(card.querySelector(".lp-card-enquire")?.getAttribute("href")).toBe(college.route + "#apply");
    for (const image of card.querySelectorAll("img")) {
      expect(image.alt).toBeTruthy();
      expect(existsSync("public" + image.getAttribute("src"))).toBe(true);
    }
  });
});

it.each(["/sitemap.xml", "/sitemap-index.xml"])("omits paused admissions children from the live %s", async path => {
  const child = "<loc>https://dekhocampus.com/sitemap-admissions.xml</loc>";
  // Node's Fetch API validates cloned request signals against its native class.
  vi.stubGlobal("AbortController", transferableAbortController().constructor);
  const existing = "<sitemap><loc>https://dekhocampus.com/sitemap-0.xml</loc></sitemap>";
  vi.stubGlobal("caches", { default: { match: vi.fn(), put: vi.fn() } });
  for (const extra of ["", `<sitemap>${child}</sitemap>`, `<sitemap><loc>https://dekhocampus.com/lp/sitemap.xml</loc><lastmod>2026-12-27</lastmod></sitemap>`]) {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(`<sitemapindex>${existing}${extra}</sitemapindex>`, { headers: { "content-type": "application/xml", etag: '"old-index"' } })));
    const response = await worker.fetch(new Request("https://dekhocampus.com" + path), {}, { waitUntil() {} });
    const xml = await response.text();
    expect(xml).toContain(existing);
    expect(xml).not.toContain("sitemap-admissions.xml");
    expect(xml).not.toContain("/lp/sitemap.xml");
    expect(response.headers.has("etag")).toBe(false);
  }
});
