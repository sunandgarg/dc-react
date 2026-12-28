import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { backendClient } from "@/integrations/backend/client";
import { toast } from "sonner";
import { DEFAULT_SITE_SCOPE, type SiteScope } from "@/lib/siteScope";
import { normalizeArticleSlug } from "@/lib/articleEditor";
import type { ArticleFaqDraft } from "@/lib/articleFaqs";
import { articleAuthorFilter, excludedArticleAuthorsFilter, type AdminArticleFilters } from "@/lib/adminArticleFilters";
import { initialPageData } from "@/lib/initialPageData";

function isPendingReview(response: { status?: number | null }) {
  return response.status === 202;
}

export type ArticleLanguageVersion = { id: string; title: string; slug: string; language_code: string; status?: string };

export type DbArticle = {
  id: string;
  language_code?: string;
  english_article_id?: string | null;
  language_versions?: ArticleLanguageVersion[];
  status: string;
  title: string;
  slug: string;
  description: string;
  content: string;
  vertical: string;
  category: string;
  author: string;
  author_id?: string | null;
  created_by?: string | null;
  featured_image: string;
  source_logo?: string | null;
  views: number;
  tags: string[];
  meta_title: string;
  meta_description: string;
  meta_keywords: string;
  is_active: boolean;
  featured_rank?: number | null;
  created_at: string;
  published_at?: string | null;
  updated_at: string;
  site_scope: SiteScope;
};

export function useDbArticles(siteScope: SiteScope = DEFAULT_SITE_SCOPE) {
  return useQuery({
    queryKey: ["db-articles", siteScope, "en"],
    queryFn: async () => {
      const { data, error } = await backendClient
        .from("articles")
        .select("id,status,title,slug,description,vertical,category,author,featured_image,source_logo,views,tags,is_active,featured_rank,created_at,updated_at,site_scope")
        .eq("site_scope", siteScope)
        .eq("is_active", true)
        .eq("status", "Published")
        .eq("language_code", "en")
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data as DbArticle[];
    },
    staleTime: 5 * 60 * 1000,
  });
}

export type ArticleSidebarSummary = Pick<
  DbArticle,
  "id" | "title" | "slug" | "description" | "category" | "tags" | "created_at"
>;

/** Compact recent feed for article-side navigation without loading article bodies. */
export function useArticleSidebarArticles(limit = 36, siteScope: SiteScope = DEFAULT_SITE_SCOPE) {
  const safeLimit = Math.min(60, Math.max(1, Math.floor(limit)));
  return useQuery({
    queryKey: ["article-sidebar-feed", siteScope, safeLimit, "en"],
    queryFn: async () => {
      const { data, error } = await backendClient
        .from("articles")
        .select("id,title,slug,description,category,tags,created_at")
        .eq("site_scope", siteScope)
        .eq("is_active", true)
        .eq("status", "Published")
        .eq("language_code", "en")
        .order("created_at", { ascending: false })
        .limit(safeLimit);
      if (error) throw error;
      return (data ?? []) as ArticleSidebarSummary[];
    },
    staleTime: 5 * 60_000,
  });
}

const normalizeArticleSearch = (value: string | undefined) =>
  (value || "")
    .toString()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^\p{L}\p{M}\p{N}\s-]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();

type EntityNewsOptions = { entityName: string; entityType: "college" | "course" | "exam" | "career"; entitySlug?: string; category?: string };
type EntityNewsArticle = Pick<DbArticle, "id" | "title" | "slug" | "description" | "vertical" | "category" | "author" | "featured_image" | "created_at">;

