import { ArrowUpRight, BookOpen, GraduationCap, BriefcaseBusiness } from "lucide-react";

const steps = [
  { href: "#courses", title: "Find your course", description: "Explore programmes and compare the listed fees.", icon: BookOpen },
  { href: "#admissions", title: "Understand admission", description: "Read the eligibility and selection details.", icon: GraduationCap },
  { href: "#placements", title: "Look at career outcomes", description: "Review placement information before deciding.", icon: BriefcaseBusiness },
];

export function CollegeAdmissionPath() {
  return <section className="my-4" aria-label="Plan your college admission">
    <p className="mb-2 text-xs font-semibold text-muted-foreground">Start with what matters to you</p>
    <div className="grid gap-2 sm:grid-cols-3">
      {steps.map(({ href, title, description, icon: Icon }) => <a key={href} href={href}
        className="group flex items-start gap-3 rounded-xl border border-border bg-card p-3 transition-colors hover:border-primary/40 hover:bg-primary/[0.03] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">
        <Icon className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
        <span className="min-w-0 flex-1"><span className="block text-sm font-bold text-foreground">{title}</span><span className="mt-1 block text-xs leading-relaxed text-muted-foreground">{description}</span></span>
        <ArrowUpRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground group-hover:text-primary" aria-hidden="true" />
      </a>)}
    </div>
  </section>;
}
