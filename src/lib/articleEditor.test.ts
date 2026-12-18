import { describe, expect, it } from "vitest";
import { normalizeArticleSlug, validateArticleSave, visibleArticleText } from "./articleEditor";

describe("article editor save contract", () => {
  it("normalizes an editor-entered slug before persistence", () => {
    expect(normalizeArticleSlug("  CAT 2027: Dates & Pattern!  ")).toBe("cat-2027-dates-and-pattern");
    expect(normalizeArticleSlug(`cat-${"preparation-".repeat(6)}guide`)).toBe(`cat-${"preparation-".repeat(6)}guide`);
    expect(validateArticleSave({ title: "Long slug", slug: "a".repeat(101), status: "Draft" }, true)).toMatch(/100 characters/);
  });

  it("treats visually empty rich text as empty", () => {
    expect(visibleArticleText("<p><br></p><p>&nbsp;</p>")).toBe("");
  });

  it("allows incomplete drafts but protects public articles", () => {
    const incomplete = { title: "CAT update", slug: "CAT update", description: "<p></p>", content: "<p></p>" };
    expect(validateArticleSave({ ...incomplete, status: "Draft" }, true)).toBeNull();
    expect(validateArticleSave({ ...incomplete, status: "Published" }, true)).toMatch(/description/i);
    expect(validateArticleSave({ ...incomplete, status: "Draft" }, false)).toBeNull();
    expect(validateArticleSave({ ...incomplete, status: "Draft" }, true, true)).toBeNull();
  });

  it("accepts a complete publishable article", () => {
    expect(validateArticleSave({
      title: "CAT 2027 registration update",
      slug: "cat-2027-registration-update",
      status: "Published",
      description: "<p>Registration dates and the steps students need.</p>",
      content: "<h2>Key dates</h2><p>Students should verify the official schedule before applying.</p>",
    }, true)).toBeNull();
  });
});
