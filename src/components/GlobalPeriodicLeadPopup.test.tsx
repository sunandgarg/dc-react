import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter, useNavigate } from "react-router-dom";
import { GlobalPeriodicLeadPopup } from "./GlobalPeriodicLeadPopup";

vi.mock("@/components/PeriodicLeadPopup", () => ({ PeriodicLeadPopup: ({ source = "periodic_popup" }: { source?: string }) => <div role="dialog">{source}</div> }));
afterEach(cleanup);
function NavigateToAmity() { const navigate = useNavigate(); return <button onClick={() => navigate("/colleges/amity-university-noida-14738")}>Go to Amity</button>; }

describe("route-aware periodic lead popup", () => {
  it("unmounts an open site popup when navigating to the exempt Amity college page", () => {
    render(<MemoryRouter initialEntries={["/colleges/example-university"]}><NavigateToAmity /><GlobalPeriodicLeadPopup /></MemoryRouter>);
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Go to Amity" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
  for (const path of ["/colleges/amity-university-noida-14738", "/news/amity-noida-design-courses-2027", "/admin/articles", "/auth"]) {
    it(`does not mount a lead popup on ${path}`, () => {
      render(<MemoryRouter initialEntries={[path]}><GlobalPeriodicLeadPopup /></MemoryRouter>);
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    });
  }
  it("keeps the design-specific popup and normal site popup routing", () => {
    const view = render(<MemoryRouter initialEntries={["/ad/design"]}><GlobalPeriodicLeadPopup /></MemoryRouter>);
    expect(screen.getByRole("dialog")).toHaveTextContent("design_ad_popup");
    view.unmount();
    render(<MemoryRouter initialEntries={["/colleges/amity-university-mohali"]}><GlobalPeriodicLeadPopup /></MemoryRouter>);
    expect(screen.getByRole("dialog")).toHaveTextContent("periodic_popup");
  });
});
