import { describe, expect, it } from "vitest";
import { newsTagCandidates, newsTagFilter, newsTagSlug } from "../../public/news-tag-slugs.js";

describe("news tag URLs and stored tag variants", () => {
  it("builds the sitemap-compatible URL for an article tag", () => {
    expect(newsTagSlug("Admissions Calendar")).toBe("admissions-calendar");
    expect(newsTagSlug("NEET UG")).toBe("neet-ug");
    expect(newsTagSlug("https://example.com")).toBeNull();
  });

  it("queries a bounded set of exact free-text variants for a slug", () => {
    const candidates = newsTagCandidates("admissions-calendar");
    expect(candidates).toContain("admissions calendar");
    expect(candidates).toContain("Admissions Calendar");
    expect(candidates.length).toBeLessThanOrEqual(8);
    expect(newsTagCandidates("neet-ug")).toContain("NEET UG");
    expect(newsTagFilter("admissions-calendar")).toContain('tags.cs.["admissions calendar"]');
  });
});
