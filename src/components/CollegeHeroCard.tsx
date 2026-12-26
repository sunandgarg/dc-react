import { MapPin, Calendar, Shield, Globe, ArrowRight, ArrowDown } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ApplyButton } from "@/components/ApplyButton";
import { YouTubeVideoButton } from "@/components/YouTubeVideoButton";
import { CompareToggleButton } from "@/components/CompareToggleButton";
import { FavoriteButton } from "@/components/FavoriteButton";
import { trackEvent } from "@/lib/analytics";
import { isAmityNoidaCollege } from "@/lib/amityNoida";

interface Props {
  college: any;
  onCounselling?: () => void;
  onCompare?: () => void;
}

export function CollegeHeroCard({ college }: Props) {
  const hasImage = !!college.image;
  const name = college.short_name || college.name;
  const directApply = isAmityNoidaCollege(college.slug);
  const website = typeof college.website === "string" && /^https?:\/\//i.test(college.website) ? college.website : undefined;
  const tags: string[] = (college.tags || [])
    .filter((tag: string) => {
      const normalized = String(tag || "").toLowerCase();
      return normalized && !normalized.includes("legacy") && !normalized.includes("csv") && !normalized.includes("import") && !normalized.startsWith("naac");
    })
    .slice(0, 3);
  const heroBadgeClass = "border border-primary/20 bg-primary/10 text-primary hover:bg-primary/10 text-xs";
  const secondaryActionClass = "h-10 rounded-xl border-border bg-background text-xs font-semibold text-foreground hover:border-primary/40 hover:bg-primary/5";

  return (
    <section aria-labelledby="college-page-title" className="overflow-hidden rounded-3xl border border-primary/15 bg-card shadow-sm">
      <div className={`grid ${hasImage ? "xl:grid-cols-[minmax(0,1fr)_minmax(190px,0.55fr)]" : ""}`}>
      <div className="min-w-0 bg-gradient-to-br from-primary/[0.06] via-card to-card p-5 md:p-7">
        <div className="mb-4 flex items-center gap-3">
          {college.logo && <div className="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-border bg-card p-1.5 md:h-16 md:w-16">
            <img src={college.logo} alt={`${college.name} logo`} className="entity-logo-safe h-full w-full" />
          </div>}
          <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-primary">Your college. Your next step.</p>
        </div>
        <div className="flex items-center gap-2 mb-2 flex-wrap">
          {tags.length > 0
            ? tags.map((t) => (
                <Badge key={t} variant="outline" className={heroBadgeClass}>{t}</Badge>
              ))
            : college.category && (
                <Badge variant="outline" className={heroBadgeClass}>{college.category}</Badge>
              )}
          {college.type && <Badge variant="outline" className={heroBadgeClass}>{college.type}</Badge>}
          {college.naac_grade && (
            <Badge variant="outline" className={heroBadgeClass}>NAAC {college.naac_grade}</Badge>
          )}
        </div>

        <h1 id="college-page-title" data-h className="mb-3 break-words text-xl font-extrabold leading-tight tracking-tight text-foreground sm:text-2xl md:text-3xl">{college.name}</h1>

        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs md:text-sm text-muted-foreground mb-3">
          {college.location && (
            <span className="inline-flex items-center gap-1.5"><MapPin className="w-3.5 h-3.5" />{college.location}</span>
          )}
          {college.established && (
            <span className="inline-flex items-center gap-1.5"><Calendar className="w-3.5 h-3.5" />Estd. {college.established}</span>
          )}
          {Number(college.courses_count) > 0 && <span>{college.courses_count} courses</span>}
          {college.naac_grade && (
            <span className="inline-flex items-center gap-1.5"><Shield className="w-3.5 h-3.5" />NAAC {college.naac_grade}</span>
          )}
        </div>

        <p className="mb-5 max-w-2xl text-sm leading-relaxed text-muted-foreground md:text-base">
          Explore courses, understand the fees and plan your admission to {name}. Start with the details that matter to your next decision.
        </p>

        <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap" aria-label="Admission and course actions">
          <ApplyButton
            collegeSlug={college.slug}
            collegeName={college.name}
            applyMode={(college as any).apply_cta_mode}
            applyUrl={(college as any).apply_url}
            className="h-auto min-h-12 whitespace-normal rounded-xl bg-primary px-5 py-3 text-sm font-bold text-primary-foreground hover:bg-primary/90"
            label={directApply ? "Apply on the official website" : "Get admission guidance"}
            icon={<ArrowRight className="mr-2 h-4 w-4 shrink-0" />}
            formTitle={`Plan your admission to ${name}`}
            formSubtitle="Share your contact details, then tell us the course you are considering."
          />
          <Button asChild variant="outline" className={`${secondaryActionClass} min-h-12 px-4 text-sm`}>
            <a href="#courses" onClick={() => trackEvent("cta_click", { page: "college", cta: "Explore courses and fees", college_slug: college.slug })}>
              Explore courses &amp; fees <ArrowDown className="ml-2 h-4 w-4 shrink-0" />
            </a>
          </Button>
        </div>
        <p className="mt-3 text-xs leading-relaxed text-muted-foreground">
          {directApply ? "Continue to Amity Noida’s official admissions portal." : "Get help with course choices, eligibility and application steps."}
        </p>
      </div>
      {hasImage && <div className="relative min-w-0 overflow-hidden border-t border-border xl:border-l xl:border-t-0">
        <img src={college.image} alt={`${college.name} campus`} width="1600" height="900" className="h-36 w-full object-cover sm:h-44 xl:h-full xl:min-h-80" loading="eager" decoding="async" {...{ fetchpriority: "high" }} />
        <span className="absolute bottom-3 left-3 rounded-lg bg-black/65 px-3 py-1 text-[11px] font-medium text-white">Explore the campus</span>
      </div>}
      </div>

      <div className="flex flex-wrap items-center gap-2 border-t border-border bg-muted/20 px-5 py-3 md:px-7" aria-label="College resources">
          {college.brochure_url && college.brochure_url !== "#" ? (
            <ApplyButton
              collegeSlug={college.slug}
              collegeName={college.name}
              variant="outline"
              className={`${secondaryActionClass} px-4`}
              label="Brochure"
              applyMode="lead_then_link"
              applyUrl={college.brochure_url}
            />
          ) : (
            <ApplyButton
              collegeSlug={college.slug}
              collegeName={college.name}
              variant="outline"
              className={`${secondaryActionClass} px-4`}
              label="Brochure"
            />
          )}
          {website && (
            <a
              href={website}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => { try { trackEvent("cta_click", { page: "college", cta: "Official Website", college_slug: college.slug }); } catch {} }}
            >
              <Button size="sm" variant="outline" className={secondaryActionClass}>
                <Globe className="w-3.5 h-3.5" />Official Website
              </Button>
            </a>
          )}
          <YouTubeVideoButton
            url={college.youtube_video_url}
            category="college"
            title={`${college.name} - Campus Tour`}
            label="Campus Tour"
            className="h-10 rounded-xl px-4 text-xs font-semibold"
          />
          <CompareToggleButton
            college={{
              slug: college.slug,
              name: college.name,
              short_name: college.short_name,
              image: college.image,
              city: college.city,
              state: college.state,
            }}
            className="h-10 rounded-xl text-xs"
          />
          <FavoriteButton collegeSlug={college.slug} variant="button" />
      </div>
    </section>
  );
}
