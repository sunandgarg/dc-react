import { useState } from "react";
import { ArrowRight, Download, ExternalLink } from "lucide-react";
import { Button } from "@/components/ui/button";
import { LeadGateDialog } from "@/components/LeadGateDialog";
import { IITAlumniBadge } from "@/components/IITAlumniBadge";
import { trackEvent } from "@/lib/analytics";
import { resolveExamLogo } from "@/lib/examBranding";

interface Props {
  exam: any;
  onDownloadSample?: () => void;
}

/**
 * 2026 redesign - sticky decision rail for an exam.
 * Primary (Apply) → Secondary (Mentor) → Tertiary (Sample Paper).
 */
export function ExamDecisionRail({ exam, onDownloadSample }: Props) {
  const [open, setOpen] = useState(false);
  const [destination, setDestination] = useState<string | null>(null);
  const hasSamplePaper = Boolean(exam.sample_paper_url && exam.sample_paper_url !== "#");

  return (
    <div className="space-y-4">
      <div className="bg-card rounded-3xl p-5 md:p-6 shadow-sm border border-primary/15">
        <p className="text-center text-muted-foreground text-xs md:text-sm mb-6">Check the official notice for current application dates.</p>

        <div className="flex justify-center mb-4"><IITAlumniBadge showTagline={false} /></div>

        <div className="space-y-3">
          <Button
            onClick={() => {
              try { trackEvent("cta_click", { page: "exam", cta: "Apply Now", exam_slug: exam.slug, entity_name: exam.name }); } catch {}
              setDestination(exam.registration_url && exam.registration_url !== "#" ? exam.registration_url : null);
              setOpen(true);
            }}
            className="w-full h-auto whitespace-normal bg-primary hover:bg-primary/90 text-primary-foreground font-bold py-4 rounded-xl  text-sm md:text-base"
          >
            {exam.registration_url && exam.registration_url !== "#" ? <ExternalLink className="w-4 h-4 mr-2" /> : <ArrowRight className="w-4 h-4 mr-2" />}
            {exam.registration_url && exam.registration_url !== "#" ? "View application portal" : "Ask about applications"}
          </Button>

          <Button
            onClick={() => { try { trackEvent("cta_click", { page: "exam", cta: "Talk to a counsellor", exam_slug: exam.slug, entity_name: exam.name }); } catch {}; setDestination(null); setOpen(true); }}
            variant="outline"
            className="w-full h-auto whitespace-normal border border-border text-foreground hover:bg-primary/5 font-bold py-4 rounded-xl"
          >
            Talk to a counsellor
          </Button>

          {hasSamplePaper && <Button
            onClick={() => { try { trackEvent("cta_click", { page: "exam", cta: "Download Sample Paper", exam_slug: exam.slug, entity_name: exam.name }); } catch {}; (onDownloadSample ?? (() => setOpen(true)))(); }}
            variant="ghost"
            className="w-full bg-transparent text-muted-foreground hover:text-foreground hover:bg-muted font-semibold py-2 text-sm"
          >
            <Download className="w-4 h-4 mr-2" /> Download Sample Paper
          </Button>}
        </div>
      </div>

      <LeadGateDialog
        open={open}
        onOpenChange={setOpen}
        title={destination ? `${exam.name} application portal` : `Get prep guidance for ${exam.name}`}
        subtitle="Share your contact details, then choose your course and location."
        source={destination ? `exam_apply_${exam.slug}` : `exam_rail_${exam.slug}`}
        simple
        interestedExamSlug={exam.slug}
        brandLogoUrl={resolveExamLogo(exam)}
        brandName={exam.name}
        onSuccess={() => {
          setOpen(false);
          if (destination) window.location.assign(destination);
        }}
      />
    </div>
  );
}
