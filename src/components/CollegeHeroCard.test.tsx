import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CollegeHeroCard } from "./CollegeHeroCard";
import { AMITY_NOIDA_APPLY_URL } from "@/lib/amityNoida";

vi.mock("@/components/CompareToggleButton", () => ({ CompareToggleButton: () => <button>Compare</button> }));
vi.mock("@/components/FavoriteButton", () => ({ FavoriteButton: () => <button>Save</button> }));
vi.mock("@/components/YouTubeVideoButton", () => ({ YouTubeVideoButton: () => null }));
vi.mock("@/lib/analytics", () => ({ trackEvent: vi.fn() }));
vi.mock("@/components/LeadGateDialog", () => ({ LeadGateDialog: ({ open, title, interestedCollegeSlug }: { open: boolean; title: string; interestedCollegeSlug: string }) => open ? <div role="dialog" aria-label={title}>{interestedCollegeSlug}</div> : null }));

afterEach(cleanup);
const college = { name: "Example Institute of Technology", short_name: "Example Institute", slug: "example-institute", location: "Noida, Uttar Pradesh", type: "Private", established: 2001, courses_count: 4, tags: [] };

describe("conversion-focused college hero", () => {
  it("keeps one college heading and a working course-details anchor", () => {
    render(<CollegeHeroCard college={college} />);
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(college.name);
    expect(screen.getByRole("link", { name: "Explore courses & fees" })).toHaveAttribute("href", "#courses");
    expect(screen.getByRole("button", { name: "Compare" })).toBeInTheDocument();
  });
  it("opens the existing college-specific lead gate from the main enquiry action", () => {
    render(<CollegeHeroCard college={college} />);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Get admission guidance" }));
    expect(screen.getByRole("dialog", { name: "Plan your admission to Example Institute" })).toHaveTextContent(college.slug);
  });
  it("preserves the Amity Noida direct-application exception", () => {
    render(<CollegeHeroCard college={{ ...college, name: "Amity University, Noida", slug: "amity-university-noida-14738" }} />);
    expect(screen.getByRole("link", { name: "Apply on the official website" })).toHaveAttribute("href", AMITY_NOIDA_APPLY_URL);
    expect(screen.getByRole("link", { name: "Brochure" })).toHaveAttribute("href", AMITY_NOIDA_APPLY_URL);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
  it("uses the saved college images and recorded facts", () => {
    render(<CollegeHeroCard college={{ ...college, image: "https://example.org/campus.webp", logo: "https://example.org/logo.png" }} />);
    expect(screen.getByRole("img", { name: `${college.name} campus` })).toHaveAttribute("src", "https://example.org/campus.webp");
    expect(screen.getByRole("img", { name: `${college.name} logo` })).toHaveAttribute("src", "https://example.org/logo.png");
    expect(screen.getByText("4 courses")).toBeInTheDocument();
    expect(screen.getByText("Estd. 2001")).toBeInTheDocument();
  });
  it("still works for sparse records without inventing data or open-admission claims", () => {
    render(<CollegeHeroCard college={{ name: "New College", slug: "new-college" }} />);
    expect(screen.getByRole("button", { name: "Get admission guidance" })).toBeInTheDocument();
    expect(screen.queryByRole("img")).not.toBeInTheDocument();
    expect(screen.queryByText(/admissions open|guaranteed|seats left|0 courses|₹/i)).not.toBeInTheDocument();
  });
  it("keeps the brochure behind the existing lead gate for other colleges", () => {
    render(<CollegeHeroCard college={{ ...college, brochure_url: "https://example.org/prospectus.pdf" }} />);
    fireEvent.click(screen.getByRole("button", { name: "Brochure" }));
    expect(screen.getByRole("dialog")).toHaveTextContent(college.slug);
  });
});
