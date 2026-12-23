import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import News from "@/pages/News";

const archive = vi.hoisted(() => {
  const first = {
    id: "article-1", slug: "first-story", title: "First story", description: "",
    featured_image: null, category: "News", tags: ["admissions calendar"],
    created_at: "2026-12-20T00:00:00Z", featured_rank: null, language_code: "en",
  };
  return {
    first,
    pinned: [] as unknown[],
    data: { pages: [{ page: 1, rows: [first], total: 1 }] },
  };
});

vi.mock("@/components/Navbar", () => ({ Navbar: () => <nav /> }));
vi.mock("@/components/Footer", () => ({ Footer: () => <footer /> }));
vi.mock("@/components/LeadCaptureForm", () => ({ LeadCaptureForm: () => null }));
vi.mock("@/components/DynamicAdBanner", () => ({ DynamicAdBanner: () => null }));
vi.mock("@/components/AlsoCheckSection", () => ({ AlsoCheckSection: () => null }));
vi.mock("@/components/ads/GoogleAd", () => ({ GoogleAd: () => null }));
vi.mock("@/hooks/useExamsData", () => ({ useImportantExams: () => ({ data: archive.pinned }) }));
vi.mock("@/hooks/useArticleCategories", () => ({ useArticleCategories: () => ({ data: archive.pinned }) }));
vi.mock("@/components/SEO", () => ({
  SEO: ({ canonical, robots }: { canonical?: string; robots?: string }) =>
    <div data-testid="seo" data-canonical={canonical} data-robots={robots} />,
}));
vi.mock("@tanstack/react-query", async () => {
  const actual = await vi.importActual<typeof import("@tanstack/react-query")>("@tanstack/react-query");
  return {
    ...actual,
    useInfiniteQuery: () => ({
      data: archive.data,
      isLoading: false, isFetching: false, hasNextPage: false, isFetchNextPageError: false,
      fetchNextPage: vi.fn(),
    }),
    useQuery: () => ({ data: archive.pinned, isLoading: false }),
  };
});
vi.mock("@/integrations/backend/client", () => ({
  backendClient: { from: () => ({ select: () => ({ eq: () => ({}) }) }) },
}));

afterEach(() => {
  cleanup();
  archive.data.pages[0].total = 1;
  archive.data.pages[0].rows = [archive.first];
});

function renderTag(url: string) {
  return render(<MemoryRouter initialEntries={[url]}><Routes>
    <Route path="/news/tag/:tag" element={<News />} />
  </Routes></MemoryRouter>);
}

describe("news tag archive indexability", () => {
  it("keeps a one-article archive readable but noindex", () => {
    const { getByTestId } = renderTag("/news/tag/admissions-calendar");
    expect(getByTestId("seo").getAttribute("data-robots")).toBe("noindex, follow");
    expect(getByTestId("seo").getAttribute("data-canonical")).toBe("/news/tag/admissions-calendar");
  });

  it("indexes a clean archive with two distinct articles", () => {
    archive.data.pages[0].total = 2;
    archive.data.pages[0].rows = [archive.first, { ...archive.first, id: "article-2", slug: "second-story", title: "Second story" }];
    const { getByTestId } = renderTag("/news/tag/admissions-calendar");
    expect(getByTestId("seo").getAttribute("data-robots")).toBeNull();
    expect(getByTestId("seo").getAttribute("data-canonical")).toBe("/news/tag/admissions-calendar");
  });

  it("consolidates a paginated view even when the archive has many articles", () => {
    archive.data.pages[0].total = 11;
    const { getByTestId } = renderTag("/news/tag/admissions-calendar?page=2");
    expect(getByTestId("seo").getAttribute("data-robots")).toBe("noindex, follow");
    expect(getByTestId("seo").getAttribute("data-canonical")).toBe("/news/tag/admissions-calendar");
  });
});
