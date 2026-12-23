import { afterEach, expect, it, vi } from "vitest";
import { cleanup, render } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import AllCourses from "./AllCourses";
import AllExams from "./AllExams";

vi.mock("@/hooks/useInfiniteData", () => ({ useInfiniteData: ({ table }: { table: string }) => ({
  items: table === "courses"
    ? [{ slug: "data-science", name: "Data Science", category: "Data Science" }]
    : [{ slug: "study-abroad", name: "Study Abroad", listing_category: "Study Abroad" }],
  totalCount: 1, loadMore: vi.fn(), isLoading: false, isFetchingMore: false, hasMore: false, error: null,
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

afterEach(() => {
  cleanup();
  document.querySelectorAll('link[rel="canonical"], meta[name="robots"]').forEach((node) => node.remove());
});

it.each([
  ["/courses?stream=Data%20Science", "/courses?stream=Data+Science", "courses"],
  ["/exams?category=Study%20Abroad", "/exams?category=Study+Abroad", "exams"],
] as const)("hydrates one normalized canonical for %s", (route, preferred, section) => {
  const edgeCanonical = document.createElement("link");
  edgeCanonical.rel = "canonical";
  edgeCanonical.href = `https://dekhocampus.com${preferred}`;
  document.head.appendChild(edgeCanonical);

  render(<MemoryRouter initialEntries={[route]}>
    {section === "courses" ? <AllCourses /> : <AllExams />}
  </MemoryRouter>);

  const canonicals = document.querySelectorAll<HTMLLinkElement>('link[rel="canonical"]');
  expect(canonicals).toHaveLength(1);
  expect(canonicals[0].href).toBe(`https://dekhocampus.com${preferred}`);
});
