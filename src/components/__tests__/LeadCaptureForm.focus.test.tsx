import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { saveLeadPhase } from "@/lib/twoStepLead";
import { LeadCaptureForm } from "@/components/LeadCaptureForm";

vi.mock("framer-motion", () => ({
  motion: {
    div: ({ children, initial: _initial, animate: _animate, exit: _exit, whileInView: _whileInView, viewport: _viewport, ...props }: any) => <div {...props}>{children}</div>,
    section: ({ children, initial: _initial, animate: _animate, exit: _exit, whileInView: _whileInView, viewport: _viewport, ...props }: any) => <section {...props}>{children}</section>,
  },
}));
vi.mock("@/components/IITAlumniBadge", () => ({ IITAlumniBadge: () => null }));
vi.mock("@/components/SearchableSelect", () => ({ SearchableSelect: () => null }));
vi.mock("@/hooks/useLocations", () => ({ useStatesAndCities: () => ({ data: { states: [], citiesByState: {} } }) }));
vi.mock("@/hooks/useUserProfile", () => ({ useUserProfile: () => ({ data: null }) }));
vi.mock("@/components/CookieConsent", () => ({ getPrefillCookie: () => ({}), savePrefillCookie: vi.fn() }));
vi.mock("@/components/LeadInlineOtp", () => ({
  useInlineOtp: () => ({ getOtpButton: null, verifyBlock: null, verified: false, requested: false, markMissing: vi.fn() }),
  isValidIndianMobile: (value: string) => /^[6-9]\d{9}$/.test(value),
  PHONE_HINT: "Enter a valid mobile",
  sanitizeIndianMobile: (value: string) => value.replace(/\D/g, "").slice(0, 10),
}));
vi.mock("@/components/ProgramModeToggle", () => ({ ProgramModeToggle: () => null }));
vi.mock("@/components/LeadConsentCheckbox", () => ({
  LeadConsentCheckbox: () => null,
  LEAD_CONSENT_TEXT: "I agree to DekhoCampus Privacy Policy",
}));
vi.mock("@/lib/leadCapture", () => ({ markLeadSubmitted: vi.fn() }));
vi.mock("@/lib/leadTracking", () => ({ detectDeviceType: () => "desktop", inferSourceCategory: () => "website" }));
vi.mock("@/lib/analytics", () => ({ trackEvent: vi.fn(), trackLeadConversion: vi.fn() }));
vi.mock("@/lib/leadConsent", () => ({ setLeadConsentPreference: vi.fn() }));
vi.mock("@/lib/twoStepLead", () => ({ saveLeadPhase: vi.fn() }));

afterEach(cleanup);

describe.each(["card", "banner", "sidebar", "inline", "article-sidebar"] as const)("LeadCaptureForm %s variant", (variant) => {
  it("keeps identity-field focus while typing complete values", async () => {
    render(<LeadCaptureForm variant={variant} source={`focus-${variant}`} />);

    const typeWithoutRemount = (placeholder: string, value: string) => {
      const input = screen.getByPlaceholderText(placeholder);
      input.focus();
      let typed = "";
      for (const character of value) {
        typed += character;
        fireEvent.change(input, { target: { value: typed } });
        expect(screen.getByPlaceholderText(placeholder)).toBe(input);
        expect(document.activeElement).toBe(input);
      }
      expect(input).toHaveValue(value);
    };

    typeWithoutRemount("Your name *", "Rahul Sharma");
    typeWithoutRemount("Email address *", "rahul@example.com");
    typeWithoutRemount("Mobile number *", "9876543210");
  });

  it("shows the page logo and falls back to DekhoCampus if it fails", () => {
    render(<LeadCaptureForm variant={variant} brandLogoUrl="https://example.com/college-logo.png" brandName="Example College" />);
    const logo = screen.getByRole("img", { name: "Example College logo" });
    expect(logo).toHaveAttribute("src", "https://example.com/college-logo.png");
    expect(logo).not.toHaveClass("bg-white");
    fireEvent.error(logo);
    expect(screen.getByRole("img", { name: "DekhoCampus logo" })).toHaveAttribute("src", expect.stringContaining("dc-lead-logo"));
  });
});


