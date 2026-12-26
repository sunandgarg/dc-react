import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { EntityDetailSidebar } from "./EntityDetailSidebar";

vi.mock("@/components/ads/GoogleAd", () => ({ GoogleAd: () => null }));
afterEach(cleanup);
const props = { title: "Example College", pageKey: "college-detail" as const, leadForm: <form aria-label="College enquiry" />, children: <p>More college information</p> };

describe("college enquiry priority", () => {
  it("places the enquiry before advertisements and sharing controls when enabled", () => {
    render(<EntityDetailSidebar {...props} prioritizeLeadForm />);
    const form = screen.getByRole("form", { name: "College enquiry" });
    const advert = screen.getByRole("region", { name: "Advertisement" });
    const share = screen.getByRole("region", { name: "Share this page" });
    expect(form.compareDocumentPosition(advert) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(form.compareDocumentPosition(share) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
  it("retains the existing order for other detail-page layouts", () => {
    render(<EntityDetailSidebar {...props} />);
    expect(screen.getByRole("region", { name: "Advertisement" }).compareDocumentPosition(screen.getByRole("form", { name: "College enquiry" })) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
});
