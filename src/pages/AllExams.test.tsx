import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, useLocation } from "react-router-dom";
import AllExams from "./AllExams";

const { query, loadMore, examItems } = vi.hoisted(() => ({ query: vi.fn(), loadMore: vi.fn(), examItems: vi.fn(() => [] as { slug: string; name: string; full_name: string }[]) }));
vi.mock("@/hooks/useInfiniteData", () => ({ useInfiniteData: (config: unknown) => {
  query(config);
  return { items: examItems(), totalCount: 0, loadMore, isLoading: false, isFetchingMore: false, hasMore: true, error: null };
} }));
vi.mock("@/hooks/useSEO", () => ({ useSEO: () => undefined }));
vi.mock("@/hooks/useCanonical", () => ({ useCanonical: () => undefined }));
vi.mock("@/components/Navbar", () => ({ Navbar: () => null }));
vi.mock("@/components/Footer", () => ({ Footer: () => null }));
vi.mock("@/components/PageBreadcrumb", () => ({ PageBreadcrumb: () => null }));
vi.mock("@/components/LeadCaptureForm", () => ({ LeadCaptureForm: () => null }));
vi.mock("@/components/DynamicAdBanner", () => ({ DynamicAdBanner: () => null }));
vi.mock("@/components/AlsoCheckSection", () => ({ AlsoCheckSection: () => null }));
vi.mock("@/components/InlineAdSlot", () => ({ InlineAdSlot: () => null }));
vi.mock("@/components/MobileFilterSheet", () => ({ MobileFilterSheet: () => null }));
vi.mock("@/components/MobileBottomFilter", () => ({ MobileBottomFilter: () => null }));
vi.mock("@/components/ExamCard", () => ({ ExamCard: () => null }));
vi.mock("@/components/SkeletonCards", () => ({ ExamCardSkeleton: () => null }));

afterEach(() => { cleanup(); query.mockClear(); examItems.mockReturnValue([]); });
const CurrentPath = () => <output data-testid="current-path">{useLocation().pathname}</output>;
const renderRoute = (route: string) => render(<MemoryRouter initialEntries={[route]}><AllExams /><CurrentPath /></MemoryRouter>);
const lastQuery = () => query.mock.calls.at(-1)![0];

describe("Exam scope and educational-level listing parity", () => {
  it("offers an FMGE match beside the exam search and opens its page", () => {
    examItems.mockReturnValue([{ slug: "fmge-30617", name: "FMGE", full_name: "Foreign Medical Graduate Examination" }]);
    renderRoute("/exams?search=FMGE");
    fireEvent.focus(screen.getByRole("textbox", { name: "Search exams" }));
    fireEvent.click(screen.getByRole("button", { name: /FMGE Foreign Medical Graduate Examination/ }));
    expect(screen.getByTestId("current-path")).toHaveTextContent("/exams/fmge-30617");
  });
  it("only requests another page after Show more is clicked", () => {
    renderRoute("/exams");
    fireEvent.scroll(window);
    expect(loadMore).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Show more exams" }));
    expect(loadMore).toHaveBeenCalledTimes(1);
  });

  it.each(["national", "state"])("queries %s curated scope without sending it as an education level", (scope) => {
    renderRoute(`/exams/top-${scope}-entrance-exams-in-india`);
    expect(lastQuery().filters.level).toEqual([scope === "national" ? "National" : "State"]);
    expect(lastQuery().arrayFilters.education_levels).toEqual([]);
  });

  it("keeps UG filtering independent of national scope across query URLs", () => {
    renderRoute("/exams?level=National&level=UG");
    expect(lastQuery().filters.level).toEqual(["National"]);
    expect(lastQuery().arrayFilters.education_levels).toEqual(["UG"]);
  });

  it("removes the hidden scope when the visitor clears filters", () => {
    renderRoute("/exams/top-national-entrance-exams-in-india");
    fireEvent.click(screen.getByRole("button", { name: "Clear all" }));
    expect(lastQuery().filters.level).toBeUndefined();
    expect(lastQuery().arrayFilters.education_levels).toEqual([]);
  });
});
