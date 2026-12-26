import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CourseDecisionRail } from "./CourseDecisionRail";

vi.mock("@/components/LeadCaptureForm", () => ({ LeadCaptureForm: ({ source, interestedCourseSlug }: { source: string; interestedCourseSlug: string }) => <form aria-label="Course enquiry" data-source={source}>{interestedCourseSlug}</form> }));
vi.mock("@/components/IITAlumniBadge", () => ({ IITAlumniBadge: () => null }));
vi.mock("@/lib/analytics", () => ({ trackEvent: vi.fn() }));
afterEach(cleanup);
const course = { name: "BBA", slug: "bba" };

describe("course decision actions", () => {
  it("does not manufacture admissions status, interest counts or unavailable downloads", () => {
    render(<CourseDecisionRail course={course} />);
    expect(screen.queryByText(/Admissions open|students exploring|starting package|intake/)).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Syllabus PDF|Download Syllabus/ })).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Explore syllabus" })).toHaveAttribute("href", "#syllabus");
  });
  it("opens a lead enquiry with the original course context", () => {
    render(<CourseDecisionRail course={course} />);
    fireEvent.click(screen.getByRole("button", { name: "Get college guidance" }));
    expect(screen.getByRole("dialog", { name: "Plan your BBA choices" })).toBeInTheDocument();
    expect(screen.getByRole("form", { name: "Course enquiry" })).toHaveAttribute("data-source", "course_rail_bba");
    expect(screen.getByRole("form", { name: "Course enquiry" })).toHaveTextContent("bba");
  });
  it("opens the syllabus enquiry only for a saved PDF", () => {
    render(<CourseDecisionRail course={{ ...course, syllabus_pdf_url: "https://college.example/syllabus.pdf" }} />);
    fireEvent.click(screen.getByRole("button", { name: "Syllabus PDF" }));
    expect(screen.getByRole("dialog", { name: "Get the BBA syllabus" })).toBeInTheDocument();
  });
});