export async function fetchEntityNewsArticles({ entityName, entityType, entitySlug, category }: EntityNewsOptions): Promise<EntityNewsArticle[]> {
  const feed = () => backendClient.from("articles")
    .select("id,title,slug,description,vertical,category,author,featured_image,created_at")
    .eq("site_scope", DEFAULT_SITE_SCOPE).eq("is_active", true).eq("status", "Published").eq("language_code", "en")
    .order("created_at", { ascending: false }).limit(3);

  if (entitySlug) {
    const { data: links, error } = await backendClient.from("article_links").select("article_id")
      .eq("entity_type", entityType).eq("entity_slug", entitySlug).limit(100);
    if (error) throw error;
    const ids = (links || []).map((link: { article_id: string }) => link.article_id);
    if (ids.length) {
      const { data, error: articleError } = await feed().in("id", ids);
      if (articleError) throw articleError;
      if (data?.length && entityType !== "course") return data;
      if (data?.length && entityType === "course") {
        const recent = await feed();
        if (recent.error) throw recent.error;
        return [...data, ...(recent.data || []).filter((article) => !data.some((linked) => linked.id === article.id))].slice(0, 3);
      }
    }
  }
  const words = normalizeArticleSearch(entityName).split(/\s+/).filter((word) => word.length > 3).slice(0, 8);
  const filters = words.flatMap((word) => [`title.ilike.%${word}%`, `description.ilike.%${word}%`]);
  filters.push(`vertical.eq.${entityType}`);
  const cleanCategory = normalizeArticleSearch(category);
  if (cleanCategory) filters.push(`category.ilike.${cleanCategory}`);
  const { data, error } = await feed().or(filters.join(","));
  if (error) throw error;
  if (data?.length) return data;
  const recent = await feed();
  if (recent.error) throw recent.error;
  return recent.data || [];
}

export function useEntityNewsArticles(options: EntityNewsOptions) {
  return useQuery({
    queryKey: ["db-articles", DEFAULT_SITE_SCOPE, "entity-news", options.entityType, options.entitySlug, options.entityName, options.category],
    queryFn: () => fetchEntityNewsArticles(options),
    staleTime: 5 * 60_000,
  });
}

export const legacyArticleSlugCandidates = (slug: string) => [`${slug}-`, `${slug},`];

export function useAdminArticles(search: string | undefined, page: number, pageSize: number, siteScope: SiteScope = DEFAULT_SITE_SCOPE, filters: AdminArticleFilters = {}) {
  const normalizedSearch = normalizeArticleSearch(search);
  const safePage = Math.max(1, Math.floor(page || 1));
  const safePageSize = Math.min(500, Math.max(1, Math.floor(pageSize || 20)));

  return useQuery({
    queryKey: ["db-articles-admin", siteScope, normalizedSearch, safePage, safePageSize, filters],
    queryFn: async ({ signal }) => {
      let query = backendClient
        .from("articles")
        .select("id,title,slug,featured_image,category,status,author,created_by,views,created_at,published_at,updated_at", { count: "exact" })
        .eq("site_scope", siteScope)
        .order("created_at", { ascending: false });

      if (normalizedSearch) {
        const ilikeTerm = `%${normalizedSearch.replace(/\s+/g, "%")}%`;
        query = query.or(`title.ilike.${ilikeTerm},slug.ilike.${ilikeTerm}`);
      }

      if (filters.createdSince) query = query.gte("created_at", filters.createdSince);
      if (filters.createdUntil) query = query.lt("created_at", filters.createdUntil);
      if (filters.author) query = query.or(articleAuthorFilter(filters.author));
      if (filters.excludedAuthors?.length) {
        for (const expression of excludedArticleAuthorsFilter(filters.excludedAuthors)) query = query.or(expression);
      }
      if (filters.status) query = query.eq("status", filters.status);
      if (filters.category) query = query.eq("category", filters.category);

      const from = (safePage - 1) * safePageSize;
      const { data, error, count } = await query.range(from, from + safePageSize - 1).abortSignal(signal);
      if (error) throw error;
      return { rows: (data || []) as DbArticle[], total: count ?? 0 };
    },
    staleTime: 2 * 60 * 1000,
    refetchInterval: 60_000,
  });
}

