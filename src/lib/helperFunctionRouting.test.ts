import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const routes = JSON.parse(readFileSync("public/_routes.json", "utf8")) as {
  include: string[];
  exclude: string[];
};

describe("selective helper Function routing", () => {
  it("routes each helper landing and detail family through validation without a catch-all", () => {
    for (const root of [
      "tools", "resources", "cat-universe", "eligibility-checker",
      "college-predictor", "lock-target", "achieve-target", "roadmap",
      "dream-college-roadmap",
    ]) {
      expect(routes.include).toContain(`/${root}`);
      expect(routes.include).toContain(`/${root}/*`);
    }
    expect(routes.include).not.toContain("/*");
    expect(routes.include.length).toBeLessThan(100);
    expect(new Set(routes.include).size).toBe(routes.include.length);
  });
});
