import { LeadGateDialog } from "@/components/LeadGateDialog";

interface ExamEnquiryGateProps {
  intent: "guidance" | "application" | null;
  name: string;
  slug: string;
  logoUrl?: string;
  registrationUrl?: string;
  onClose: () => void;
  onApplicationContinue: (url: string) => void;
}

/** Guidance never sends a student to the application portal by accident. */
export function ExamEnquiryGate({ intent, name, slug, logoUrl, registrationUrl, onClose, onApplicationContinue }: ExamEnquiryGateProps) {
  const application = intent === "application";
  const destination = registrationUrl && /^https?:\/\//i.test(registrationUrl) ? registrationUrl : undefined;
  return <LeadGateDialog
    open={intent !== null}
    onOpenChange={(open) => { if (!open) onClose(); }}
    title={application ? (destination ? `${name} application portal` : `Ask about ${name} applications`) : `Plan your ${name} preparation`}
    subtitle={application && destination ? "Share your details to continue to the application portal. Complete the official application there." : "Get help with eligibility, preparation and the next steps for your exam."}
    source={application ? `exam_apply_${slug}` : `exam_guidance_${slug}`}
    simple
    interestedExamSlug={slug}
    brandLogoUrl={logoUrl}
    brandName={name}
    onSuccess={() => {
      onClose();
      if (application && destination) onApplicationContinue(destination);
    }}
  />;
}
