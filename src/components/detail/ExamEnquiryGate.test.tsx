import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ExamEnquiryGate } from "./ExamEnquiryGate";

const observed = vi.hoisted(() => ({ props: {} as Record<string, unknown> }));
vi.mock("@/components/LeadGateDialog", () => ({ LeadGateDialog: (props: { open: boolean; title: string; onSuccess: () => void; onOpenChange: (open: boolean) => void }) => {
  observed.props = props as unknown as Record<string, unknown>;
  return props.open ? <div><h2>{props.title}</h2><button onClick={props.onSuccess}>Complete enquiry</button><button onClick={() => props.onOpenChange(false)}>Cancel</button></div> : null;
} }));
afterEach(cleanup);

describe("exam enquiry intent", () => {
  const exam = { name: "Example Exam", slug: "example-exam", logoUrl: "/exam.svg", registrationUrl: "https://exam.example/apply" };
  it("keeps guidance on the page even when an application portal exists", () => {
    const onClose = vi.fn(); const navigate = vi.fn();
    render(<ExamEnquiryGate {...exam} intent="guidance" onClose={onClose} onApplicationContinue={navigate} />);
    expect(observed.props).toMatchObject({ source: "exam_guidance_example-exam", interestedExamSlug: exam.slug, brandLogoUrl: exam.logoUrl, simple: true });
    fireEvent.click(screen.getByRole("button", { name: "Complete enquiry" }));
    expect(onClose).toHaveBeenCalledOnce();
    expect(navigate).not.toHaveBeenCalled();
  });
  it("continues to the saved application portal only after a successful application enquiry", () => {
    const onClose = vi.fn(); const navigate = vi.fn();
    render(<ExamEnquiryGate {...exam} intent="application" onClose={onClose} onApplicationContinue={navigate} />);
    expect(navigate).not.toHaveBeenCalled();
    expect(observed.props.source).toBe("exam_apply_example-exam");
    fireEvent.click(screen.getByRole("button", { name: "Complete enquiry" }));
    expect(onClose).toHaveBeenCalledOnce();
    expect(navigate).toHaveBeenCalledWith(exam.registrationUrl);
  });
  it.each([undefined, "#", "javascript:alert(1)"])("does not invent an application route for %s", (registrationUrl) => {
    const navigate = vi.fn();
    render(<ExamEnquiryGate {...exam} registrationUrl={registrationUrl} intent="application" onClose={vi.fn()} onApplicationContinue={navigate} />);
    expect(screen.getByRole("heading", { name: "Ask about Example Exam applications" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Complete enquiry" }));
    expect(navigate).not.toHaveBeenCalled();
  });
  it("cancels without continuing to the application portal", () => {
    const onClose = vi.fn(); const navigate = vi.fn();
    render(<ExamEnquiryGate {...exam} intent="application" onClose={onClose} onApplicationContinue={navigate} />);
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(onClose).toHaveBeenCalledOnce();
    expect(navigate).not.toHaveBeenCalled();
  });
});
