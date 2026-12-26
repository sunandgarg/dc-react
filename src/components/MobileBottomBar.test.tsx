import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MobileBottomBar } from "./MobileBottomBar";
import { AMITY_NOIDA_APPLY_URL } from "@/lib/amityNoida";

vi.mock("@/components/LeadCaptureForm", () => ({ LeadCaptureForm: ({ source, interestedCollegeSlug, interestedCourseSlug, interestedExamSlug }: { source?: string; interestedCollegeSlug?: string; interestedCourseSlug?: string; interestedExamSlug?: string }) => <form aria-label="Admission enquiry" data-source={source}>{interestedCollegeSlug || interestedCourseSlug || interestedExamSlug}</form> }));
vi.mock("@/components/LeadGateDialog", () => ({ LeadGateDialog: () => null }));
vi.mock("@/lib/courseFeePdf", () => ({ downloadCourseFeePDF: vi.fn() }));
vi.mock("@/lib/analytics", () => ({ trackEvent: vi.fn() }));
afterEach(cleanup);

describe("mobile college conversion actions", () => {
  it("offers guidance without inventing an open admission year", () => {
    render(<MobileBottomBar type="college" slug="sample-college" collegeName="Sample College" />);
    expect(screen.getByText("Sample College - admission guidance")).toBeInTheDocument();
    expect(document.body).not.toHaveClass("dc-course-exam-actions-visible");
    expect(screen.queryByText(/Apply Now for|2026 Admissions|2027 Admissions/)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Get guidance", exact: true }));
    expect(screen.getByRole("dialog", { name: "Plan your admission to Sample College" })).toBeInTheDocument();
    expect(screen.getByRole("form", { name: "Admission enquiry" })).toHaveTextContent("sample-college");
  });
  it("keeps Amity application and download actions direct", () => {
    render(<MobileBottomBar type="college" slug="amity-university-noida-14738" collegeName="Amity Noida" />);
    for (const name of ["Apply Now", "Brochure", "Course & Fee"]) expect(screen.getByRole("link", { name })).toHaveAttribute("href", AMITY_NOIDA_APPLY_URL);
    expect(screen.queryByRole("form")).not.toBeInTheDocument();
  });
  it.each(["course", "exam"] as const)("opens a contextual guidance form for %s without promising an application or a missing download", (type) => {
    const { unmount } = render(<MobileBottomBar type={type} slug="sample" brandName="Sample" />);
    expect(document.body).toHaveClass("dc-course-exam-actions-visible");
    expect(screen.queryByRole("button", { name: "Apply Now", exact: true })).not.toBeInTheDocument();
    expect(screen.queryByText("Download Guide")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Get guidance", exact: true }));
    expect(screen.getByRole("form", { name: "Admission enquiry" })).toHaveTextContent("sample");
    expect(screen.getByRole("form", { name: "Admission enquiry" })).toHaveAttribute("data-source", `mobile_bottom_${type}_sample`);
    unmount();
    expect(document.body).not.toHaveClass("dc-course-exam-actions-visible");
  });
});
