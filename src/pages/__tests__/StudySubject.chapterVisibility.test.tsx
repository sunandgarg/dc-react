import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import StudySubject from "@/pages/StudySubject";

const fixture = vi.hoisted(() => {
  const explanation = "This chapter explains the concepts through worked examples and shows how to apply each equation to examination questions. ".repeat(2);
  return {
    boards: [{ slug: "cbse", name: "CBSE" }],
    subject: { id: "physics-id", slug: "physics", name: "Physics", description: "Class 12 Physics topics." },
    chapters: [
      { id: "old-1", slug: "old-motion", name: "Old motion topic", description: "A brief recap." },
      { id: "electrostatics", slug: "electrostatics", name: "Electrostatics", description: explanation },
      { id: "ray-optics", slug: "ray-optics", name: "Ray Optics", description: "Short notes." },
    ],
    resources: [
      { chapter_id: "old-1", title: "Example PDF", file_url: "https://example.edu/sample.pdf" },
      { chapter_id: "ray-optics", title: "Ray Optics worked notes", content_html: explanation },
    ],
  };
});

vi.mock("@/hooks/useStudyMaterial", () => ({
  useStudyBoards: () => ({ data: fixture.boards }),
  useStudySubject: () => ({ data: fixture.subject, isLoading: false, isError: false }),
  useStudyChapters: () => ({ data: fixture.chapters, isLoading: false, isError: false }),
  useStudyResources: () => ({ data: [] }),
  useAllSubjectResources: () => ({ data: fixture.resources, isLoading: false, isError: false }),
}));
vi.mock("@/components/Navbar", () => ({ Navbar: () => <nav /> }));
vi.mock("@/components/Footer", () => ({ Footer: () => <footer /> }));
vi.mock("@/components/LeadCaptureForm", () => ({ LeadCaptureForm: () => null }));
vi.mock("@/components/study/SubjectNewsSection", () => ({ SubjectNewsSection: () => null }));
vi.mock("@/components/SEO", () => ({
  SEO: ({ canonical, robots }: { canonical?: string; robots?: string }) =>
    <div data-testid="seo" data-canonical={canonical} data-robots={robots} />,
}));

afterEach(cleanup);

function renderPath(path: string) {
  return render(<MemoryRouter initialEntries={[path]}><Routes>
    <Route path="/study-material/:classSlug/:boardSlug/:subjectSlug/:chapterSlug?" element={<StudySubject />} />
  </Routes></MemoryRouter>);
}

describe("school chapter visibility after hydration", () => {
  it("uses the same class heading as edge HTML and omits short unsupported chapters", () => {
    const { getByRole, getAllByText, queryByText } = renderPath("/study-material/class-12/cbse/physics");
    expect(getByRole("heading", { level: 1 }).textContent).toBe("Class 12 Physics");
    expect(getAllByText("Electrostatics").length).toBeGreaterThan(0);
    expect(getAllByText("Ray Optics").length).toBeGreaterThan(0);
    expect(queryByText("Old motion topic")).toBeNull();
  });

  it("shows an unavailable state on an unsupported chapter URL", () => {
    const { getByRole, getByTestId, queryByText } = renderPath("/study-material/class-12/cbse/physics/old-motion");
    expect(getByRole("heading", { level: 1 }).textContent).toBe("Study chapter unavailable");
    expect(getByRole("link", { name: /View Class 12 Physics study material/ }).getAttribute("href"))
      .toBe("/study-material/class-12/cbse/physics");
    expect(getByTestId("seo").getAttribute("data-canonical")).toBe("/study-material/class-12/cbse/physics");
    expect(getByTestId("seo").getAttribute("data-robots")).toBe("noindex, follow");
    expect(queryByText("Electrostatics")).toBeNull();
  });
});
