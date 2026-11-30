import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PeriodicLeadPopup } from "./PeriodicLeadPopup";
import { hasCapturedLead, rememberCapturedLead } from "@/lib/leadSession";

vi.mock("@/lib/analytics", () => ({ trackEvent: vi.fn() }));
vi.mock("@/components/LeadGateDialog", () => ({
  LeadGateDialog: ({ open, onOpenChange, onSuccess }: { open: boolean; onOpenChange: (open: boolean) => void; onSuccess: () => void }) =>
    open ? <div role="dialog"><button onClick={() => onOpenChange(false)}>Close</button><button onClick={() => { rememberCapturedLead(); onSuccess(); }}>Save lead</button></div> : null,
}));

beforeEach(() => {
  vi.useFakeTimers();
  localStorage.clear();
  document.cookie = "dc_lead_session_v1=; Max-Age=0; Path=/";
});
afterEach(() => vi.useRealTimers());

describe("periodic lead popup", () => {
  it("opens after 3.5 seconds, then 20 seconds, then every 30 seconds after closing", () => {
    render(<PeriodicLeadPopup />);
    act(() => vi.advanceTimersByTime(3_499));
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
    act(() => vi.advanceTimersByTime(3_500));
    fireEvent.click(screen.getByText("Save lead"));
    expect(hasCapturedLead()).toBe(true);
    first.unmount();
    document.cookie = "dc_lead_session_v1=; Max-Age=0; Path=/";
    act(() => vi.setSystemTime(Date.now() + 366 * 24 * 60 * 60 * 1_000));
    render(<PeriodicLeadPopup />);
    act(() => vi.advanceTimersByTime(60_000));
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});
