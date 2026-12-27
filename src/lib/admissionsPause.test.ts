import { afterEach, describe, expect, it, vi } from "vitest";
import worker from "../../public/_worker.js";
import { isAdmissionsCampaignPath } from "../../public/lp-availability.js";

const context = { waitUntil() {} };

afterEach(() => vi.restoreAllMocks());

describe("temporary admissions campaign pause", () => {
  it.each([
    "/lp", "/lp/", "/lp?utm_source=test", "/lp.html", "/lp.html?x=1",
    "/lp/amity-university-noida", "/lp/amity-university-noida/",
    "/lp/amity-university-noida.html", "/lp/index.html", "/lp/contact",
    "/lp/future/nested-campaign", "/lp/campaign.js", "/lp/sitemap.xml",
  ])("returns an uncached 503 before serving campaign content: %s", async path => {
    const assets = vi.fn();
    const upstream = vi.spyOn(globalThis, "fetch");
    const response = await worker.fetch(new Request(`https://dekhocampus.com${path}`), { ASSETS: { fetch: assets } }, context);
    expect(response.status).toBe(503);
    expect(response.headers.get("retry-after")).toBe("3600");
    expect(response.headers.get("cache-control")).toContain("no-store");
    expect(response.headers.get("content-type")).toContain("text/html");
    const body = await response.text();
    expect(body).toContain("This page is temporarily unavailable");
    expect(body).toContain('href="/"');
    expect(body).not.toMatch(/<form|<script|noindex/);
    expect(response.headers.get("x-robots-tag")).toBeNull();
    expect(assets).not.toHaveBeenCalled();
    expect(upstream).not.toHaveBeenCalled();
  });

  it.each(["/lp", "/v1/functions/lp-enquiry"])("supports HEAD without a response body: %s", async path => {
    const response = await worker.fetch(new Request("https://dekhocampus.com" + path, { method: "HEAD" }), {}, context);
    expect(response.status).toBe(503);
    expect(response.headers.get("retry-after")).toBe("3600");
    expect(await response.text()).toBe("");
  });

  it("rejects submissions from campaign pages already open before the pause", async () => {
    const upstream = vi.spyOn(globalThis, "fetch");
    const response = await worker.fetch(new Request("https://dekhocampus.com/v1/functions/lp-enquiry", {
      method: "POST", headers: { "content-type": "application/json" }, body: "{}",
    }), {}, context);
    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ error: "This enquiry form is temporarily unavailable." });
    expect(upstream).not.toHaveBeenCalled();
  });

  it.each(["/", "/lpu", "/lpu/", "/ad/jee-main-2027", "/landing/example", "/admin/landing-pages", "/v1/functions/create-lead"])("keeps the pause scoped away from %s", path => {
    expect(isAdmissionsCampaignPath(path)).toBe(false);
  });

  it("keeps other advertising pages available", async () => {
    const assets = vi.fn(async () => new Response('<!doctype html><html><head></head><body><div id="root"></div></body></html>', {
      headers: { "content-type": "text/html" },
    }));
    const response = await worker.fetch(new Request("https://dekhocampus.com/ad/jee-main-2027"), { ASSETS: { fetch: assets } }, context);
    expect(response.status).toBe(200);
    expect(await response.text()).not.toContain("This page is temporarily unavailable");
    expect(assets).toHaveBeenCalled();
  });

  it("serves an empty admissions sitemap while the documents are paused", async () => {
    const response = await worker.fetch(new Request("https://dekhocampus.com/sitemap-admissions.xml"), {}, context);
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    const body = await response.text();
    expect(body).toContain("<urlset");
    expect(body).not.toContain("<loc>");
  });
});
