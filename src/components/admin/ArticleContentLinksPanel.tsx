import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { toast } from "sonner";
import { applyArticleContentLinks, defaultArticleLinkLeadForm, listArticleContentLinks, type ArticleContentLink, type ArticleLinkMode } from "@/lib/articleContentLinks";
import { isAmityNoidaPage } from "@/lib/amityNoida";

export function ArticleContentLinksPanel({ value, onChange, articlePath = "", directPage = false }: {
  value: string;
  onChange: (html: string) => void;
  articlePath?: string;
  directPage?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [source, setSource] = useState("");
  const [links, setLinks] = useState<ArticleContentLink[]>([]);
  const count = listArticleContentLinks(value).length;
  const stale = open && source !== value;

  const refresh = () => {
    setSource(value);
    setLinks(listArticleContentLinks(value));
    setOpen(true);
  };
  const update = (index: number, change: Partial<ArticleContentLink>) =>
    setLinks((current) => current.map((link, position) => position === index ? { ...link, ...change } : link));

  return <div className="rounded-xl border bg-muted/20 p-4 space-y-4">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <div>
        <p className="font-medium text-sm">Links in article content <span className="text-muted-foreground">({count})</span></p>
        <p className="text-xs text-muted-foreground">Review the linked text, destination and lead form for every link.</p>
      </div>
      <Button type="button" variant="outline" size="sm" onClick={() => open ? setOpen(false) : refresh()}>{open ? "Hide links" : "Manage links"}</Button>
    </div>
    {open && <>
      {stale && <div role="alert" className="flex flex-wrap items-center gap-2 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950">
        Article content changed after this list opened. Refresh it before applying changes.
        <Button type="button" size="sm" variant="outline" onClick={refresh}>Refresh link list</Button>
      </div>}
      {!links.length ? <p className="text-sm text-muted-foreground">No links in this article yet.</p> : <div className="space-y-3">
        {links.map((link, index) => {
          const asksForLead = !directPage && !isAmityNoidaPage(articlePath) && articlePath !== "/news/icse-isc-2027-specimen-papers-revision-check" && link.mode !== "direct" && (link.mode === "require" || defaultArticleLinkLeadForm(link.href, articlePath));
          return <div key={link.index} className="grid gap-3 rounded-lg border bg-background p-3 md:grid-cols-[minmax(130px,1fr)_minmax(220px,2fr)_minmax(160px,1fr)] md:items-start">
            <div className="min-w-0">
              <span className="block text-xs font-medium text-muted-foreground">Linked text</span>
              <span className="block break-words text-sm font-medium">{link.text}</span>
            </div>
            <label className="min-w-0 text-xs font-medium text-muted-foreground">Destination URL
              <Input className="mt-1 text-sm" value={link.href} onChange={(event) => update(index, { href: event.target.value })} aria-label={`Destination URL for ${link.text}`} />
            </label>
            <label className="text-xs font-medium text-muted-foreground">Lead form
              <select className="mt-1 flex h-10 w-full rounded-md border border-input bg-background px-3 text-sm text-foreground" value={link.mode} onChange={(event) => update(index, { mode: event.target.value as ArticleLinkMode })} aria-label={`Lead form for ${link.text}`}>
                <option value="default">Site default</option>
                <option value="require">Require lead form</option>
                <option value="direct">Open directly</option>
              </select>
              <span className="mt-1 block font-normal">Visitor sees: {asksForLead ? "lead form" : "direct link"}</span>
            </label>
          </div>;
        })}
      </div>}
      {links.length > 0 && <div className="flex flex-wrap items-center gap-3">
        <Button type="button" size="sm" disabled={stale} onClick={() => {
          try {
            const next = applyArticleContentLinks(source, links);
            onChange(next);
            setSource(next);
            toast.success("Link changes applied to the article draft. Save the article to publish them.");
          } catch (error) { toast.error(error instanceof Error ? error.message : "Could not update the links."); }
        }}>Apply all link changes</Button>
        <span className="text-xs text-muted-foreground">Save the article to publish these changes.</span>
      </div>}
    </>}
  </div>;
}
