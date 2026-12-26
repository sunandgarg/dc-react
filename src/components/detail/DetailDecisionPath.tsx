import { ArrowDown } from "lucide-react";

interface DetailDecisionPathProps {
  label: string;
  items: { id: string; title: string; description: string }[];
}

export function DetailDecisionPath({ label, items }: DetailDecisionPathProps) {
  return <nav aria-label={label} className="mt-4 grid gap-2 sm:grid-cols-3">
    {items.map((item) => <a key={item.id} href={`#${item.id}`} className="group flex min-w-0 items-start justify-between gap-2 rounded-xl border border-border bg-card p-3 transition-colors hover:border-primary/40 hover:bg-primary/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">
      <span className="min-w-0"><span className="block text-sm font-bold text-foreground group-hover:text-primary">{item.title}</span><span className="mt-1 block text-xs leading-relaxed text-muted-foreground">{item.description}</span></span>
      <ArrowDown className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
    </a>)}
  </nav>;
}
