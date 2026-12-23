import { CircleDot } from "lucide-react";
import { displayRating } from "@/lib/ratings";

interface Props {
  college: any;
}

/**
 * 2026 redesign - conversational AI insight at the top of the read.
 * Shows the admin-written summary when available, or a factual snapshot from
 * recorded fields. Missing facts must not become invented ratings or urgency.
 */
export function CollegeAIInsight({ college }: Props) {
  const name = college.short_name || college.name;
  const summary = String((college as any).ai_summary || "").trim();
  const rating = Number(college.rating);
  const hasRating = Number.isFinite(rating) && rating > 0 && rating <= 5;

  const fallback = (
    <>
      {name}{college.location ? ` is listed in ${college.location}` : ""}.
      {hasRating && <> DekhoCampus rating: <span className="font-bold text-slate-900">{displayRating(rating)}/5</span>.</>}
      {college.placement && <> Reported average package: <span className="font-bold text-slate-900">{college.placement}</span>.</>}
      {" "}Check the current programme, eligibility, fee and admission details with the institution before applying.
    </>
  );

  return (
    <section className="bg-blue-50/60 border border-blue-100 rounded-3xl p-5 md:p-6">
      <div className="flex items-center gap-3 mb-3 md:mb-4">
        <div className="w-9 h-9 rounded-full bg-blue-600 flex items-center justify-center shadow-sm shadow-blue-200">
          <CircleDot className="w-4 h-4 text-white" />
        </div>
        <span className="font-bold text-blue-700 text-sm md:text-base">
          {summary ? "DekhoCampus AI Insight" : "College snapshot"}
        </span>
      </div>
      <p className="text-slate-700 leading-relaxed text-sm md:text-base">
        {summary ? summary : fallback}
      </p>
    </section>
  );
}
