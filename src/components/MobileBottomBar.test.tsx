import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MobileBottomBar } from "./MobileBottomBar";
import { AMITY_NOIDA_APPLY_URL } from "@/lib/amityNoida";

vi.mock("@/components/LeadCaptureForm", () => ({ LeadCaptureForm: ({ interestedCollegeSlug }: { interestedCollegeSlug?: string }) => <form aria-label="Admission enquiry">{interestedCollegeSlug}</form> }));
vi.mock("@/components/LeadGateDialog", () => ({ LeadGateDialog: () => null }));
vi.mock("@/lib/courseFeePdf", () => ({ downloadCourseFeePDF: vi.fn() }));
vi.mock("@/lib/analytics", () => ({ trackEvent: vi.fn() }));
afterEach(cleanup);

describe("mobile college conversion actions", () => {
  it("offers guidance without inventing an open admission year", () => {
    render(<MobileBottomBar type="college" slug="sample-college" collegeName="Sample College" />);
    expect(screen.getByText("Sample College - admission guidance")).toBeInTheDocument();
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
  it("preserves the existing course-page primary action", () => {
    render(<MobileBottomBar type="course" slug="bba" />);
    expect(screen.getByRole("button", { name: "Apply Now", exact: true })).toBeInTheDocument();
  });
});
