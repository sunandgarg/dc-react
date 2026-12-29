import { fetchCatalogRecord, useCatalogEditor } from "@/hooks/useAdminCatalog";
import { PermGate } from "@/components/PermGate";
import { BlogStudioDialog } from "@/components/admin/BlogStudioDialog";
import { BlogAutoAgentPanel } from "@/components/admin/BlogAutoAgentPanel";
import { EntityResearchBlogPanel } from "@/components/admin/EntityResearchBlogPanel";
import { useEffect, useMemo, useState } from "react";
import { format, parseISO } from "date-fns";
import { AdminLayout } from "@/components/AdminLayout";
import { useAdminArticles, useSaveArticle, useDeleteArticle, type DbArticle } from "@/hooks/useArticlesData";
import { AdminFormSection } from "@/components/AdminFormSection";
import { RichTextEditor } from "@/components/RichTextEditor";
import { RichText } from "@/components/detail/RichText";
import { ArrayFieldEditor } from "@/components/ArrayFieldEditor";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { CalendarDays, Plus, Pencil, Trash2, Search, Newspaper, Info, FileText, Settings, ExternalLink, HelpCircle, CheckSquare2, Square, Loader2, Eye, EyeOff, RotateCcw, Download, Copy } from "lucide-react";
import { toast } from "sonner";
import { CSVTools } from "@/components/CSVTools";
import { useAuth } from "@/hooks/useAuth";
import { EntityMultiPicker, type EntityLinkDraft } from "@/components/admin/EntityMultiPicker";
import { StudyMaterialQuickTagger } from "@/components/admin/StudyMaterialQuickTagger";
import { ArticleLinksEditor } from "@/components/admin/ArticleLinksEditor";
import { ArticleContentLinksPanel } from "@/components/admin/ArticleContentLinksPanel";
import { isAmityNoidaArticle } from "@/lib/amityNoida";
import { LinksSummary } from "@/components/admin/LinksSummary";
import { CollegeStudyTagger } from "@/components/admin/CollegeStudyTagger";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Link2 } from "lucide-react";
import { ImageUploadField } from "@/components/admin/ImageUploadField";
import { ArticleCoverGenerator } from "@/components/admin/ArticleCoverGenerator";
import { AuthorPicker } from "@/components/admin/AuthorPicker";
import { BulkEditToggle } from "@/components/admin/BulkEditToggle";
import { FeaturedRankPicker } from "@/components/admin/FeaturedRankPicker";
import { FeaturedRankPanel } from "@/components/admin/FeaturedRankPanel";
import { ArticleLanguageEditor } from "@/components/admin/ArticleLanguageEditor";
import { hasBodyFaqs } from "../../public/article-languages.js";
import { ArticleFaqEditor } from "@/components/admin/ArticleFaqEditor";
import { extractBodyFaqs, normalizeArticleFaqDrafts, validateArticleFaqs, type ArticleFaqDraft } from "@/lib/articleFaqs";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { backendClient } from "@/integrations/backend/client";
import { Link } from "react-router-dom";
import { useDraftState } from "@/hooks/useDraftState";
import { syncArticleAutoSlug } from "@/lib/slugify";
import { DEFAULT_SITE_SCOPE, type SiteScope } from "@/lib/siteScope";
import { normalizeArticleSlug, validateArticleSave } from "@/lib/articleEditor";
import { indiaDate, publicationBounds, publicationDates } from "@/lib/articlePublicationDashboard";
import { NumberedPagination } from "@/components/NumberedPagination";
import { ArticleScorePanel } from "@/components/admin/ArticleScorePanel";
import { articleCreatedSince, sortArticleAuthors, type ArticleAuthorOption } from "@/lib/adminArticleFilters";
import { useArticleCategories } from "@/hooks/useArticleCategories";
import { ArticlePublicationDashboard } from "@/components/admin/ArticlePublicationDashboard";
import { ArticleLifecycleTimes } from "@/components/admin/ArticleLifecycleTimes";

const STATUSES = ["Draft", "Published"];
const VERTICALS = ["Engineering", "Medical", "Management", "Law", "Design", "Science", "General"];
const SARKARI_VERTICALS = ["Government Jobs", "Central Government", "State Government", "Railways", "Banking", "Defence", "Teaching", "Police", "PSU"];
const SARKARI_CATEGORIES = ["Latest Jobs", "Results", "Admit Card", "Answer Key", "Admissions", "Syllabus", "Scholarships"]
  .map((name) => ({ slug: name.toLowerCase().replace(/\s+/g, "-"), name }));

type ArticleDraft = Partial<DbArticle> & { faqs?: ArticleFaqDraft[]; entity_links?: EntityLinkDraft[]; slugManuallyEdited?: boolean };
const emptyArticle: ArticleDraft = {
  slug: "", title: "", description: "", content: "", vertical: "", category: "", author: "",
  featured_image: "", source_logo: "", views: 0, tags: [], meta_title: "", meta_description: "", meta_keywords: "",
  is_active: false, status: "Draft", language_code: "en", english_article_id: null, faqs: [], entity_links: [],
};

const normalizeAdminArticleSearch = (value: unknown) =>
  String(value ?? "")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/<[^>]*>/g, " ")
    .replace(/[^\p{L}\p{M}\p{N}\s-]/gu, " ")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();

const clampArticlePageSize = (value: unknown) => Math.min(500, Math.max(1, Math.floor(Number(value) || 20)));
const ARTICLE_PAGE_SIZE_PRESETS = [10, 20, 50, 100, 200];

const storedArticlePageSize = (siteScope: SiteScope) => {
  return 10;
};

interface AdminArticlesProps {
  siteScope?: SiteScope;
  studioMode?: boolean;
}