export function useDbArticle(slug: string | undefined, siteScope: SiteScope = DEFAULT_SITE_SCOPE) {
  return useQuery({
    queryKey: ["db-article", siteScope, slug],
    initialData: () => siteScope === DEFAULT_SITE_SCOPE ? initialPageData<DbArticle>("articles", slug) : undefined,
    initialDataUpdatedAt: 0,
    queryFn: async () => {
      const { data, error } = await backendClient
        .from("articles")
        .select("*")
        .eq("slug", slug!)
        .eq("site_scope", siteScope)
        .eq("is_active", true)
        .eq("status", "Published")
        .maybeSingle();
      if (error) throw error;
      if (data) return data as DbArticle;

      // A small set of imported/AI-created rows were saved before slug
      // normalization removed terminal punctuation. Keep their public URL
      // canonical while still resolving the legacy database value.
      const legacyCandidates = legacyArticleSlugCandidates(slug!);
      const { data: legacyRows, error: legacyError } = await backendClient
        .from("articles")
        .select("*")
        .in("slug", legacyCandidates)
        .eq("site_scope", siteScope)
        .eq("is_active", true)
        .eq("status", "Published")
        .limit(1);
      if (legacyError) throw legacyError;
      return (legacyRows?.[0] || null) as DbArticle | null;
    },
    enabled: !!slug,
    staleTime: 5 * 60 * 1000,
  });
}

export function useSaveArticle(siteScope: SiteScope = DEFAULT_SITE_SCOPE) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (article: Partial<DbArticle> & { slug: string; title: string; faqs?: ArticleFaqDraft[]; entity_links?: { entity_type: string; entity_slug: string }[] }) => {
      let pendingReview = false;
      const cleanSlug = normalizeArticleSlug(article.slug);
      const normalized = { ...article, slug: cleanSlug || article.slug, site_scope: siteScope };
      let savedArticle: Pick<DbArticle, "id" | "slug"> | null = null;
      if (normalized.id) {
        const { id, created_at, published_at, updated_at, ...rest } = normalized;
        const response = await backendClient
          .from("articles")
          .update(rest)
          .eq("id", id)
          .eq("site_scope", siteScope)
          .select("id,slug")
          .maybeSingle();
        const { data, error } = response;
        if (error) throw error;
        pendingReview = isPendingReview(response);
        savedArticle = data as Pick<DbArticle, "id" | "slug"> | null;
        if (!pendingReview && !savedArticle) throw new Error("Article was not updated. Reload it before saving again.");
      } else {
        const { id, created_at, published_at, updated_at, ...rest } = normalized;
        const response = await backendClient.from("articles").insert(rest).select("id,slug").maybeSingle();
        const { data, error } = response;
        if (error) throw error;
        pendingReview = isPendingReview(response);
        savedArticle = data as Pick<DbArticle, "id" | "slug"> | null;
      }
      return { pendingReview, article: savedArticle };
    },
    onSuccess: (result) => {
      qc.invalidateQueries({ queryKey: ["article-languages"] });
      qc.invalidateQueries({ queryKey: ["admin-article-languages"] });
      qc.invalidateQueries({ queryKey: ["db-articles", siteScope] });
      qc.invalidateQueries({ queryKey: ["admin-catalog-names"] });
      qc.invalidateQueries({ queryKey: ["db-articles-admin", siteScope] });
      toast.success(result.pendingReview ? "Article submitted for admin review." : "Article saved!");
      if (!result.pendingReview) {
        qc.invalidateQueries({ queryKey: ["faqs"] });
        qc.invalidateQueries({ queryKey: ["admin-faqs"] });
        qc.invalidateQueries({ queryKey: ["admin-article-faqs", siteScope] });
      }
    },
    onError: (e) => toast.error(`Failed: ${e.message}`),
  });
}

export function useDeleteArticle(siteScope: SiteScope = DEFAULT_SITE_SCOPE) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await backendClient.from("articles").delete().eq("id", id).eq("site_scope", siteScope);
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["db-articles", siteScope] });
      qc.invalidateQueries({ queryKey: ["admin-catalog-names"] });
      qc.invalidateQueries({ queryKey: ["db-articles-admin", siteScope] });
      toast.success("Article deleted!");
    },
    onError: (e) => toast.error(`Failed: ${e.message}`),
  });
}
