import type { ReactNode } from "react";

interface EntityConversionHeroProps {
  id: string;
  title: string;
  fullName?: string;
  eyebrow: string;
  description: ReactNode;
  badges: ReactNode;
  actions: ReactNode;
  help: string;
  logo?: ReactNode;
  imageUrl?: string;
  imageAlt?: string;
  resources?: ReactNode;
  byline?: ReactNode;
  headingLevel?: 1 | 2;
}

/** Keeps the decision and enquiry visible before optional imagery on small screens. */
export function EntityConversionHero({ id, title, fullName, eyebrow, description, badges, actions, help, logo, imageUrl, imageAlt, resources, byline, headingLevel = 1 }: EntityConversionHeroProps) {
  const Heading = headingLevel === 1 ? "h1" : "h2";
  return (
    <section aria-labelledby={id} className="overflow-hidden rounded-3xl border border-primary/15 bg-card shadow-sm">
      <div className={`grid ${imageUrl ? "xl:grid-cols-[minmax(0,1fr)_minmax(180px,0.5fr)]" : ""}`}>
        <div className="min-w-0 bg-gradient-to-br from-primary/[0.06] via-card to-card p-5 md:p-7">
          <div className="mb-4 flex items-center gap-3">
            {logo}
            <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-primary">{eyebrow}</p>
          </div>
          {badges && <div className="mb-3 flex flex-wrap items-center gap-2">{badges}</div>}
          <Heading id={id} data-h className="mb-2 break-words text-xl font-extrabold leading-tight tracking-tight text-foreground sm:text-2xl md:text-3xl">{title}</Heading>
          {fullName && fullName !== title && <p className="mb-3 text-sm leading-relaxed text-muted-foreground">{fullName}</p>}
          <p className="mb-5 max-w-2xl text-sm leading-relaxed text-muted-foreground md:text-base">{description}</p>
          <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap" aria-label={`${title} next steps`}>{actions}</div>
          <p className="mt-3 text-xs leading-relaxed text-muted-foreground">{help}</p>
          {byline && <div className="mt-4">{byline}</div>}
        </div>
        {imageUrl && <div className="min-w-0 overflow-hidden border-t border-border xl:border-l xl:border-t-0">
          <img src={imageUrl} alt={imageAlt || title} width="1200" height="800" loading="eager" decoding="async" {...{ fetchpriority: "high" }} className="h-36 w-full object-cover sm:h-44 xl:h-full xl:min-h-80" />
        </div>}
      </div>
      {resources && <div className="flex flex-wrap items-center gap-2 border-t border-border bg-muted/20 px-5 py-3 md:px-7" aria-label={`${title} resources`}>{resources}</div>}
    </section>
  );
}
