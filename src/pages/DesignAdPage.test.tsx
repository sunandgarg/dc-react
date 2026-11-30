import { act, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import DesignAdPage from "./DesignAdPage";
import { LEAD_CAPTURED_KEY, LEAD_SESSION_EVENT } from "@/lib/leadSession";

vi.mock("@/components/Navbar", () => ({ Navbar: () => null }));
vi.mock("@/components/Footer", () => ({ Footer: () => null }));
vi.mock("@/hooks/useSEO", () => ({ useSEO: () => null }));
vi.mock("@/lib/analytics", () => ({ trackEvent: vi.fn() }));
vi.mock("@/components/LeadGateDialog", () => ({
  LeadGateDialog: ({ open, onSuccess }: { open: boolean; onSuccess: () => void }) =>
    open ? <div role="dialog"><button onClick={onSuccess}>Complete lead</button></div> : null,
}));

beforeEach(() => {
  localStorage.clear();
  document.cookie = "dc_lead_session_v1=; Max-Age=0; Path=/";
  Element.prototype.scrollIntoView = vi.fn();
});

describe("design ad page", () => {
  it("opens the lead form before revealing the real guide and official papers", () => {
    render(<MemoryRouter><DesignAdPage /></MemoryRouter>);
    expect(screen.getByRole("img", { name: /Bachelor of Design stream guide/ })).toHaveAttribute("src", "/assets/design-streams-ad-creative.webp");
    expect(screen.queryByRole("link", { name: "Open 2026 question paper PDF" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Get guide + UCEED papers" }));
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    fireEvent.click(screen.getByText("Complete lead"));
    expect(screen.getByRole("link", { name: /Download the design stream guide/ })).toHaveAttribute("href", "/assets/design-stream-guide.pdf");
    expect(screen.getByRole("link", { name: "Open 2026 question paper PDF" })).toHaveAttribute("href", "https://www.uceed.iitb.ac.in/2026/assets/downloads/qps/UCEED_2026_Question_Paper.pdf");
    expect(screen.getByRole("link", { name: "Open 2026 final answer key PDF" })).toHaveAttribute("href", "https://www.uceed.iitb.ac.in/2026/assets/downloads/qps/UCEED2026_Answer_Key.pdf");
  });

  it("keeps resources open for a returning lead", () => {
    localStorage.setItem(LEAD_CAPTURED_KEY, "1");
    render(<MemoryRouter><DesignAdPage /></MemoryRouter>);
    expect(screen.getByRole("link", { name: /Download the design stream guide/ })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Get guide + UCEED papers" }));
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("unlocks resources after the site-wide popup saves a lead", () => {
    render(<MemoryRouter><DesignAdPage /></MemoryRouter>);
    localStorage.setItem(LEAD_CAPTURED_KEY, "1");
    act(() => window.dispatchEvent(new Event(LEAD_SESSION_EVENT)));
    expect(screen.getByRole("link", { name: /Download the design stream guide/ })).toBeInTheDocument();
  });

  it("shows every official year and its matching paper and key after one lead", () => {
    render(<MemoryRouter><DesignAdPage /></MemoryRouter>);
    const yearButtons = screen.getAllByRole("button", { name: /^20(?:1[5-9]|2[0-6])$/ });
    expect(yearButtons).toHaveLength(12);
    fireEvent.click(screen.getByRole("button", { name: "2020" }));
    fireEvent.click(screen.getByRole("button", { name: "Get 2020 paper and key" }));
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    fireEvent.click(screen.getByText("Complete lead"));
    expect(screen.getByRole("link", { name: "Open 2020 question paper PDF" })).toHaveAttribute("href", "https://www.uceed.iitb.ac.in/2026/assets/downloads/qps/UCEED2020_Question_Paper.pdf");
    expect(screen.getByRole("link", { name: "Open 2020 final answer key PDF" })).toHaveAttribute("href", "https://www.uceed.iitb.ac.in/2026/assets/downloads/qps/UCEED2020_Answer_Key.pdf");
  });
});
