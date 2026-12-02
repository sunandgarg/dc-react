import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { ApplyButton } from "./ApplyButton";
import { AMITY_NOIDA_APPLY_URL, isAmityNoidaArticle, isAmityNoidaCollege, isAmityNoidaPage } from "@/lib/amityNoida";

vi.mock("@/components/LeadGateDialog", () => ({ LeadGateDialog: () => <div data-testid="lead-gate" /> }));
vi.mock("@/lib/analytics", () => ({ trackEvent: vi.fn() }));

describe("Amity Noida apply actions", () => {
  it("recognises only the Noida university record", () => {
    expect(isAmityNoidaCollege("amity-university-noida-14738")).toBe(true);
    expect(isAmityNoidaCollege("amity-university-noida")).toBe(true);
    expect(isAmityNoidaCollege("amity-business-school-abs-noida-29277")).toBe(false);
  });

  it("opens the official Amity admissions URL without mounting a lead gate", () => {
    render(<ApplyButton collegeSlug="amity-university-noida-14738" collegeName="Amity University, Noida" label="Apply Now" />);
    expect(screen.getByRole("link", { name: "Apply Now" })).toHaveAttribute("href", AMITY_NOIDA_APPLY_URL);
    expect(screen.queryByTestId("lead-gate")).not.toBeInTheDocument();
  });
  it("routes brochure actions directly and limits the exemption to Amity Noida", () => {
    render(<ApplyButton collegeSlug="amity-university-noida-14738" collegeName="Amity University, Noida" label="Download Brochure" applyMode="lead_then_link" applyUrl="https://example.org/brochure.pdf" />);
    expect(screen.getByRole("link", { name: "Download Brochure" })).toHaveAttribute("href", AMITY_NOIDA_APPLY_URL);
    expect(screen.queryByTestId("lead-gate")).not.toBeInTheDocument();
    expect(isAmityNoidaPage("/news/amity-noida-bca-admission-2027")).toBe(true);
    expect(isAmityNoidaPage("/news/amity-university-noida-placements-2027")).toBe(true);
    expect(isAmityNoidaPage("/news/amity-university-mohali-admission-2027")).toBe(false);
    expect(isAmityNoidaPage(undefined)).toBe(false);
    expect(isAmityNoidaArticle("bca-options-2027", "BCA at Amity Noida in 2027")).toBe(true);
  });
});
