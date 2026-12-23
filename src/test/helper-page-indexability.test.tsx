import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import EligibilityChecker from "@/pages/EligibilityChecker";
import CollegePredictor from "@/pages/CollegePredictor";
import Resources, { parseResourceSlug } from "@/pages/Resources";
import ToolPage from "@/pages/ToolPage";

vi.mock("@/components/Navbar", () => ({ Navbar: () => null }));
vi.mock("@/components/Footer", () => ({ Footer: () => null }));
vi.mock("@/components/AlsoCheckSection", () => ({ AlsoCheckSection: () => null }));
vi.mock("@/components/LeadGateDialog", () => ({ LeadGateDialog: () => null }));
vi.mock("@/components/AIDisclaimer", () => ({ AIDisclaimer: () => null }));
vi.mock("@/components/tools/DekhoCampusAILoader", () => ({ DekhoCampusAILoader: () => null }));
vi.mock("@/components/FixedCounsellingCTA", () => ({ FixedCounsellingCTA: () => null }));
vi.mock("@/components/DynamicAdBanner", () => ({ DynamicAdBanner: () => null }));
vi.mock("@/components/LeadCaptureForm", () => ({ LeadCaptureForm: () => null }));
vi.mock("@/components/tools/WordCounter", () => ({ WordCounter: () => <p>Word counter tool</p> }));
vi.mock("@/hooks/useResourcesBrowse", () => ({
  useAllResources: () => ({ data: [], isLoading: false }),
  useDistinctSubjects: () => ({ data: [] }),
}));
vi.mock("@/hooks/useStudyMaterial", () => ({ useStudyBoards: () => ({ data: [] }) }));
vi.mock("@tanstack/react-query", async (importOriginal) => {
  const original = await importOriginal<typeof import("@tanstack/react-query")>();
  return {
    ...original,
    useQuery: ({ queryKey }: { queryKey: string[] }) => ({
      data: queryKey[0] === "eligibility-boundary" ? { stream: [], partners: [], all: [] } : [],
      isLoading: false,
    }),
  };
});

function openPage(path: string, route: string, element: React.ReactNode) {
  render(
    <MemoryRouter initialEntries={[path]}>
      <Routes><Route path={route} element={element} /></Routes>
    </MemoryRouter>,
  );
}

function expectHead(canonical: string, shouldIndex: boolean) {
  expect(document.querySelector('link[rel="canonical"]')?.getAttribute("href")).toBe(`https://dekhocampus.com${canonical}`);
  expect(document.querySelector('meta[name="robots"]')?.getAttribute("content"))
    .toMatch(shouldIndex ? /^index, follow/ : /^noindex, follow/);
}

afterEach(() => {
  cleanup();
  document.head.querySelectorAll('link[rel="canonical"], meta[name="robots"]').forEach(el => el.remove());
});

describe("helper page indexing", () => {
  it("keeps the eligibility root indexable and consolidates a saved result to the root", () => {
    openPage("/eligibility-checker", "/eligibility-checker/:slug?", <EligibilityChecker />);
    expectHead("/eligibility-checker", true);
    cleanup();
    openPage("/eligibility-checker/obc-jee-above-90", "/eligibility-checker/:slug?", <EligibilityChecker />);
    expectHead("/eligibility-checker", false);
  });

  it("keeps the predictor root indexable and consolidates a saved result to the root", () => {
    openPage("/college-predictor", "/college-predictor/:slug?", <CollegePredictor />);
    expectHead("/college-predictor", true);
    cleanup();
    openPage("/college-predictor/jee-main-rank-under-10000", "/college-predictor/:slug?", <CollegePredictor />);
    expectHead("/college-predictor", false);
  });

  it("retains valid resource filters without indexing them", () => {
    expect(parseResourceSlug("cbse-class-12-physics-pyq")).toEqual({ valid: true, board: "cbse", classNum: 12, subject: "physics", type: "pyq" });
    expect(parseResourceSlug("icse-class-10-sample-papers")).toEqual({ valid: true, board: "icse", classNum: 10, type: "sample" });
    openPage("/resources/cbse-class-12-physics-pyq", "/resources/:slug?", <Resources />);
    expectHead("/resources", false);
  });

  it("shows an unavailable page for malformed resource filters", () => {
    for (const slug of ["cbse-unknown-physics", "cbse-isc-class-12", "class-7-physics", "physics!!!"]) {
      expect(parseResourceSlug(slug).valid).toBe(false);
    }
    openPage("/resources/cbse-unknown-physics", "/resources/:slug?", <Resources />);
    expect(screen.getByRole("heading", { name: "Resource filter unavailable" })).toBeInTheDocument();
    expectHead("/resources", false);
  });

  it("keeps substantive tool URLs indexable while unknown slugs are unavailable", () => {
    openPage("/tools/word-counter", "/tools/:slug", <ToolPage />);
    expectHead("/tools/word-counter", true);
    cleanup();
    openPage("/tools/no-such-tool", "/tools/:slug", <ToolPage />);
    expect(screen.getByRole("heading", { name: "Tool Not Found" })).toBeInTheDocument();
    expectHead("/tools", false);
  });
});
