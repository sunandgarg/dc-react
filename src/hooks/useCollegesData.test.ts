import { describe, expect, it } from "vitest";
import { normalizeCollegeForDetail, type DbCollege } from "./useCollegesData";

const record = (overrides: Partial<DbCollege> = {}) => ({
  id: "college-1",
  slug: "sample-college",
  name: "Sample College",
  city: "Kolkata",
  state: "West Bengal",
  ...overrides,
}) as DbCollege;

describe("normalizeCollegeForDetail", () => {
  it("does not turn missing college facts into publishable claims", () => {
    const college = normalizeCollegeForDetail(record())!;

    expect(college.location).toBe("Kolkata, West Bengal");
    expect(college.short_name).toBe("Sample College");
    expect(college.rating).toBe(0);
    expect(college.established).toBe(0);
    expect(college.fees).toBe("");
    expect(college.ranking).toBe("");
    expect(college.description).toBe("");
    expect(college.highlights).toEqual([]);
    expect(college.facilities).toEqual([]);
    expect(college.top_recruiters).toEqual([]);
    expect(college.type).toBe("");
    expect(college.category).toBe("");
  });

  it("preserves recorded facts and leaves absent geography unknown", () => {
    const college = normalizeCollegeForDetail(record({
      city: "",
      state: "",
      rating: 4.4,
      established: 1961,
      fees: "₹80,000 per year",
      ranking: "Ranked 12th",
      description: "<p>College-specific overview.</p>",
      highlights: ["Accredited programme"],
      facilities: ["Library"],
      top_recruiters: ["Company A"],
      type: "Government",
      category: "Arts",
    }))!;

    expect(college.location).toBe("");
    expect(college.rating).toBe(4.4);
    expect(college.established).toBe(1961);
    expect(college.fees).toBe("₹80,000 per year");
    expect(college.ranking).toBe("Ranked 12th");
    expect(college.description).toContain("College-specific overview");
    expect(college.highlights).toEqual(["Accredited programme"]);
    expect(college.facilities).toEqual(["Library"]);
    expect(college.top_recruiters).toEqual(["Company A"]);
    expect(college.type).toBe("Government");
    expect(college.category).toBe("Arts");
  });

  it("keeps missing records missing", () => {
    expect(normalizeCollegeForDetail(null)).toBeNull();
  });
});
