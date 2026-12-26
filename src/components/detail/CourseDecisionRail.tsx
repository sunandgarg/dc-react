import { ArrowRight, Download, ListChecks } from "lucide-react";
import { Button } from "@/components/ui/button";
import { LeadCaptureForm } from "@/components/LeadCaptureForm";
import { IITAlumniBadge } from "@/components/IITAlumniBadge";
import { useState } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { trackEvent } from "@/lib/analytics";
import { displayText } from "@/lib/displayText";

interface Props { course: any; }

export function CourseDecisionRail({ course }: Props) {
  const [intent, setIntent] = useState<"guidance" | "syllabus" | null>(null);
  const name = displayText(course.name, "this course");
  const syllabusUrl = typeof course.syllabus_pdf_url === "string" && course.syllabus_pdf_url !== "#" ? course.syllabus_pdf_url : "";
  const openGuidance = (cta: string) => {
    try { trackEvent("cta_click", { page: "course", cta, course_slug: course.slug, entity_name: name }); } catch {}
    setIntent("guidance");
  };

  return <div className="space-y-4">
    <div className="rounded-3xl border border-primary/15 bg-card p-5 shadow-sm md:p-6">
      <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-primary">Make your next decision</p>
      <h2 className="mt-2 text-lg font-bold text-foreground">Find your fit in {name}</h2>
      <p className="mb-5 mt-2 text-sm leading-relaxed text-muted-foreground">Compare eligibility, fees and college options with your goals in mind. Application dates depend on the college.</p>
      <div className="mb-4 flex justify-center"><IITAlumniBadge showTagline={false} /></div>
      <div className="space-y-3">
        <Button onClick={() => openGuidance("Find Best Colleges")} className="h-auto min-h-12 w-full whitespace-normal rounded-xl bg-primary px-4 py-3 text-sm font-bold text-primary-foreground hover:bg-primary/90"><ArrowRight className="mr-2 h-4 w-4 shrink-0" />Get college guidance</Button>
        <Button onClick={() => openGuidance("Talk to Counselor")} variant="outline" className="h-auto min-h-12 w-full whitespace-normal rounded-xl py-3">Talk to a counsellor</Button>
        {syllabusUrl ? <Button onClick={() => { try { trackEvent("cta_click", { page: "course", cta: "Download Syllabus", course_slug: course.slug }); } catch {}; setIntent("syllabus"); }} variant="ghost" className="h-auto min-h-10 w-full whitespace-normal rounded-xl py-2"><Download className="mr-2 h-4 w-4" />Syllabus PDF</Button> : <Button asChild variant="ghost" className="h-auto min-h-10 w-full whitespace-normal rounded-xl py-2"><a href="#syllabus"><ListChecks className="mr-2 h-4 w-4" />Explore syllabus</a></Button>}
      </div>
      <p className="mt-5 border-t border-border pt-4 text-xs leading-relaxed text-muted-foreground">Ask about course options before deciding where to apply.</p>
    </div>
    <Dialog open={intent !== null} onOpenChange={(open) => { if (!open) setIntent(null); }}>
      <DialogContent className="max-w-md overflow-hidden p-0">
        <DialogHeader className="px-5 pt-5"><DialogTitle>{intent === "syllabus" ? `Get the ${name} syllabus` : `Plan your ${name} choices`}</DialogTitle></DialogHeader>
        <div className="p-5 pt-3"><LeadCaptureForm variant="inline" simple title="" subtitle={intent === "syllabus" ? "Share your details to continue to the available syllabus PDF." : "Get help comparing course options, eligibility and fees."} source={`course_rail_${course.slug}`} interestedCourseSlug={course.slug} onSuccess={() => {
          const downloadSyllabus = intent === "syllabus";
          setIntent(null);
          if (downloadSyllabus && syllabusUrl) window.location.assign(syllabusUrl);
        }} /></div>
      </DialogContent>
    </Dialog>
  </div>;
}