export default function AdminArticles({ siteScope = DEFAULT_SITE_SCOPE, studioMode = false }: AdminArticlesProps) {
  const isSarkari = siteScope === "sarkari";
  const queryClient = useQueryClient();
  const [search, setSearch] = useState("");
  const [deferredSearch, setDeferredSearch] = useState("");
  const [now, setNow] = useState(Date.now);
  const today = indiaDate(now);
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 60_000);
    return () => window.clearInterval(timer);
  }, []);
  const todayCount = useQuery({
    queryKey: ["db-articles-admin", siteScope, "created-today", today],
    enabled: !studioMode,
    queryFn: async ({ signal }) => {
      const { from, until } = publicationBounds(today, today)!;
      const { count, error } = await backendClient.from("articles")
        .select("id", { head: true, count: "exact" })
        .eq("site_scope", siteScope)
        .gte("created_at", from).lt("created_at", until).abortSignal(signal);
      if (error) throw error;
      if (count == null) throw new Error("Today's article count is unavailable");
      return count;
    },
    staleTime: 60_000,
    refetchInterval: 60_000,
  });
  const [dateFilter, setDateFilter] = useState("");
  const [pickedDate, setPickedDate] = useState("");
  const [calendarOpen, setCalendarOpen] = useState(false);
  const [customFrom, setCustomFrom] = useState("");
  const [customTo, setCustomTo] = useState("");
  const [authorFilter, setAuthorFilter] = useState("");
  const [excludedAuthorIds, setExcludedAuthorIds] = useState<string[]>([]);
  const [statusFilter, setStatusFilter] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("");
  const { data: filterAuthors = [], isError: authorsError } = useQuery({
    queryKey: ["admin-article-filter-authors"],
    queryFn: async () => {
      const { data, error } = await backendClient.from("authors").select("id,name").order("name").limit(1000);
      if (error) throw error;
      return sortArticleAuthors((data || []) as ArticleAuthorOption[]);
    },
    staleTime: 60_000,
  });
  const calendarDay = dateFilter === "today" || dateFilter === "yesterday"
    ? publicationDates(dateFilter, now).start
    : dateFilter === "date" ? pickedDate : "";
  const pickedDateLabel = pickedDate ? format(parseISO(pickedDate), "d MMM yyyy") : "";
  const calendarBounds = calendarDay ? publicationBounds(calendarDay, calendarDay) : null;
  const createdSince = calendarBounds?.from ?? (dateFilter === "custom" ? (customFrom ? publicationBounds(customFrom, customFrom)?.from : undefined) : articleCreatedSince(dateFilter, now));
  const createdUntil = calendarBounds?.until ?? (dateFilter === "custom" && customTo ? publicationBounds(customTo, customTo)?.until : undefined);
  const articleFilters = useMemo(() => ({ createdSince, createdUntil, author: filterAuthors.find((author) => author.id === authorFilter), excludedAuthors: filterAuthors.filter((author) => excludedAuthorIds.includes(author.id)), status: statusFilter, category: categoryFilter }), [createdSince, createdUntil, filterAuthors, authorFilter, excludedAuthorIds, statusFilter, categoryFilter]);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(() => storedArticlePageSize(siteScope));
  const [customPageSize, setCustomPageSize] = useState(() => String(storedArticlePageSize(siteScope)));
  const [customPageSizeMode, setCustomPageSizeMode] = useState(() => !ARTICLE_PAGE_SIZE_PRESETS.includes(storedArticlePageSize(siteScope)));
  const { data: articlePage, isLoading, isError: articlesError, refetch: refetchArticles } = useAdminArticles(deferredSearch, page, pageSize, siteScope, articleFilters);
  const refreshArticleData = () => {
    void queryClient.invalidateQueries({ queryKey: ["db-articles-admin", siteScope] });
  };
  const { data: articleCategories = [] } = useArticleCategories(!isSarkari);
  const CATEGORIES = isSarkari ? SARKARI_CATEGORIES : articleCategories;
  const verticalOptions = isSarkari ? SARKARI_VERTICALS : VERTICALS;
  const saveArticle = useSaveArticle(siteScope);
  const deleteArticle = useDeleteArticle(siteScope);
  const [editing, setEditing] = useDraftState<ArticleDraft | null>(`admin.articles.editing.v2.${siteScope}`, null);
  const faqQuery = useQuery({
    queryKey: ["admin-article-faqs", siteScope, editing?.id],
    enabled: Boolean(editing?.id) && editing?.faqs === undefined,
    queryFn: async () => {
      const { data, error } = await backendClient.from("faqs").select("id,question,answer,display_order,is_active")
        .eq("page", isSarkari ? "sarkari_articles" : "articles").eq("item_slug", editing!.slug!)
        .order("display_order", { ascending: true });
      if (error) throw error;
      return normalizeArticleFaqDrafts((data || []) as ArticleFaqDraft[]) || [];
    },
    staleTime: 0,
  });
  const linksQuery = useQuery({
    queryKey: ["admin-article-entity-links", editing?.id],
    enabled: Boolean(editing?.id) && editing?.entity_links === undefined,
    queryFn: async () => {
      const { data, error } = await backendClient.from("article_links")
        .select("entity_type,entity_slug").eq("article_id", editing!.id!);
      if (error) throw error;
      return ((data || []) as EntityLinkDraft[]).filter((link) =>
        ["college", "course", "exam", "career", "scholarship", "article", "study_subject", "study_chapter"].includes(link.entity_type));
    },
    staleTime: 0,
  });
  useEffect(() => {
    if (!editing?.id || editing.faqs !== undefined || faqQuery.isFetching || !faqQuery.data) return;
    const id = editing.id;
    setEditing((current) => current?.id === id && current.faqs === undefined ? { ...current, faqs: faqQuery.data } : current);
  }, [editing?.id, editing?.faqs, faqQuery.data, faqQuery.isFetching, setEditing]);
  useEffect(() => {
    if (!editing?.id || editing.entity_links !== undefined || linksQuery.isFetching || !linksQuery.data) return;
    const id = editing.id;
    setEditing((current) => current?.id === id && current.entity_links === undefined
      ? { ...current, entity_links: linksQuery.data } : current);
  }, [editing?.id, editing?.entity_links, linksQuery.data, linksQuery.isFetching, setEditing]);
  const faqsPending = Boolean(editing?.id) && editing?.faqs === undefined;
  const linksPending = Boolean(editing?.id) && editing?.entity_links === undefined;
  const editorFaqs = useMemo(() => normalizeArticleFaqDrafts(editing?.faqs), [editing?.faqs]);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [bulkBusy, setBulkBusy] = useState(false);
  const [studioReviewRun, setStudioReviewRun] = useState<{ completed: number; total: number; published: number; pending: string[]; failures: { id: string; message: string }[] } | null>(null);
  const [bulkStatus, setBulkStatus] = useState("");
  const [bulkCategory, setBulkCategory] = useState("");
  const [bulkVertical, setBulkVertical] = useState("");

  const normalizedSearch = normalizeAdminArticleSearch(deferredSearch);
  const filtered = useMemo(() => {
    return articlePage?.rows ?? [];
  }, [articlePage]);
  const totalArticles = articlePage?.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(totalArticles / pageSize));
  const standardPageSizes = ARTICLE_PAGE_SIZE_PRESETS;

  useEffect(() => { setPage(1); setSelectedIds(new Set()); }, [normalizedSearch, pageSize, siteScope, dateFilter, calendarDay, customFrom, customTo, authorFilter, excludedAuthorIds, statusFilter, categoryFilter]);
  useEffect(() => { if (articlePage && page > totalPages) setPage(totalPages); }, [articlePage, page, totalPages]);
  useEffect(() => {
    window.localStorage.setItem(`admin.articles.page-size.${siteScope}`, String(pageSize));
  }, [pageSize, siteScope]);

  const applyCustomPageSize = () => {
    const next = clampArticlePageSize(customPageSize);
    setCustomPageSize(String(next));
    setPageSize(next);
  };

  const { can, isAdmin, roles, user } = useAuth();
  const isWriter = !isAdmin && roles.includes("content_writer");
  const canPublish = isAdmin || can("articles", "publish");
  const canCreate = isAdmin || can("articles", "create");
  const canEdit = isAdmin || can("articles", "edit");
  const { openRecord } = useCatalogEditor("articles", canEdit || isWriter, setEditing, siteScope);
  const [duplicatingId, setDuplicatingId] = useState<string | null>(null);
  const duplicateArticle = async (id: string) => {
    if (!canCreate || duplicatingId) return;
    setDuplicatingId(id);
    try {
      const row = await fetchCatalogRecord("articles", id, siteScope);
      const [faqResult, linksResult] = await Promise.all([
        backendClient.from("faqs").select("question,answer,display_order,is_active")
          .eq("page", isSarkari ? "sarkari_articles" : "articles").eq("item_slug", row.slug).order("display_order"),
        backendClient.from("article_links").select("entity_type,entity_slug").eq("article_id", id),
      ]);
      if (faqResult.error || linksResult.error) throw faqResult.error || linksResult.error;
      const { id: _id, created_at: _created, published_at: _published, updated_at: _updated, created_by: _creator, featured_rank: _rank, language_versions: _versions, ...copy } = row;
      setEditing({ ...copy, slug: `${row.slug}-copy-${Date.now().toString(36)}`, status: "Draft", is_active: false, views: 0, english_article_id: null,
        faqs: normalizeArticleFaqDrafts(faqResult.data || []) || [], entity_links: (linksResult.data || []) as EntityLinkDraft[] });
    } catch (error) { toast.error(`Could not duplicate article: ${error instanceof Error ? error.message : String(error)}`); }
    finally { setDuplicatingId(null); }
  };
  const [showTools, setShowTools] = useState(false);

  const bulkUpdate = async (updates: Record<string, unknown>, label: string, ids = Array.from(selectedIds)) => {
    if (!ids.length) return toast.error("Select at least one article");
    if ("status" in updates && updates.status === "Published" && !canPublish) {
      return toast.error("You do not have permission to publish articles.");
    }
    setBulkBusy(true);
    const { error } = await (backendClient as any).from("articles").update(updates).in("id", ids).eq("site_scope", siteScope);
    setBulkBusy(false);
    if (error) return toast.error(error.message);
    toast.success(`${label}: ${ids.length} article(s)`);
    setSelectedIds(new Set());
    refreshArticleData();
  };

  const bulkApplyFields = async () => {
    const updates: Record<string, unknown> = {};
    if (bulkStatus) {
      if (bulkStatus === "Published" && !canPublish) return toast.error("You do not have permission to publish articles.");
      updates.status = bulkStatus;
      if (bulkStatus === "Published") updates.is_active = true;
    }
    if (bulkCategory) updates.category = bulkCategory === "__clear__" ? "" : bulkCategory;
    if (bulkVertical) updates.vertical = bulkVertical === "__clear__" ? "" : bulkVertical;
    if (!Object.keys(updates).length) return toast.error("Choose at least one bulk field to update");
    await bulkUpdate(updates, "Bulk updated");
    setBulkStatus("");
    setBulkCategory("");
    setBulkVertical("");
  };

  const bulkDelete = async (ids = Array.from(selectedIds)) => {
    if (!ids.length || !confirm(`Delete ${ids.length} selected article(s)? This cannot be undone.`)) return;
    setBulkBusy(true);
    const { error } = await (backendClient as any).from("articles").delete().in("id", ids).eq("site_scope", siteScope);
    setBulkBusy(false);
    if (error) return toast.error(error.message);
    toast.success(`Deleted ${ids.length} article(s)`);
    setSelectedIds(new Set());
    refreshArticleData();
  };

  const reviewAndPublishSelected = async () => {
    const ids = Array.from(selectedIds);
    if (!isAdmin || isSarkari || !ids.length || bulkBusy) return;
    setBulkBusy(true);
    setStudioReviewRun({ completed: 0, total: ids.length, published: 0, pending: [], failures: [] });
    const publishedIds: string[] = [];
    const pendingIds: string[] = [];
    const failures: { id: string; message: string }[] = [];
    for (const [index, id] of ids.entries()) {
      try {
        const { data, error } = await backendClient.functions.invoke("admin-blog-studio", {
          body: { action: "review-existing", site_scope: siteScope, article_id: id, revise_if_needed: true },
        });
        if (error) throw error;
        if (data?.error) throw new Error(String(data.error));
        if (data?.success && data?.pending_review && data?.article?.status === "Draft" && data?.article?.id === id) {
          pendingIds.push(id);
        } else if (!data?.success || data?.article?.status !== "Published" || data?.article?.id !== id) {
          throw new Error("Studio did not confirm publication of this article.");
        } else {
          publishedIds.push(id);
        }
      } catch (error) {
        let message = error instanceof Error ? error.message : String(error);
        const response = (error as { context?: Response } | null)?.context;
        if (response?.clone) {
          try {
            const payload = await response.clone().json();
            message = String(payload?.error || payload?.message || message);
          } catch { /* use the request error */ }
        }
        failures.push({ id, message });
      }
      setStudioReviewRun({ completed: index + 1, total: ids.length, published: publishedIds.length, pending: [...pendingIds], failures: [...failures] });
    }
    setBulkBusy(false);
    setSelectedIds((current) => new Set([...current].filter((id) => !publishedIds.includes(id) && !pendingIds.includes(id))));
    refreshArticleData();
    if (failures.length) toast.error(`Studio published ${publishedIds.length}; ${pendingIds.length} need human approval and ${failures.length} failed checks.`);
    else toast.success(`Studio published ${publishedIds.length}; ${pendingIds.length} await human approval.`);
  };

  const handleSave = (requestHumanReview = false) => {
    if (!editing) return;
    if (faqsPending) { toast.error("Wait for FAQs to load, or retry loading them before saving."); return; }
    if (linksPending) { toast.error("Wait for saved article tags to load, or retry loading them before saving."); return; }
    const faqError = validateArticleFaqs(editorFaqs);
    if (faqError) { toast.error(faqError); return; }
    const normalizedSlug = normalizeArticleSlug(editing.slug);
    const validationError = validateArticleSave({ ...editing, slug: normalizedSlug, ...(requestHumanReview ? { status: "Published" } : {}) }, canPublish || (isWriter && requestHumanReview), isWriter);
    if (validationError) { toast.error(validationError); return; }
    const rawRank = (editing as any).featured_rank ?? null;
    const desiredRank = rawRank == null ? null : Number(rawRank);
    if (desiredRank != null && (!Number.isInteger(desiredRank) || desiredRank < 1 || desiredRank > 4)) {
      toast.error("Featured slot must be empty or between #1 and #4.");
      return;
    }
    const { featured_rank: _omit, slugManuallyEdited: _manualSlug, ...payload } = {
      ...editing, faqs: editorFaqs, slug: normalizedSlug,
      is_active: editing.status === "Published" ? true : false,
    } as any;
    if (isSarkari) {
      payload.site_scope = "sarkari";
      payload.vertical = payload.vertical || "Government Jobs";
      payload.category = payload.category || "Latest Jobs";
      payload.author = payload.author || "Sarkari DekhoCampus Desk";
    }
    if (requestHumanReview) {
      if ((!canPublish && !isWriter) || (canPublish && !editing.id)) { toast.error("This article cannot be submitted for review."); return; }
      payload.status = "Published";
      payload.is_active = true;
      payload._request_human_review = true;
    }
    saveArticle.mutate(payload, {
      onSuccess: async (result) => {
        const id = result.pendingReview ? null : (result.article?.id || (editing as any).id);
        if (id && isAdmin) {
          const { error } = await (backendClient as any).from("articles").update({ featured_rank: desiredRank }).eq("id", id).eq("site_scope", siteScope);
          if (error) toast.error(`Featured: ${error.message}`);
        }
        setEditing(null);
        if (payload.status === "Draft" && !result.pendingReview) {
          setSearch(normalizedSlug);
          setDeferredSearch(normalizedSlug);
          setPage(1);
        }
      },
    });
  };

  const update = (field: string, value: any) => setEditing((prev) => {
    if (!prev) return prev;
    const next = { ...prev, [field]: value };
    if (field === "slug") next.slugManuallyEdited = true;
    if (field === "title" && !(prev as any).id && !prev.slugManuallyEdited) next.slug = syncArticleAutoSlug(prev.slug, prev.title, value);
    if (field === "status") next.is_active = value === "Published";
    return next;
  });

  return (
    <AdminLayout title={isSarkari ? (studioMode ? "Sarkari Job AI Studio" : "Sarkari Articles") : "Articles Manager"}>
      {!studioMode && <div className="mb-3 flex flex-wrap items-center gap-3 rounded-xl border bg-card px-4 py-3">
        <span>Articles created today (IST)</span>
        <strong aria-live="polite">{todayCount.data ?? (todayCount.isError ? "Unavailable" : "Loading…")}</strong>
        {todayCount.isError && <span className="text-xs text-muted-foreground">{todayCount.data != null ? "Last known count" : "Count could not be loaded"}</span>}
        <Button variant="ghost" size="sm" disabled={todayCount.isFetching} onClick={() => void todayCount.refetch()}>Refresh count</Button>
      </div>}
      {isAdmin && !studioMode && <Button variant="outline" aria-expanded={showTools} onClick={() => setShowTools(!showTools)}>{showTools ? "Hide editorial tools" : "Show editorial tools"}</Button>}
      {isAdmin && showTools && !studioMode && <ArticlePublicationDashboard siteScope={siteScope} authors={filterAuthors} />}
      {isSarkari && (
        <div className="mb-4 rounded-2xl border border-orange-200 bg-orange-50/80 p-4 text-sm text-orange-950">
          <p className="font-bold">Sarkari workspace</p>
          <p className="mt-1 text-xs text-orange-800">Only <code>site_scope=sarkari</code> content is listed, imported, edited and deleted here. DekhoCampus articles remain separate.</p>
        </div>
      )}
      {isAdmin && <div className="mb-3 flex flex-wrap gap-2">
        <BlogStudioDialog siteScope={siteScope} initiallyOpen={studioMode} onSaved={refreshArticleData} />
        {!isSarkari && (
          <Button asChild variant="outline" className="gap-2 rounded-xl">
            <Link to="/news" target="_blank" rel="noopener noreferrer">
              <Newspaper className="h-4 w-4" /> View live News
            </Link>
          </Button>
        )}
        <Button asChild variant="outline" className="gap-2 rounded-xl">
          <a href="/docs/dekhocampus-ai-blog-studio-rules-2026.pdf" download="dekhocampus-ai-blog-studio-rules-2026.pdf">
            <Download className="h-4 w-4" /> Download writer rules PDF
          </a>
        </Button>
      </div>}
      {isAdmin && showTools && !isSarkari && <BlogAutoAgentPanel onArticlesCreated={refreshArticleData} />}
      {isAdmin && showTools && !isSarkari && <EntityResearchBlogPanel onArticlesCreated={refreshArticleData} />}
      <div className="flex flex-col sm:flex-row gap-3 mb-3">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
          <Input value={search} onChange={(e) => setSearch(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { setDeferredSearch(search.trim()); setPage(1); } }} placeholder="Search articles, then press Enter..." className="pl-10 rounded-xl h-10" />
        </div>
        {canCreate && <Button onClick={() => setEditing({ ...emptyArticle, site_scope: siteScope, vertical: isSarkari ? "Government Jobs" : "", category: isSarkari ? "Latest Jobs" : "", author: isSarkari ? "Sarkari DekhoCampus Desk" : "" })} className="rounded-xl gap-2">
          <Plus className="w-4 h-4" /> Add {isSarkari ? "Sarkari Article" : "Article"}
        </Button>}
        {isAdmin && <BulkEditToggle
          table="articles"
          searchKeys={["title","slug","author","category"]}
          columns={[
            { key: "title", label: "Title", width: 240 },
            { key: "slug", label: "Slug", width: 180 },
            { key: "category", label: "Category", width: 120 },
            { key: "author", label: "Author", width: 120 },
            { key: "status", label: "Status", type: "select", options: ["Draft","Published"], width: 110 },
            { key: "is_active", label: "Active", type: "boolean", width: 80 },
            { key: "views", label: "Views", type: "number", width: 80 },
          ]}
          scope={{ column: "site_scope", value: siteScope }}
        />}
      </div>

      <div className="mb-4 rounded-xl border bg-card p-3">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-6">
          <div className="min-w-0 text-xs font-medium">
            <label htmlFor="article-created-period">Created in</label>
            <div className="mt-1 flex gap-1">
              <select id="article-created-period" aria-label="Article date filter" value={dateFilter} onChange={(e) => setDateFilter(e.target.value)} className="h-10 min-w-0 flex-1 rounded-lg border bg-background px-2 text-sm">
                <option value="">All dates</option>
                <option value="today">Today (IST)</option>
                <option value="yesterday">Yesterday (IST)</option>
                {dateFilter === "date" && <option value="date">{pickedDateLabel} (IST)</option>}
                <option value="1">Last day</option>
                <option value="2">Last 2 days</option>
                <option value="7">Last 7 days</option>
                <option value="custom">Custom dates</option>
              </select>
              <Popover open={calendarOpen} onOpenChange={setCalendarOpen}>
                <PopoverTrigger asChild>
                  <Button type="button" variant="outline" size="icon" className="h-10 w-10 shrink-0 rounded-lg" aria-label="Choose article date (IST)" title="Choose article date (IST)">
                    <CalendarDays className="h-4 w-4" aria-hidden="true" />
                  </Button>
                </PopoverTrigger>
                <PopoverContent align="start" collisionPadding={8} className="w-auto p-0" aria-label="Article date calendar (IST)">
                  <Calendar mode="single" required initialFocus today={parseISO(today)}
                    defaultMonth={parseISO(calendarDay || (dateFilter === "custom" && (customFrom || customTo)) || today)}
                    selected={calendarDay ? parseISO(calendarDay) : undefined}
                    onSelect={(day) => {
                      if (!day) return;
                      setPickedDate(format(day, "yyyy-MM-dd"));
                      setDateFilter("date");
                      setCalendarOpen(false);
                    }}
                  />
                </PopoverContent>
              </Popover>
            </div>
          </div>
          {dateFilter === "custom" && <>
            <label className="text-xs font-medium">From date<Input aria-label="Article from date" type="date" value={customFrom} onChange={(e) => setCustomFrom(e.target.value)} className="mt-1 h-10" /></label>
            <label className="text-xs font-medium">To date<Input aria-label="Article to date" type="date" min={customFrom || undefined} value={customTo} onChange={(e) => setCustomTo(e.target.value)} className="mt-1 h-10" /></label>
          </>}
          <label className="text-xs font-medium">Author
            <select aria-label="Article author filter" value={authorFilter} onChange={(e) => { setAuthorFilter(e.target.value); setExcludedAuthorIds((ids) => ids.filter((id) => id !== e.target.value)); }} className="mt-1 h-10 w-full rounded-lg border bg-background px-2 text-sm">
              <option value="">All authors</option>{filterAuthors.map((author) => <option key={author.id} value={author.id}>{author.name}</option>)}
            </select>
          </label>
          <div className="text-xs font-medium">Exclude authors
            <details className="relative mt-1">
              <summary className="flex h-10 cursor-pointer items-center rounded-lg border bg-background px-2 text-sm font-normal">{excludedAuthorIds.length ? `${excludedAuthorIds.length} excluded` : "None excluded"}</summary>
              <div className="absolute z-20 mt-1 max-h-64 w-full min-w-48 overflow-auto rounded-lg border bg-background p-2 shadow-lg">
                {filterAuthors.map((author) => <label key={author.id} className="flex cursor-pointer items-center gap-2 rounded px-2 py-2 text-sm font-normal hover:bg-muted">
                  <input type="checkbox" checked={excludedAuthorIds.includes(author.id)} onChange={(event) => { setExcludedAuthorIds((ids) => event.target.checked ? [...ids, author.id] : ids.filter((id) => id !== author.id)); if (event.target.checked && authorFilter === author.id) setAuthorFilter(""); }} />{author.name}
                </label>)}
              </div>
            </details>
          </div>
          <label className="text-xs font-medium">Status
            <select aria-label="Article status filter" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="mt-1 h-10 w-full rounded-lg border bg-background px-2 text-sm">
              <option value="">All statuses</option>{STATUSES.map((status) => <option key={status}>{status}</option>)}
            </select>
          </label>
          <label className="text-xs font-medium">Category
            <select aria-label="Article category filter" value={categoryFilter} onChange={(e) => setCategoryFilter(e.target.value)} className="mt-1 h-10 w-full rounded-lg border bg-background px-2 text-sm">
              <option value="">All categories</option>{CATEGORIES.map((category) => <option key={category.slug} value={category.name}>{category.name}</option>)}
            </select>
          </label>
          <Button variant="outline" className="self-end" onClick={() => { setDateFilter(""); setPickedDate(""); setCustomFrom(""); setCustomTo(""); setAuthorFilter(""); setExcludedAuthorIds([]); setStatusFilter(""); setCategoryFilter(""); setSearch(""); setDeferredSearch(""); }}>Clear filters</Button>
        </div>
        <p className="mt-2 text-xs text-muted-foreground">Pick a day on the calendar or choose Custom dates for a range. Dates use article creation time in IST. Last day covers the previous 24 hours.{!studioMode && " The counter above always shows today’s total."}</p>
        {authorsError && <p role="alert" className="mt-2 text-xs text-destructive">Author options could not be loaded. Refresh to try again.</p>}
      </div>

      {isAdmin && <div className="mb-3 space-y-3 rounded-2xl border bg-card p-3 shadow-sm">
        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" variant="outline" onClick={() => setSelectedIds(selectedIds.size === filtered.length ? new Set() : new Set(filtered.map((article) => article.id)))} className="gap-2">
            {selectedIds.size === filtered.length && filtered.length ? <CheckSquare2 className="h-4 w-4" /> : <Square className="h-4 w-4" />} {selectedIds.size === filtered.length && filtered.length ? "Clear page" : `Select this page (${filtered.length})`}
          </Button>
          <span className="text-xs font-medium text-muted-foreground">{selectedIds.size} selected</span>
          {bulkBusy && <span className="inline-flex items-center gap-1 text-xs text-primary"><Loader2 className="h-3 w-3 animate-spin" /> Updating...</span>}
          <Button size="sm" disabled={bulkBusy || !selectedIds.size || !canPublish} onClick={() => bulkUpdate({ status: "Published", is_active: true }, "Published")} className="gap-1">
            <Eye className="h-3.5 w-3.5" /> Publish
          </Button>
          {!isSarkari && statusFilter === "Draft" && <Button size="sm" variant="outline" disabled={bulkBusy || !selectedIds.size} onClick={reviewAndPublishSelected}>
            Studio review &amp; publish selected
          </Button>}
          <Button size="sm" variant="outline" disabled={bulkBusy || !selectedIds.size} onClick={() => bulkUpdate({ status: "Draft" }, "Moved to Draft")} className="gap-1">
            <RotateCcw className="h-3.5 w-3.5" /> Move to Draft
          </Button>
          <Button size="sm" variant="outline" disabled={bulkBusy || !selectedIds.size} onClick={() => bulkUpdate({ is_active: false, status: "Draft" }, "Unpublished")} className="gap-1">
            <EyeOff className="h-3.5 w-3.5" /> Unpublish
          </Button>
          <Button size="sm" variant="outline" disabled={bulkBusy || !selectedIds.size} onClick={() => bulkUpdate({ is_active: true }, "Activated")}>Activate</Button>
          <Button size="sm" variant="outline" disabled={bulkBusy || !selectedIds.size} onClick={() => bulkUpdate({ is_active: false }, "Deactivated")}>Deactivate</Button>
          <Button size="sm" variant="destructive" disabled={bulkBusy || !selectedIds.size} onClick={() => bulkDelete()}>Delete</Button>
        </div>

        {!isSarkari && statusFilter === "Draft" && <p className="text-xs text-muted-foreground">Studio checks each selected draft against research and the final content before publishing. Model review may use API credits; a failed draft stays unpublished.</p>}
        {studioReviewRun && <div role="status" aria-live="polite" className="rounded-lg border bg-muted/30 p-3 text-sm">
          <p>Studio review: {studioReviewRun.completed}/{studioReviewRun.total} checked, {studioReviewRun.published} published, {studioReviewRun.pending.length} awaiting human approval, {studioReviewRun.failures.length} failed.</p>
          {studioReviewRun.pending.length > 0 && <div className="mt-2 text-muted-foreground">
            <p>Submit these reviewed drafts for human approval in the Article editor, then approve them in Content Review:</p>
            <ul className="mt-1 max-h-32 list-disc overflow-auto pl-5">
              {studioReviewRun.pending.map((id) => <li key={id}>{filtered.find((article) => article.id === id)?.title || id}</li>)}
            </ul>
          </div>}
          {studioReviewRun.failures.length > 0 && <ul className="mt-2 max-h-48 list-disc overflow-auto pl-5 text-destructive">
            {studioReviewRun.failures.map(({ id, message }) => <li key={id}>{filtered.find((article) => article.id === id)?.title || id}: {message}</li>)}
          </ul>}
        </div>}

        <div className="grid gap-2 md:grid-cols-[1fr_1fr_1fr_auto]">
          <select value={bulkStatus} onChange={(e) => setBulkStatus(e.target.value)} className="h-9 rounded-lg border border-border bg-background px-3 text-sm">
            <option value="">Bulk status - keep unchanged</option>
            {STATUSES.map((status) => (
              <option key={status} value={status} disabled={status === "Published" && !canPublish}>{status}</option>
            ))}
          </select>
          <select value={bulkCategory} onChange={(e) => setBulkCategory(e.target.value)} className="h-9 rounded-lg border border-border bg-background px-3 text-sm">
            <option value="">Bulk category - keep unchanged</option>
            <option value="__clear__">Clear category</option>
            {CATEGORIES.map((category) => <option key={category.slug} value={category.name}>{category.name}</option>)}
          </select>
          <select value={bulkVertical} onChange={(e) => setBulkVertical(e.target.value)} className="h-9 rounded-lg border border-border bg-background px-3 text-sm">
            <option value="">Bulk vertical - keep unchanged</option>
            <option value="__clear__">Clear vertical</option>
            {verticalOptions.map((vertical) => <option key={vertical} value={vertical}>{vertical}</option>)}
          </select>
          <Button size="sm" disabled={bulkBusy || !selectedIds.size} onClick={bulkApplyFields} className="h-9 rounded-lg">
            Apply bulk edit
          </Button>
        </div>
        <p className="text-xs text-muted-foreground">
          Publish makes articles visible and active. Unpublish moves them to Draft and hides them from public article/news listings.
        </p>
      </div>}

      {isAdmin && <div className="mb-4">
        <CSVTools
          table="articles"
          filename={isSarkari ? "sarkari-articles.csv" : "dekhocampus-articles.csv"}
          columns="*"
          typeHints={{ tags: "array", views: "number", is_active: "boolean" }}
          scope={{ column: "site_scope", value: siteScope }}
          onImported={refreshArticleData}
        />
      </div>}

      {isAdmin && showTools && <FeaturedRankPanel table="articles" siteScope={siteScope} detailPath={(slug) => isSarkari ? `https://sarkari.dekhocampus.com/news/${slug}` : `/news/${slug}`} />}

      {articlesError ? <div role="alert" className="py-6 text-center text-destructive">Could not load articles. <button type="button" className="underline" onClick={() => void refetchArticles()}>Try again</button></div> : isLoading ? (
        <div className="text-center py-12 text-muted-foreground">Loading...</div>
      ) : (
        <div className="space-y-2">
          {filtered.map((a) => (
            <div key={a.id} className={`bg-card rounded-xl border p-4 flex items-center gap-4 ${selectedIds.has(a.id) ? "border-primary bg-primary/5" : "border-border"}`}>
              {isAdmin && <button type="button" onClick={() => setSelectedIds((current) => {
                const next = new Set(current);
                if (next.has(a.id)) next.delete(a.id);
                else next.add(a.id);
                return next;
              })} aria-label={`Select ${a.title}`}>
                {selectedIds.has(a.id) ? <CheckSquare2 className="h-5 w-5 text-primary" /> : <Square className="h-5 w-5 text-muted-foreground" />}
              </button>}
              {a.featured_image && <img src={a.featured_image} alt={a.title} className="w-16 h-10 rounded-lg object-cover hidden sm:block" />}
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-semibold text-foreground text-sm">{a.title}</span>
                  {a.category && <Badge variant="outline" className="text-[10px]">{a.category}</Badge>}
                  <Badge variant={a.status === "Published" ? "default" : "secondary"} className="text-[10px]">{a.status}</Badge>
                </div>
                <p className="text-xs text-muted-foreground break-words">
                  {a.author} • {a.views} views
                </p>
                <ArticleLifecycleTimes {...a} />
              </div>
              <div className="flex gap-1">
                <a href={isSarkari ? `https://sarkari.dekhocampus.com/news/${a.slug}` : `/news/${a.slug}`} target="_blank" rel="noopener noreferrer" title="Open public page" className="inline-flex items-center justify-center w-8 h-8 rounded-md hover:bg-muted text-muted-foreground hover:text-primary"><ExternalLink className="w-3.5 h-3.5" /></a>
                {canCreate && <Button variant="ghost" size="icon" aria-label={`Duplicate ${a.title}`} title="Duplicate" disabled={!!duplicatingId} onClick={() => void duplicateArticle(a.id)} className="w-8 h-8">{duplicatingId === a.id ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Copy className="w-3.5 h-3.5" />}</Button>}
                {(canEdit || (isWriter && a.created_by === user?.id && a.status === "Draft")) && <Button variant="ghost" size="icon" aria-label={`Edit ${a.title}`} onClick={() => openRecord(a.id)} className="w-8 h-8"><Pencil className="w-3.5 h-3.5" /></Button>}
                <PermGate module="articles" action="delete"><Button variant="ghost" size="icon" onClick={() => { if (confirm("Delete?")) deleteArticle.mutate(a.id); }} className="w-8 h-8 text-destructive"><Trash2 className="w-3.5 h-3.5" /></Button></PermGate>
              </div>
            </div>
          ))}
          {filtered.length === 0 && <div className="text-center py-12 text-muted-foreground">No articles found</div>}
        </div>
      )}

      <div className="mt-4 flex flex-col gap-3 border-t pt-4 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-xs text-muted-foreground">
          {!articlePage ? (articlesError ? "Article total unavailable" : "Loading article total…") : totalArticles ? `${(page - 1) * pageSize + 1}-${Math.min(page * pageSize, totalArticles)} of ${totalArticles}` : "0 articles"}
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <label className="text-xs font-medium text-muted-foreground" htmlFor="article-page-size">Rows</label>
          <select
            id="article-page-size"
            value={customPageSizeMode ? "custom" : String(pageSize)}
            onChange={(event) => {
              if (event.target.value === "custom") setCustomPageSizeMode(true);
              else {
                const next = Number(event.target.value);
                setCustomPageSizeMode(false);
                setPageSize(next);
                setCustomPageSize(String(next));
              }
            }}
            className="h-9 rounded-md border bg-background px-2 text-sm"
          >
            {standardPageSizes.map((size) => <option key={size} value={size}>{size}</option>)}
            <option value="custom">Custom</option>
          </select>
          {customPageSizeMode && <Input
            aria-label="Custom rows per page"
            type="number"
            min={1}
            max={500}
            value={customPageSize}
            onChange={(event) => setCustomPageSize(event.target.value)}
            onKeyDown={(event) => { if (event.key === "Enter") applyCustomPageSize(); }}
            className="h-9 w-24"
          />}
          {customPageSizeMode && (
            <Button size="sm" variant="outline" onClick={applyCustomPageSize}>Apply</Button>
          )}
        </div>
      </div>
      <NumberedPagination
        page={page}
        totalPages={totalPages}
        disabled={isLoading}
        onPageChange={setPage}
        showPageJump
        className="mt-3"
      />

      <Dialog open={!!editing} onOpenChange={(o) => !o && setEditing(null)}>
        <DialogContent className="flex h-[94dvh] max-h-[94dvh] w-[min(96vw,1200px)] max-w-[1200px] flex-col gap-0 overflow-hidden p-0">
          <DialogHeader className="shrink-0 border-b border-border px-5 py-4 pr-24 sm:px-6">
            <DialogTitle className="flex items-center gap-2"><Newspaper className="w-5 h-5" /> {editing?.id ? "Edit" : "Add"} Article</DialogTitle>
          </DialogHeader>
          {editing && (
            <>
            <div role="region" aria-label="Article form" className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-4 [scrollbar-gutter:stable] sm:px-6">
            <div className="mx-auto max-w-6xl space-y-4">
              {editing.id && !isSarkari && <LinksSummary articleId={editing.id as string} tags={editing.tags || []} />}
              {/* ── Basic Info ── */}
              <AdminFormSection title="Basic Information" icon={<Info className="w-4 h-4 text-primary" />}>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  <div>
                    <label className="text-xs font-medium text-muted-foreground">Status</label>
                    <select value={editing.status || "Draft"} onChange={(e) => update("status", e.target.value)} className="w-full px-3 py-2 rounded-lg border border-border bg-card text-sm h-9">
                      {STATUSES.map((s) => (
                        <option key={s} value={s} disabled={s === "Published" && !canPublish}>
                          {s}{s === "Published" && !canPublish ? " (no permission)" : ""}
                        </option>
                      ))}
                    </select>
                    {!canPublish && (
                      <p className="text-[10px] text-muted-foreground mt-0.5">New submissions go to Content Review. An admin can approve them for publication.</p>
                    )}
                  </div>
                  <div>
                    <label className="text-xs font-medium text-muted-foreground">Category</label>
                    <select value={editing.category || ""} onChange={(e) => update("category", e.target.value)} className="w-full px-3 py-2 rounded-lg border border-border bg-card text-sm h-9">
                      <option value="">Select</option>
                      {CATEGORIES.map((c) => <option key={c.slug} value={c.name}>{c.name}</option>)}
                    </select>
                    {!isSarkari && <Link to="/admin/article-categories" className="text-[10px] text-primary hover:underline">+ Manage categories</Link>}
                  </div>
                  {!isWriter && <div><label className="text-xs font-medium text-muted-foreground">Author (legacy text)</label><Input value={editing.author || ""} onChange={(e) => update("author", e.target.value)} className="rounded-lg h-9 text-sm" /></div>}
                  <div>
                    <label className="text-xs font-medium text-muted-foreground">{isSarkari ? "Department / Area" : "Vertical"}</label>
                    <select value={editing.vertical || ""} onChange={(e) => update("vertical", e.target.value)} className="w-full px-3 py-2 rounded-lg border border-border bg-card text-sm h-9">
                      <option value="">Select</option>
                      {verticalOptions.map((vertical) => <option key={vertical} value={vertical}>{vertical}</option>)}
                    </select>
                  </div>
                  {isWriter ? <p className="text-xs text-muted-foreground">Your own writer profile is attached automatically when you submit.</p> : <div><AuthorPicker value={(editing as any).author_id} onChange={(v) => update("author_id" as any, v)} label="Author profile (byline)" /></div>}
                  <div><label htmlFor="article-editor-title" className="text-xs font-medium text-muted-foreground">Title *</label><Input id="article-editor-title" value={editing.title || ""} onChange={(e) => update("title", e.target.value)} className="rounded-lg h-9 text-sm" /></div>
                  <div><label className="text-xs font-medium text-muted-foreground">Slug *</label><Input value={editing.slug || ""} onChange={(e) => update("slug", e.target.value)} placeholder="my-article-slug" className="rounded-lg h-9 text-sm" /><p className="mt-1 text-xs text-muted-foreground">Use a short, complete topic phrase. You can edit this before publishing.</p></div>
                  <div><label className="text-xs font-medium text-muted-foreground">Views</label><Input type="number" value={editing.views ?? 0} onChange={(e) => update("views", parseInt(e.target.value) || 0)} className="rounded-lg h-9 text-sm" /></div>
                  <div className="sm:col-span-2 lg:col-span-3"><FeaturedRankPicker value={(editing as any).featured_rank} onChange={(v) => update("featured_rank" as any, v)} label={isSarkari ? "Pin to Sarkari homepage top" : "Pin to News page top"} maxSlots={4} slotLabel={(r) => `#${r}${r === 1 ? " (Big Hero)" : ` (Small ${r - 1})`}`} helpText={isSarkari ? "Controls the four highlighted Sarkari update slots. Rankings are isolated from DekhoCampus news." : "#1 = big hero card on /news. #2-4 = the three small cards beside it. Picking a slot pushes existing pinned items down; anything beyond #4 unpins automatically."} /></div>
                </div>
                <RichTextEditor label="Description *" value={editing.description || ""} onChange={(v) => update("description", v)} rows={3} />
                <div className="flex items-center gap-2">
                  <input type="checkbox" checked={editing.is_active !== false} onChange={(e) => update("is_active", e.target.checked)} className="rounded" />
                  <label className="text-sm text-foreground">Active</label>
                </div>
              </AdminFormSection>

              <AdminFormSection title="Featured image and article cover" icon={<Eye className="w-4 h-4 text-primary" />}>
                {editing.featured_image && (
                  <div className="flex aspect-video max-h-[320px] w-full items-center justify-center overflow-hidden rounded-lg border border-border bg-muted/20">
                    <img src={editing.featured_image} alt={editing.title || "Article cover preview"} className="h-full w-full object-contain" />
                  </div>
                )}
                <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-end">
                  <ImageUploadField label="Featured image" value={editing.featured_image || ""} onChange={(v) => update("featured_image", v)} preset="article" folder="article-images" />
                  <ArticleCoverGenerator title={editing.title || ""} slug={editing.slug} siteScope={siteScope} onGenerated={(url) => update("featured_image", url)} />
                </div>
                <ImageUploadField
                  label="Source, institution or exam logo (optional)"
                  value={editing.source_logo || ""}
                  onChange={(value) => update("source_logo", value)}
                  preset="partnerLogo"
                  folder="article-source-logos"
                />
              </AdminFormSection>

              {/* ── Content ── */}
              <AdminFormSection title="Content" icon={<FileText className="w-4 h-4 text-primary" />}>
                <RichTextEditor label="Article Content" value={editing.content || ""} onChange={(v) => update("content", v)} rows={12} autoGrow allowLeadLinks />
                <ArticleContentLinksPanel value={editing.content || ""} onChange={(v) => update("content", v)} articlePath={`/news/${editing.slug || ""}`} directPage={isAmityNoidaArticle(editing.slug, editing.title)} />
              </AdminFormSection>

              {/* ── Links (multi-category) ── */}
              <AdminFormSection title={isSarkari ? "Search and discovery tags" : "Links - tag this article to colleges, courses, exams, news, careers, scholarships & study material"} icon={<Link2 className="w-4 h-4 text-primary" />}>
                <ArrayFieldEditor label="Free-form Tags" values={editing.tags || []} onChange={(v) => update("tags", v)} placeholder="Add tag..." />
                {!isSarkari && (linksPending ? (
                  linksQuery.isError ? <div role="alert" className="text-xs text-destructive">Saved tags could not be loaded. <Button type="button" size="sm" variant="outline" onClick={() => void linksQuery.refetch()}>Retry loading tags</Button></div>
                    : <p role="status" className="text-xs text-muted-foreground">Loading saved tags…</p>
                ) : editing.id ? (
                  <Tabs defaultValue="entities" className="mt-4">
                    <TabsList className="w-full justify-start flex-wrap h-auto gap-1 bg-muted/40 p-1 rounded-xl">
                      <TabsTrigger value="entities" className="rounded-lg text-xs">Colleges / Courses / Exams / News / Careers / Scholarships</TabsTrigger>
                      {isAdmin && <TabsTrigger value="study" className="rounded-lg text-xs">Study Material (School)</TabsTrigger>}
                      {isAdmin && <TabsTrigger value="college-study" className="rounded-lg text-xs">College Study Material</TabsTrigger>}
                      {isAdmin && <TabsTrigger value="saved" className="rounded-lg text-xs">All Saved Links</TabsTrigger>}
                    </TabsList>
                    <TabsContent value="entities" className="mt-3">
                      <EntityMultiPicker draftLinks={editing.entity_links || []} onDraftLinksChange={(links) => update("entity_links", links)} />
                    </TabsContent>
                    {isAdmin && <TabsContent value="study" className="mt-3">
                      <StudyMaterialQuickTagger tags={editing.tags || []} onChange={(v) => update("tags", v)} articleId={editing.id as string} />
                    </TabsContent>}
                    {isAdmin && <TabsContent value="college-study" className="mt-3">
                      <CollegeStudyTagger articleId={editing.id as string} onDone={() => setEditing(null)} />
                    </TabsContent>}
                    {isAdmin && <TabsContent value="saved" className="mt-3">
                      <ArticleLinksEditor ownerId={editing.id as string} label="All saved links for this article (add/remove any entity by slug)" />
                    </TabsContent>}
                  </Tabs>
                ) : (
                  <div className="mt-3 space-y-2">
                    <p className="text-xs text-muted-foreground">Choose related colleges, courses, exams and more now. These links are saved with the article or included in its review submission.</p>
                    <EntityMultiPicker
                      draftLinks={editing.entity_links || []}
                      onDraftLinksChange={(links) => update("entity_links", links)}
                    />
                  </div>
                ))}
              </AdminFormSection>

              <AdminFormSection title="Language versions" defaultOpen={true}>
                <ArticleLanguageEditor article={editing} canCreate={canCreate} onOpen={(version, isNew) => setEditing(isNew ? { ...version, faqs: [], entity_links: [] } : { ...version })} />
              </AdminFormSection>

              {/* ── FAQs ── */}
              <AdminFormSection title="FAQs (shown on article page)" icon={<HelpCircle className="w-4 h-4 text-primary" />} defaultOpen={true}>
                <p className="text-xs text-muted-foreground">Write article-specific questions and answers here. Keep FAQs out of the main content.</p>
                {hasBodyFaqs(editing.content) && <div role="alert" className="text-sm space-y-2">
                  <p>This article has FAQs inside its main content. Move them here before publishing.</p>
                  <Button type="button" variant="outline" disabled={faqsPending || saveArticle.isPending} onClick={() => {
                    try { const moved = extractBodyFaqs(editing.content || "", editorFaqs || []); setEditing((current) => current ? { ...current, ...moved } : current); toast.success("FAQs moved into dedicated fields. Save the article to apply."); }
                    catch (error) { toast.error(error instanceof Error ? error.message : "Move FAQs manually."); }
                  }}>Move body FAQs to dedicated FAQs</Button>
                </div>}
                {faqsPending && (faqQuery.isError ? <div role="alert" className="text-xs text-destructive">
                  FAQs could not be loaded. Your existing FAQs have not been changed.
                  <Button type="button" size="sm" variant="outline" onClick={() => void faqQuery.refetch()}>Retry loading FAQs</Button>
                </div> : <p role="status" className="text-xs text-muted-foreground">Loading saved FAQs…</p>)}
                <ArticleFaqEditor value={editorFaqs || []} onChange={(faqs) => update("faqs", faqs)}
                  allowDeleteSaved={isAdmin || can("faqs", "delete")} disabled={faqsPending || saveArticle.isPending} />
              </AdminFormSection>

              {/* ── SEO ── */}
              <AdminFormSection title="SEO" icon={<Search className="w-4 h-4 text-primary" />} defaultOpen={false}>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div><label className="text-xs font-medium text-muted-foreground">Meta Title</label><Input value={editing.meta_title || ""} onChange={(e) => update("meta_title", e.target.value)} className="rounded-lg h-9 text-sm" /></div>
                  <div><label className="text-xs font-medium text-muted-foreground">Meta Keywords</label><Input value={editing.meta_keywords || ""} onChange={(e) => update("meta_keywords", e.target.value)} placeholder="Comma separated" className="rounded-lg h-9 text-sm" /></div>
                </div>
                <div><label className="text-xs font-medium text-muted-foreground">Meta Description</label>
                  <textarea value={editing.meta_description || ""} onChange={(e) => update("meta_description", e.target.value)} rows={2} className="w-full px-3 py-2 rounded-lg border border-border bg-card text-sm resize-none" />
                </div>
              </AdminFormSection>

              <ArticleScorePanel
                article={{
                  title: editing.title,
                  slug: editing.slug,
                  description: editing.description,
                  content: editing.content,
                  meta_title: editing.meta_title,
                  meta_description: editing.meta_description,
                  meta_keywords: editing.meta_keywords,
                  author: editing.author,
                  author_id: (editing as any).author_id,
                  updated_at: (editing as any).updated_at,
                }}
                faqs={editorFaqs}
                faqsLoaded={!faqsPending}
              />

              <AdminFormSection title="Live article preview" icon={<Eye className="w-4 h-4 text-primary" />}>
                <article className="mx-auto w-full max-w-4xl overflow-hidden rounded-lg border border-border bg-background">
                  {editing.featured_image && (
                    <div className="aspect-video w-full border-b border-border bg-muted/20">
                      <img src={editing.featured_image} alt={editing.title || "Article cover preview"} className="h-full w-full object-contain" />
                    </div>
                  )}
                  <div className="space-y-3 p-4 sm:p-6">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                      {editing.category && <Badge variant="secondary">{editing.category}</Badge>}
                      <span>{editing.author || "DekhoCampus Editorial"}</span>
                    </div>
                    <h1 className="text-2xl font-extrabold leading-tight text-foreground sm:text-3xl">{editing.title || "Untitled article"}</h1>
                    {editing.description ? <RichText html={editing.description} className="text-muted-foreground" /> : <p className="text-sm text-muted-foreground">Article description will appear here.</p>}
                    <div className="border-t border-border pt-2">
                      {editing.content ? <RichText html={editing.content} /> : <p className="py-8 text-center text-sm text-muted-foreground">Article content will appear here.</p>}
                    </div>
                  </div>
                </article>
              </AdminFormSection>
            </div>
            </div>
            <div className="flex shrink-0 items-center justify-between gap-3 border-t border-border bg-background px-5 py-3 sm:px-6">
              <p className="hidden max-w-sm text-xs text-muted-foreground sm:block">{editing.status || "Draft"}. If Studio checks fail, save Draft or submit the final content for admin review.</p>
              <div className="ml-auto flex items-center gap-2">
                <Button variant="outline" onClick={() => setEditing(null)} className="rounded-lg">Cancel</Button>
                {canPublish && editing.id && <Button variant="outline" onClick={() => handleSave(true)} disabled={saveArticle.isPending || faqsPending || linksPending} className="rounded-lg">Submit for human review</Button>}
                {isWriter && editing.status === "Draft" && <Button variant="outline" onClick={() => handleSave(true)} disabled={saveArticle.isPending || faqsPending || linksPending} className="rounded-lg">Submit for approval</Button>}
                <Button onClick={() => handleSave()} disabled={saveArticle.isPending || faqsPending || linksPending} className="rounded-lg">
                  {saveArticle.isPending ? "Saving..." : editing.status === "Draft" && (canPublish || isWriter) ? "Save Draft" : canPublish ? "Save Article" : "Submit for approval"}
                </Button>
              </div>
            </div>
            </>
          )}
        </DialogContent>
      </Dialog>
    </AdminLayout>
  );
}