describe("page-specific consent", () => {
  it.each([false, true])("saves the exact consent wording with unbranded=%s", async (unbrandedConsent) => {
    vi.mocked(saveLeadPhase).mockResolvedValue({ lead_id: "test-lead" } as Awaited<ReturnType<typeof saveLeadPhase>>);
    render(<LeadCaptureForm unbrandedConsent={unbrandedConsent} />);
    fireEvent.change(screen.getByPlaceholderText("Your name *"), { target: { value: "Test Student" } });
    fireEvent.change(screen.getByPlaceholderText("Email address *"), { target: { value: "test@example.com" } });
    fireEvent.change(screen.getByPlaceholderText("Mobile number *"), { target: { value: "9876543210" } });
    fireEvent.click(screen.getByRole("button", { name: "Save & continue" }));
    await waitFor(() => expect(saveLeadPhase).toHaveBeenLastCalledWith(expect.objectContaining({ consent_text: unbrandedConsent ? "I agree to the Privacy Policy" : "I agree to DekhoCampus Privacy Policy" })));
  });
});

describe("slow identity saves", () => {
  it("opens step two immediately but cannot complete before the durable acknowledgement", async () => {
    let finish!: (value: any) => void;
    vi.mocked(saveLeadPhase).mockClear().mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
    render(<LeadCaptureForm source="JEE-paid" simple interestLabel="Programme" interestOptions={["B.Tech / B.E."]} />);
    fireEvent.change(screen.getByPlaceholderText("Your name *"), { target: { value: "Test Student" } });
    fireEvent.change(screen.getByPlaceholderText("Email address *"), { target: { value: "test@example.com" } });
    fireEvent.change(screen.getByPlaceholderText("Mobile number *"), { target: { value: "9876543210" } });
    fireEvent.click(screen.getByRole("button", { name: "Save & continue" }));
    expect(screen.getByRole("combobox")).toBeEnabled();
    expect(screen.getByRole("button", { name: "Saving details…" })).toBeDisabled();
    fireEvent.change(screen.getByRole("combobox"), { target: { value: "B.Tech / B.E." } });
    fireEvent.submit(screen.getByRole("combobox").closest("form")!);
    expect(saveLeadPhase).toHaveBeenCalledTimes(1);
    finish({ success: true, lead_id: "saved", phase: "identity" });
    await waitFor(() => expect(screen.getByRole("button", { name: "Complete request" })).toBeEnabled());
    expect(screen.getByRole("combobox")).toHaveValue("B.Tech / B.E.");
  });

  it("returns to the filled identity fields when persistence fails", async () => {
    vi.mocked(saveLeadPhase).mockRejectedValueOnce(new Error("Database unavailable"));
    render(<LeadCaptureForm source="JEE-paid" simple />);
    fireEvent.change(screen.getByPlaceholderText("Your name *"), { target: { value: "Test Student" } });
    fireEvent.change(screen.getByPlaceholderText("Email address *"), { target: { value: "test@example.com" } });
    fireEvent.change(screen.getByPlaceholderText("Mobile number *"), { target: { value: "9876543210" } });
    fireEvent.click(screen.getByRole("button", { name: "Save & continue" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Save & continue" })).toBeEnabled());
    expect(screen.getByPlaceholderText("Email address *")).toHaveValue("test@example.com");
  });
});


it("requires OTP for the ZIP before saving any identity", async () => {
  vi.mocked(saveLeadPhase).mockClear();
  render(<LeadCaptureForm otpDownload="jee-main-171-papers" />);
  fireEvent.change(screen.getByPlaceholderText("Your name *"), { target: { value: "Test Student" } });
  fireEvent.change(screen.getByPlaceholderText("Email address *"), { target: { value: "test@example.com" } });
  fireEvent.change(screen.getByPlaceholderText("Mobile number *"), { target: { value: "9876543210" } });
  fireEvent.click(screen.getByRole("button", { name: "Save & continue" }));
  expect(saveLeadPhase).not.toHaveBeenCalled();
  expect(screen.getByPlaceholderText("Mobile number *")).toBeVisible();
});
