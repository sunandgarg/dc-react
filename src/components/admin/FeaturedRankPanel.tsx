import { useQuery, useQueryClient } from "@tanstack/react-query";
import { backendClient } from "@/integrations/backend/client";
import { X, Star } from "lucide-react";
import { toast } from "sonner";
import { Link } from "react-router-dom";
import { DEFAULT_SITE_SCOPE, type SiteScope } from "@/lib/siteScope";

interface Props {
  table: "articles" | "colleges";
  detailPath: (slug: string) => string;
  siteScope?: SiteScope;
}

/** Top-of-admin panel showing the current pinned items with one-click remove.
 *  Articles use 4 slots (1 big hero + 3 small) on /news.
 *  Colleges use 5 slots on listing pages.
 */
export function FeaturedRankPanel({ table, detailPath, siteScope = DEFAULT_SITE_SCOPE }: Props) {
  const qc = useQueryClient();
  const maxSlots = table === "articles" ? 4 : 5;
  const slots = Array.from({ length: maxSlots }, (_, i) => i + 1);

  const { data = [], isLoading } = useQuery({
    queryKey: ["featured-rank", table, siteScope],
    queryFn: async () => {
      const cols =
        table === "articles"
          ? "id,slug,title,featured_image,featured_rank"
          : "id,slug,name,image,featured_rank";
      let query = (backendClient as any)
        .from(table)
        .select(cols)
        .not("featured_rank", "is", null);
      if (table === "articles") query = query.eq("site_scope", siteScope);
      const { data } = await query.order("featured_rank", { ascending: true });
      return data || [];
    },
  });

  const remove = async (id: string) => {
    const response = table === "articles"
      ? await (backendClient as any).from(table).update({ featured_rank: null }).eq("id", id).eq("site_scope", siteScope)
      : await (backendClient as any).rpc("clear_featured_rank", { _table: table, _id: id });
    const { error } = response;
    if (error) { toast.error(error.message); return; }
    toast.success("Removed from featured");
    qc.invalidateQueries({ queryKey: ["featured-rank", table, siteScope] });
    qc.invalidateQueries({ queryKey: ["news-articles", siteScope] });
    qc.invalidateQueries({ queryKey: ["all-colleges"] });
  };

  if (isLoading) return null;

  const heading =
    table === "articles"
      ? siteScope === "sarkari"
        ? `Pinned on Sarkari homepage (Top ${maxSlots})`
        : `Pinned on News page (Top ${maxSlots})`
      : `Featured (Top ${maxSlots} pinned)`;
  const sub =
    table === "articles"
      ? siteScope === "sarkari"
        ? "#1 is the big hero, #2-4 are the three supporting updates. Click x to unpin."
        : "#1 is the big hero, #2-4 are the three small cards on /news. Click x to unpin."
      : "#1 is the big hero, #2-5 are the four small cards. Click x to unpin.";

  return (
    <div className="bg-amber-50 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-800 rounded-xl p-3 mb-4">
      <div className="flex items-center gap-2 mb-2 flex-wrap">
        <Star className="w-4 h-4 text-amber-500" />
        <p className="text-sm font-bold text-foreground">{heading}</p>
        <span className="text-[11px] text-muted-foreground">- {sub}</span>
      </div>
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 lg:grid-cols-5">
        {slots.map((slot) => {
          const item = data.find((d: any) => d.featured_rank === slot);
          return (
            <div key={slot} className="bg-card rounded-lg border border-border p-2 min-h-[68px] flex items-center gap-2 relative">
              <span className={`absolute top-1 left-1 w-5 h-5 rounded-full text-white text-[10px] font-bold flex items-center justify-center ${slot === 1 ? "bg-primary" : "bg-amber-500"}`}>{slot}</span>
              {item ? (
                <>
                  <img src={item.featured_image || item.image || "/placeholder.svg"} alt={table === "articles" ? item.title || "" : ""} className="w-12 h-12 rounded object-cover ml-5" />
                  <Link to={detailPath(item.slug)} target="_blank" className="flex-1 min-w-0 text-xs font-semibold text-foreground line-clamp-2 hover:text-primary">
                    {item.title || item.name}
                  </Link>
                  <button onClick={() => remove(item.id)} className="text-muted-foreground hover:text-destructive p-1" title="Unpin">
                    <X className="w-3.5 h-3.5" />
                  </button>
                </>
              ) : (
                <span className="text-[11px] text-muted-foreground ml-7">
                  {slot === 1 ? "Hero slot empty" : "Empty slot"}
                </span>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
