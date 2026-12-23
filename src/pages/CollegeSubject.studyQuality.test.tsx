import { render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import CollegeSubject from "./CollegeSubject";

const mocks = vi.hoisted(() => ({ resources: [] as Array<Record<string, unknown>>, fail: false }));
vi.mock("@/hooks/useCollegeStudy", () => ({
  useCollegeProgram: () => ({ data: { name: "B.Tech" } }),
  useCollegeUniversity: () => ({ data: { name: "AKTU", short_name: "AKTU" } }),
  useCollegeSubject: () => ({ data: mocks.fail ? undefined : { name: "Engineering Mathematics I", description: "" }, isLoading: false, isError: mocks.fail }),
  useCollegeResources: () => ({ data: mocks.resources, isLoading: false }),
}));
vi.mock("@/components/Navbar", () => ({ Navbar: () => null }));
vi.mock("@/components/Footer", () => ({ Footer: () => null }));
vi.mock("@/components/SEO", () => ({ SEO: ({ robots }: { robots?: string }) => <span data-testid="robots">{robots || "index"}</span> }));

function openSubject() {
  return render(
    <MemoryRouter initialEntries={["/college-study-material/btech/aktu/semester-1/engineering-mathematics-1"]}>
      <Routes>
        <Route path="/college-study-material/:programSlug/:universitySlug/:semSlug/:subjectSlug" element={<CollegeSubject />} />
      </Routes>
    </MemoryRouter>,
  );
}

describe("college subject resource quality", () => {
  it("noindexes a subject with no usable resources and does not expose dead links", () => {
    mocks.resources = [
      { id: "empty", title: "Notes", file_url: "", external_url: "" },
      { id: "seed", title: "Seed PDF", file_url: "https://example.com/seed/resource-7.pdf" },
    ];
    openSubject();
    expect(screen.getByTestId("robots")).toHaveTextContent("noindex, follow");
    expect(screen.getByText("Resources for this subject will be added soon.")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Notes" })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Seed PDF" })).not.toBeInTheDocument();
  });

  it("keeps a working official resource visible and indexable", () => {
    mocks.resources = [{ id: "paper", title: "AKTU mathematics paper", file_url: "https://aktu.ac.in/paper.pdf" }];
    openSubject();
    expect(screen.getByTestId("robots")).toHaveTextContent("index");
    expect(screen.getByRole("link", { name: /AKTU mathematics paper/i })).toHaveAttribute("href", "https://aktu.ac.in/paper.pdf");
  });

  it("preserves server metadata if a direct page load loses its API connection", () => {
    const canonical = document.createElement("link");
    canonical.rel = "canonical";
    canonical.href = "https://dekhocampus.com/college-study-material/btech/aktu/semester-1/engineering-mathematics-1";
    document.head.appendChild(canonical);
    mocks.fail = true;
    try {
      openSubject();
      expect(screen.queryByTestId("robots")).not.toBeInTheDocument();
      expect(canonical.href).toBe("https://dekhocampus.com/college-study-material/btech/aktu/semester-1/engineering-mathematics-1");
    } finally {
      mocks.fail = false;
      canonical.remove();
    }
  });
});
