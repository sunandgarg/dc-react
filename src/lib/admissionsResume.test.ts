import { afterEach, expect, it, vi } from "vitest";
import { transferableAbortController } from "node:util";

vi.mock("../../public/lp-availability.js", async importOriginal => ({
  ...await importOriginal<typeof import("../../public/lp-availability.js")>(),
  admissionsCampaignsPaused: false,
}));

import worker from "../../public/_worker.js";

afterEach(() => vi.unstubAllGlobals());

it.each(["/lp", "/lp.html", "/lp/amity-university-noida", "/lp/campaign.js"])("can restore the original standalone asset with the availability flag: %s", async path => {
  const original = '<html><head><title>Original campaign</title></head><body><form id="original-enquiry"></form></body></html>';
  const assets = vi.fn(async () => new Response(original, { headers: { "content-type": "text/html" } }));
  const response = await worker.fetch(new Request("https://dekhocampus.com" + path), { ASSETS: { fetch: assets } }, { waitUntil() {} });
  expect(response.status).toBe(200);
  expect(await response.text()).toBe(original);
  expect(assets).toHaveBeenCalledOnce();
  expect(new URL(assets.mock.calls[0][0].url).pathname).toBe(path);
});

it.each(["/sitemap.xml", "/sitemap-index.xml"])("restores the admissions sitemap reference exactly once when re-enabled: %s", async path => {
  vi.stubGlobal("AbortController", transferableAbortController().constructor);
  vi.stubGlobal("caches", { default: { match: vi.fn(), put: vi.fn() } });
  const location = "<loc>https://dekhocampus.com/sitemap-admissions.xml</loc>";
  const existing = "<sitemap><loc>https://dekhocampus.com/sitemap-0.xml</loc></sitemap>";
  for (const extra of ["", `<sitemap>${location}</sitemap>`]) {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(`<sitemapindex>${existing}${extra}</sitemapindex>`, { headers: { "content-type": "application/xml" } })));
    const response = await worker.fetch(new Request("https://dekhocampus.com" + path), {}, { waitUntil() {} });
    const xml = await response.text();
    expect(xml).toContain(existing);
    expect(xml.split(location)).toHaveLength(2);
  }
});
