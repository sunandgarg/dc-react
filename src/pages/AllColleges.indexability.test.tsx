import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import AllColleges from "./AllColleges";

const state = vi.hoisted(() => ({
  seo: vi.fn(),
  loading: false,
  error: null as Error | null,
  rows: [{ id: "1", name: "College in Noida", state: "Uttar Pradesh", city: "Noida" }] as Record<string, unknown>[],
}));

vi.mock("@/hooks/useSEO", () => ({ useSEO: (options: unknown) => state.seo(options) }));
vi.mock("@/hooks/useCanonical", () => ({ useCanonical: () => undefined }));
vi.mock("@/hooks/useCollegeDirectory", () => ({ useCollegeDirectory: () => ({
  data: state.loading ? undefined : { pages: [state.rows] },
  isLoading: state.loading,
  isFetchingNextPage: false,
  hasNextPage: false,
  fetchNextPage: vi.fn(),
  error: state.error,
}) }));
vi.mock("@/hooks/useLocations", () => ({ useStatesAndCities: () => ({ data: { states: [], citiesByState: {} } }) }));
vi.mock("@/components/Navbar", () => ({ Navbar: () => null }));
vi.mock("@/components/Footer", () => ({ Footer: () => null }));
vi.mock("@/components/PageBreadcrumb", () => ({ PageBreadcrumb: () => null }));
vi.mock("@/components/LeadCaptureForm", () => ({ LeadCaptureForm: () => null }));
vi.mock("@/components/DynamicAdBanner", () => ({ DynamicAdBanner: () => null }));
vi.mock("@/components/AlsoCheckSection", () => ({ AlsoCheckSection: () => null }));
vi.mock("@/components/MobileFilterSheet", () => ({ MobileFilterSheet: () => null }));
vi.mock("@/components/MobileBottomFilter", () => ({ MobileBottomFilter: () => null }));
vi.mock("@/components/FilterAccordion", () => ({ FilterAccordionGroup: () => null }));
vi.mock("@/components/CollegeCard", () => ({ CollegeCard: () => null }));
vi.mock("@/components/SkeletonCards", () => ({ CollegeCardSkeleton: () => null }));

const latestSeo = () => state.seo.mock.calls.at(-1)?.[0] as { canonical?: string; robots?: string };
const renderRoute = (url: string) => render(<MemoryRouter initialEntries={[url]}><AllColleges /></MemoryRouter>);

afterEach(() => {
  cleanup();
  state.seo.mockClear();
  state.loading = false;
  state.error = null;
  state.rows = [{ id: "1", name: "College in Noida", state: "Uttar Pradesh", city: "Noida" }];
  document.querySelector("#dc-edge-fallback")?.remove();
  document.querySelector('meta[data-test-edge-seo]')?.remove();
  document.querySelector('link[data-test-edge-seo]')?.remove();
  window.history.replaceState({}, "", "/");
});

describe("college directory query indexability", () => {
  it("indexes the unfiltered directory", () => {
    renderRoute("/colleges");
    expect(latestSeo().robots).toBeUndefined();
    expect(latestSeo().canonical).toBe("/colleges");
  });

  it("indexes a supported location only after matching active records load", () => {
    state.loading = true;
    const page = renderRoute("/colleges?state=Uttar+Pradesh&city=Noida");
    expect(latestSeo().robots).toBe("noindex, follow");
    state.loading = false;
    page.rerender(<MemoryRouter initialEntries={["/colleges?state=Uttar+Pradesh&city=Noida"]}><AllColleges /></MemoryRouter>);
    expect(latestSeo().robots).toBeUndefined();
  });

  it("keeps a zero-result location noindex after loading", () => {
    state.rows = [];
    renderRoute("/colleges?state=Uttar+Pradesh&city=Noida");
    expect(latestSeo().robots).toBe("noindex, follow");
  });

  it("does not index unsupported and duplicate query filters", () => {
    renderRoute("/colleges?stream=Engineering");
    expect(state.seo.mock.calls.some(([options]) => options.robots === "noindex, follow"
      && options.canonical === "/colleges?stream=Engineering")).toBe(true);
    cleanup();
    state.seo.mockClear();
    renderRoute("/colleges?state=Uttar+Pradesh&state=Delhi");
    expect(state.seo.mock.calls.some(([options]) => options.robots === "noindex, follow")).toBe(true);
  });

  it("uses the parent canonical for an unknown query key while keeping it noindex", () => {
    renderRoute("/colleges?utm_source=test");
    expect(state.seo.mock.calls.some(([options]) => options.robots === "noindex, follow"
      && options.canonical === "/colleges")).toBe(true);
  });

  it("preserves a matching server noindex even if client data has a row", () => {
    window.history.replaceState({}, "", "/colleges?state=Uttar+Pradesh&city=Noida");
    const canonical = document.createElement("link");
    canonical.rel = "canonical";
    canonical.href = "https://dekhocampus.com/colleges?state=Uttar+Pradesh&city=Noida";
    canonical.dataset.testEdgeSeo = "";
    document.head.appendChild(canonical);
    const robots = document.createElement("meta");
    robots.name = "robots";
    robots.content = "noindex, follow";
    robots.dataset.testEdgeSeo = "";
    document.head.appendChild(robots);
    const fallback = document.createElement("div");
    fallback.id = "dc-edge-fallback";
    fallback.innerHTML = '<main data-dc-edge-prerender><h1>Colleges in Noida</h1></main>';
    document.body.appendChild(fallback);
    renderRoute("/colleges?state=Uttar+Pradesh&city=Noida");
    expect(latestSeo().robots).toBe("noindex, follow");
  });
});
