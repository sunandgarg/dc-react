import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import AllCourses from "./AllCourses";
import AllExams from "./AllExams";

const state = vi.hoisted(() => ({
  seo: vi.fn(),
  loading: false,
  error: null as Error | null,
  courses: [{ slug: "engineering-course", name: "Engineering course", category: "Engineering" }] as Record<string, unknown>[],
  exams: [{ slug: "board-exam", name: "Board exam", listing_category: "Board" }] as Record<string, unknown>[],
}));

vi.mock("@/hooks/useSEO", () => ({ useSEO: (options: unknown) => state.seo(options) }));
vi.mock("@/hooks/useCanonical", () => ({ useCanonical: () => undefined }));
vi.mock("@/hooks/useInfiniteData", () => ({ useInfiniteData: ({ table }: { table: string }) => ({
  items: state.loading ? [] : table === "courses" ? state.courses : state.exams,
  totalCount: state.loading ? 0 : table === "courses" ? state.courses.length : state.exams.length,
  loadMore: vi.fn(), isLoading: state.loading, isFetchingMore: false, hasMore: false, error: state.error,
}) }));
vi.mock("@/components/Navbar", () => ({ Navbar: () => null }));
vi.mock("@/components/Footer", () => ({ Footer: () => null }));
vi.mock("@/components/PageBreadcrumb", () => ({ PageBreadcrumb: () => null }));
vi.mock("@/components/LeadCaptureForm", () => ({ LeadCaptureForm: () => null }));
vi.mock("@/components/DynamicAdBanner", () => ({ DynamicAdBanner: () => null }));
vi.mock("@/components/AlsoCheckSection", () => ({ AlsoCheckSection: () => null }));
vi.mock("@/components/MobileFilterSheet", () => ({ MobileFilterSheet: () => null }));
vi.mock("@/components/MobileBottomFilter", () => ({ MobileBottomFilter: () => null }));
vi.mock("@/components/CourseCard", () => ({ CourseCard: () => null }));
vi.mock("@/components/ExamCard", () => ({ ExamCard: () => null }));
vi.mock("@/components/SkeletonCards", () => ({ CourseCardSkeleton: () => null, ExamCardSkeleton: () => null }));

const latestSeo = () => state.seo.mock.calls.at(-1)?.[0] as { canonical?: string; robots?: string; title?: string };
const renderRoute = (url: string, page: "courses" | "exams") => render(
  <MemoryRouter initialEntries={[url]}>{page === "courses" ? <AllCourses /> : <AllExams />}</MemoryRouter>,
);

afterEach(() => {
  cleanup();
  state.seo.mockClear();
  state.loading = false;
  state.error = null;
  state.courses = [{ slug: "engineering-course", name: "Engineering course", category: "Engineering" }];
  state.exams = [{ slug: "board-exam", name: "Board exam", listing_category: "Board" }];
  document.querySelector("#dc-edge-fallback")?.remove();
  document.querySelector('meta[data-test-edge-seo]')?.remove();
  document.querySelector('link[data-test-edge-seo]')?.remove();
  window.history.replaceState({}, "", "/");
});

it.each([
  ["Entrance", "Top Entrance Exams in India"],
  ["Board", "Top Board Exams in India"],
  ["Sarkari", "Top Sarkari Exams in India"],
  ["Study Abroad", "Top Study Abroad Exams in India"],
])("uses a category-specific hydrated heading for %s exams", (category, heading) => {
  state.exams = [{ slug: "matching-exam", name: "Matching exam", listing_category: category }];
  const route = `/exams?category=${encodeURIComponent(category)}`;
  const page = renderRoute(route, "exams");
  expect(page.getByRole("heading", { name: heading })).toBeInTheDocument();
  expect(latestSeo().title).toBe(heading);
  expect(latestSeo().robots).toBeUndefined();
});

