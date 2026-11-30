import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PeriodicLeadPopup } from "./PeriodicLeadPopup";
import { hasCapturedLead, rememberCapturedLead } from "@/lib/leadSession";

vi.mock("@/lib/analytics", () => ({ trackEvent: vi.fn() }));
vi.mock("@/components/LeadGateDialog", () => ({
  LeadGateDialog: ({ open, onOpenChange, onSuccess, title }: { open: boolean; onOpenChange: (open: boolean) => void; onSuccess: () => void; title: string }) =>
    open ? <div role="dialog"><h2>{title}</h2><button onClick={() => onOpenChange(false)}>Close</button><button onClick={() => { rememberCapturedLead(); onSuccess(); }}>Save lead</button></div> : null,
}));

beforeEach(() => {
  vi.useFakeTimers();
  localStorage.clear();
  document.cookie = "dc_lead_session_v1=; Max-Age=0; Path=/";
});
afterEach(() => vi.useRealTimers());

describe("periodic lead popup", () => {
  it("opens after 2 seconds, then 20 seconds, then every 30 seconds after closing", () => {
    render(<PeriodicLeadPopup />);
    act(() => vi.advanceTimersByTime(1_999));
    expect(screen.queryByRole("dialog")).toBeNull();
    act(() => vi.advanceTimersByTime(1));
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    fireEvent.click(screen.getByText("Close"));
    act(() => vi.advanceTimersByTime(19_999));
    expect(screen.queryByRole("dialog")).toBeNull();
    act(() => vi.advanceTimersByTime(1));
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    fireEvent.click(screen.getByText("Close"));
    act(() => vi.advanceTimersByTime(30_000));
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });

  it("stays hidden on return visits after a saved lead", () => {
    const first = render(<PeriodicLeadPopup />);
    act(() => vi.advanceTimersByTime(2_000));
    fireEvent.click(screen.getByText("Save lead"));
    expect(hasCapturedLead()).toBe(true);
    first.unmount();
    document.cookie = "dc_lead_session_v1=; Max-Age=0; Path=/";
    act(() => vi.setSystemTime(Date.now() + 366 * 24 * 60 * 60 * 1_000));
    render(<PeriodicLeadPopup />);
    act(() => vi.advanceTimersByTime(60_000));
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("waits while another dialog is already open", () => {
    const other = document.createElement("div");
    other.setAttribute("role", "dialog");
    other.setAttribute("data-state", "open");
    document.body.append(other);
    render(<PeriodicLeadPopup />);
    act(() => vi.advanceTimersByTime(2_000));
    expect(screen.queryByText("Save lead")).toBeNull();
    other.remove();
    act(() => vi.advanceTimersByTime(2_000));
    expect(screen.getByText("Save lead")).toBeInTheDocument();
  });

  it("uses the page-specific offer when one is supplied", () => {
    render(<PeriodicLeadPopup title="Get the design guide" source="design_ad_popup" fixedCourse="B.Des" interestedExamSlug="uceed" contactOnly />);
    act(() => vi.advanceTimersByTime(2_000));
    expect(screen.getByRole("heading", { name: "Get the design guide" })).toBeInTheDocument();
  });
});
