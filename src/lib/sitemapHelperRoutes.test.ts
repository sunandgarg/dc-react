import { describe, expect, it } from "vitest";
import { buildLockTargetSeo } from "./lockTargetSeo";
import { eligibilityComboSlugs, predictorComboSlugs } from "./seoSubSlugs";
import { isNonIndexableHelperSitemapPath } from "./sitemapHelperRoutes";
import { INDEXABLE_TOOL_SLUGS, LOCK_TARGET_TRENDING_SLUGS } from "./toolsRegistry";

describe("helper sitemap quality gate", () => {
  it("excludes generated form presets and the broken featured-tool path", () => {
    const targetPaths = LOCK_TARGET_TRENDING_SLUGS.flatMap((slug) =>
      ["lock-target", "achieve-target", "roadmap", "dream-college-roadmap"].map((root) => `/${root}/${slug}`),
    );
    const generated = [
      ...targetPaths,
      ...eligibilityComboSlugs().map((slug) => `/eligibility-checker/${slug}`),
      ...predictorComboSlugs().map((slug) => `/college-predictor/${slug}`),
      "/tools/lock-target",
    ];

    expect(targetPaths).toHaveLength(216);
    expect(generated).toHaveLength(802);
    expect(generated.every(isNonIndexableHelperSitemapPath)).toBe(true);
    expect(INDEXABLE_TOOL_SLUGS).not.toContain("lock-target");
  });

  it("retains only preferred helper landing pages", () => {
    for (const path of ["/lock-target", "/eligibility-checker", "/college-predictor", "/resources", "/tools/compare-colleges"]) {
      expect(isNonIndexableHelperSitemapPath(path)).toBe(false);
    }
    for (const path of ["/achieve-target", "/roadmap", "/dream-college-roadmap", "/lock-target/student-created-goal", "/resources/cbse-class-12-physics-pyq"]) {
      expect(isNonIndexableHelperSitemapPath(path)).toBe(true);
    }
  });

  it("canonicalizes target presets to the preferred landing page", () => {
    expect(buildLockTargetSeo().canonical).toBe("https://dekhocampus.com/lock-target");
    const detail = buildLockTargetSeo("iit-bombay-cse");
    expect(detail.canonical).toBe("https://dekhocampus.com/lock-target");
    expect(detail.jsonLd).toEqual([]);
  });
});
