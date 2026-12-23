import { describe, expect, it } from "vitest";
import {
  hasActionableStudyUrl,
  hasMeaningfulSchoolResource,
  hasSubstantiveStudyDescription,
  isGeneratedSchoolChapter,
  isGeneratedSchoolResource,
  isMeaningfulSchoolChapter,
} from "./studyMaterialVisibility";

describe("study material visibility", () => {
  it("hides the mechanically generated chapter but keeps a real numbered chapter", () => {
    expect(isGeneratedSchoolChapter({ slug: "physics-ch-1", name: "Chapter 1 - Physics Topic 1" }, "physics")).toBe(true);
    expect(isGeneratedSchoolChapter({ slug: "physics-ch-1", name: "Chapter 2 - Physics Topic 3" }, "physics")).toBe(true);
    expect(isGeneratedSchoolChapter({ slug: "physics-ch-1", name: "Chapter 1 - Electric Charges and Fields" }, "physics")).toBe(false);
    expect(isGeneratedSchoolChapter({ slug: "chemistry-ch-1", name: "Chapter 1 - Chemistry Topic 1" }, "physics")).toBe(false);
  });

  it("hides seeded resources without hiding authentic NCERT resources", () => {
    expect(isGeneratedSchoolResource({ title: "Seed Resource 342 - NCERT" })).toBe(true);
    expect(isGeneratedSchoolResource({ title: "NCERT Physics Chapter 1 solutions" })).toBe(false);
    expect(hasMeaningfulSchoolResource({ title: "Seed Resource 342 - NCERT", file_url: "https://example.edu/fake.pdf" })).toBe(false);
    expect(hasMeaningfulSchoolResource({ title: "NCERT Physics Chapter 1 solutions", file_url: "https://ncert.nic.in/real.pdf" })).toBe(true);
    expect(hasMeaningfulSchoolResource({ title: "Empty notes", file_url: "" })).toBe(false);
  });

  it("does not count empty or dead resource links as actionable", () => {
    expect(hasActionableStudyUrl("https://ncert.nic.in/notes.pdf")).toBe(true);
    expect(hasActionableStudyUrl("/study-material/notes.pdf")).toBe(true);
    expect(hasActionableStudyUrl("#")).toBe(false);
    expect(hasActionableStudyUrl("javascript:alert(1)")).toBe(false);
    expect(hasActionableStudyUrl("https://example.com/seed/resource-7.pdf")).toBe(false);
    expect(hasActionableStudyUrl("https://placeholder.dekhocampus.com/sample.pdf")).toBe(false);
    expect(hasActionableStudyUrl("https://www.africau.edu/images/default/sample.pdf")).toBe(false);
    expect(hasActionableStudyUrl("https://localhost/seed/resource-7.pdf")).toBe(false);
    expect(hasActionableStudyUrl("/seed/resource-7.pdf")).toBe(false);
  });

  it("requires an explanation beyond a short placeholder sentence", () => {
    expect(hasSubstantiveStudyDescription("Resources will be added soon.")).toBe(false);
    expect(hasSubstantiveStudyDescription("<p>" + "A detailed account of the actual syllabus and available preparation material. ".repeat(3) + "</p>")).toBe(true);
  });

  it("requires a substantive chapter explanation or a useful resource assigned to it", () => {
    const short = { id: "old-1", slug: "old-motion", name: "Motion", description: "A short recap." };
    const full = { id: "new-1", slug: "electrostatics", name: "Electrostatics", description: "Electric charges and fields are explained through worked examples and diagrams. ".repeat(3) };
    const note = { chapter_id: "old-1", title: "Worked notes", content_html: "<p>" + "Detailed derivations and solved examples for each main concept in the chapter. ".repeat(3) + "</p>" };
    expect(isMeaningfulSchoolChapter(short, [], "physics")).toBe(false);
    expect(isMeaningfulSchoolChapter(full, [], "physics")).toBe(true);
    expect(isMeaningfulSchoolChapter(short, [{ ...note, chapter_id: "another-chapter" }], "physics")).toBe(false);
    expect(isMeaningfulSchoolChapter(short, [{ chapter_id: "old-1", title: "Unlinked notes", content_html: "Brief notes." }], "physics")).toBe(false);
    expect(isMeaningfulSchoolChapter(short, [{ chapter_id: "old-1", title: "Example PDF", file_url: "https://example.edu/sample.pdf" }], "physics")).toBe(false);
    expect(isMeaningfulSchoolChapter(short, [{ chapter_id: "old-1", title: "NCERT exercises", file_url: "https://ncert.nic.in/exercises.pdf" }], "physics")).toBe(true);
    expect(isMeaningfulSchoolChapter(short, [note], "physics")).toBe(true);
    expect(isMeaningfulSchoolChapter({ ...full, slug: "physics-ch-1", name: "Chapter 1 - Physics Topic 1" }, [note], "physics")).toBe(false);
  });
});