it.each([
  ["/courses?stream=Data%20Science", "/courses?stream=Data+Science", "courses", "Data Science"],
  ["/exams?category=Study%20Abroad", "/exams?category=Study+Abroad", "exams", "Study Abroad"],
] as const)("normalizes a supported client canonical: %s", (route, preferred, pageType, value) => {
  if (pageType === "courses") state.courses = [{ slug: "data-science", name: "Data Science", category: value }];
  else state.exams = [{ slug: "study-abroad", name: "Study Abroad", listing_category: value }];
  renderRoute(route, pageType);
  expect(latestSeo().canonical).toBe(preferred);
  expect(latestSeo().robots).toBeUndefined();
});

describe.each([
  ["courses", "/courses?stream=Engineering", "courses"],
  ["exams", "/exams?category=Board", "exams"],
] as const)("%s directory query indexability", (section, supportedUrl, table) => {
  it("indexes the unfiltered directory", () => {
    renderRoute(`/${section}`, table);
    expect(latestSeo().robots).toBeUndefined();
    expect(latestSeo().canonical).toBe(`/${section}`);
  });

  it("indexes a supported facet only after matching records load", () => {
    state.loading = true;
    const page = renderRoute(supportedUrl, table);
    expect(latestSeo().robots).toBe("noindex, follow");
    state.loading = false;
    page.rerender(<MemoryRouter initialEntries={[supportedUrl]}>{table === "courses" ? <AllCourses /> : <AllExams />}</MemoryRouter>);
    expect(latestSeo().robots).toBeUndefined();
    expect(latestSeo().canonical).toBe(supportedUrl);
  });

  it("keeps an empty facet out of the index", () => {
    state[table] = [];
    renderRoute(supportedUrl, table);
    expect(latestSeo().robots).toBe("noindex, follow");
  });

  it("keeps a failed client listing request out of the index", () => {
    state.error = new Error("Unavailable");
    renderRoute(supportedUrl, table);
    expect(latestSeo().robots).toBe("noindex, follow");
  });

  it("noindexes unsupported and duplicate filters", () => {
    const unsupportedUrl = table === "courses" ? "/courses?stream=Engineering&mode=Full+Time" : "/exams?category=Board&level=12th";
    renderRoute(unsupportedUrl, table);
    expect(state.seo.mock.calls.some(([options]) => options.robots === "noindex, follow"
      && options.canonical === unsupportedUrl)).toBe(true);
    cleanup();
    state.seo.mockClear();
    const duplicateUrl = table === "courses" ? "/courses?stream=Engineering&stream=Science" : "/exams?category=Board&category=Entrance";
    renderRoute(duplicateUrl, table);
    expect(state.seo.mock.calls.some(([options]) => options.robots === "noindex, follow")).toBe(true);
  });

  it("consolidates tracking-only queries to the root canonical", () => {
    renderRoute(`/${section}?utm_source=test`, table);
    expect(state.seo.mock.calls.some(([options]) => options.robots === "noindex, follow"
      && options.canonical === `/${section}`)).toBe(true);
  });

  it("does not upgrade a server noindex when client data has a row", () => {
    window.history.replaceState({}, "", supportedUrl);
    const canonical = document.createElement("link");
    canonical.rel = "canonical";
    canonical.href = `https://dekhocampus.com${supportedUrl}`;
    canonical.dataset.testEdgeSeo = "";
    document.head.appendChild(canonical);
    const robots = document.createElement("meta");
    robots.name = "robots";
    robots.content = "noindex, follow";
    robots.dataset.testEdgeSeo = "";
    document.head.appendChild(robots);
    const fallback = document.createElement("div");
    fallback.id = "dc-edge-fallback";
    fallback.innerHTML = '<main data-dc-edge-prerender><h1>Filtered results</h1></main>';
    document.body.appendChild(fallback);
    renderRoute(supportedUrl, table);
    expect(latestSeo().robots).toBe("noindex, follow");
  });
});
