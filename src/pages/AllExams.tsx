import { useState, useMemo, Fragment, useEffect, useRef } from "react";
import { Search, ChevronDown, ChevronUp, X, Loader2 } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Navbar } from "@/components/Navbar";
import { Footer } from "@/components/Footer";
import { PageBreadcrumb } from "@/components/PageBreadcrumb";
import { LeadCaptureForm } from "@/components/LeadCaptureForm";
import { DynamicAdBanner } from "@/components/DynamicAdBanner";
import { ExamCard } from "@/components/ExamCard";
import { ExamCardSkeleton } from "@/components/SkeletonCards";
import { AlsoCheckSection } from "@/components/AlsoCheckSection";
import { InlineAdSlot } from "@/components/InlineAdSlot";
import { MobileFilterSheet } from "@/components/MobileFilterSheet";
import { MobileBottomFilter } from "@/components/MobileBottomFilter";
import { useInfiniteData } from "@/hooks/useInfiniteData";
import { getExamHeading, examSeoRoutes } from "@/lib/seoSlugs";
import { useSEO } from "@/hooks/useSEO";
import { parseExamSlug } from "@/lib/seoSlugRoutes";
import { absoluteCanonical } from "@/lib/constant";
import { lastSelected, normalizeCollegeCourseGroup, readMultiParam, sameStringList, uniqueValues, writeMultiParam } from "@/lib/listingFilters";
import { useSearchParams, Link, useLocation, useNavigate } from "react-router-dom";
import {
  examCategories, examStreams, examCourseGroups, examLevels,
} from "@/data/indianLocations";

const topSearches = ["JEE Main", "NEET", "CAT", "GATE", "CLAT", "CUET", "JEE Advanced", "NEET PG"];
const examScopes = ["National", "State", "University"];
const examListingQueryKeys = new Set(["category", "stream", "group", "level"]);
const examCategoryHeadings: Record<string, string> = {
  Entrance: "Top Entrance Exams in India",
  Board: "Top Board Exams in India",
  Sarkari: "Top Sarkari Exams in India",
  "Study Abroad": "Top Study Abroad Exams in India",
};

function supportedCategoryQuery(search: string) {
  const entries = [...new URLSearchParams(search).entries()];
  return entries.length === 1 && entries[0][0] === "category" && examCategories.includes(entries[0][1]);
}

function listingQueryHasCanonical(search: string) {
  const entries = [...new URLSearchParams(search).entries()];
  return entries.length > 0 && entries.every(([key, value]) => examListingQueryKeys.has(key) && Boolean(value.trim()));
}

export default function AllExams() {
  const [searchParams] = useSearchParams();
  const location = useLocation();
  const navigate = useNavigate();
  const pendingListingUrlRef = useRef<string | null>(null);
  const skipNextListingSyncRef = useRef(false);
  const [search, setSearch] = useState(() => searchParams.get("search") || "");
  const [debouncedSearch, setDebouncedSearch] = useState(() => searchParams.get("search") || "");
  const [searchFocused, setSearchFocused] = useState(false);
  const [filterOpen, setFilterOpen] = useState(false);

  const seoSlugFilters = useMemo(() => {
    const pathParts = location.pathname.split("/");
    if (pathParts.length >= 3 && pathParts[2]?.startsWith("top-")) {
      return parseExamSlug(pathParts.slice(2).join("-"));
    }
    return {};
  }, [location.pathname]);
  const isSeoLandingPath = /^\/exams\/top-[^/]+$/.test(location.pathname) && !location.search;

  const [selectedCategories, setSelectedCategories] = useState<string[]>(() => {
    return readMultiParam(searchParams, "category");
  });
  const [selectedStreams, setSelectedStreams] = useState<string[]>(() => {
    return readMultiParam(searchParams, "stream", seoSlugFilters.stream ? [seoSlugFilters.stream] : []);
  });
  const [selectedCourseGroups, setSelectedCourseGroups] = useState<string[]>(() => readMultiParam(searchParams, "group").map(normalizeCollegeCourseGroup));
  const [selectedLevels, setSelectedLevels] = useState<string[]>(() => readMultiParam(searchParams, "level").filter((level) => !examScopes.includes(level)));
  const [selectedScopes, setSelectedScopes] = useState<string[]>(() => readMultiParam(searchParams, "level", seoSlugFilters.scope ? [seoSlugFilters.scope] : []).filter((level) => examScopes.includes(level)));

  useEffect(() => {
    const currentUrl = `${location.pathname}${location.search}`;
    if (pendingListingUrlRef.current) {
      if (pendingListingUrlRef.current !== currentUrl) return;
      pendingListingUrlRef.current = null;
    } else {
      skipNextListingSyncRef.current = true;
    }
    const querySearch = searchParams.get("search") || "";
    const categories = readMultiParam(searchParams, "category");
    const streams = readMultiParam(searchParams, "stream", seoSlugFilters.stream ? [seoSlugFilters.stream] : []);
    const groups = readMultiParam(searchParams, "group").map(normalizeCollegeCourseGroup);
    const levels = readMultiParam(searchParams, "level", seoSlugFilters.scope ? [seoSlugFilters.scope] : []);
    setSelectedCategories((prev) => (sameStringList(prev, categories) ? prev : categories));
    setSelectedStreams((prev) => (sameStringList(prev, streams) ? prev : streams));
    setSelectedCourseGroups((prev) => (sameStringList(prev, groups) ? prev : groups));
    const educationLevels = levels.filter((level) => !examScopes.includes(level));
    const scopes = levels.filter((level) => examScopes.includes(level));
    setSelectedLevels((prev) => (sameStringList(prev, educationLevels) ? prev : educationLevels));
    setSelectedScopes((prev) => (sameStringList(prev, scopes) ? prev : scopes));
    setSearch((prev) => (prev === querySearch ? prev : querySearch));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.pathname, location.search]);

  const keepListingQueryCanonical = location.pathname !== "/exams" || listingQueryHasCanonical(location.search);
  const initialDirectorySeo = useRef<{ locationKey: string; robots: string } | null>(null);
  if (!initialDirectorySeo.current && location.pathname === "/exams" && supportedCategoryQuery(location.search) && typeof document !== "undefined") {
    const path = `${location.pathname}${location.search}`;
    const edgeRobots = document.querySelector<HTMLMetaElement>('meta[name="robots"]')?.content;
    const edgeCanonical = document.querySelector<HTMLLinkElement>('link[rel="canonical"]')?.href;
    if (`${window.location.pathname}${window.location.search}` === path
      && document.querySelector("#dc-edge-fallback > main[data-dc-edge-prerender]")
      && edgeCanonical === absoluteCanonical(path)
      && edgeRobots && /^(?:noindex|index)\b/i.test(edgeRobots)) {
      initialDirectorySeo.current = { locationKey: location.key, robots: edgeRobots };
    }
  }

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedSearch(search.trim()), 300);
    return () => window.clearTimeout(timer);
  }, [search]);

  const dbFilters = useMemo(() => {
    const f: Record<string, string | string[] | undefined> = {};
    if (selectedCategories.length > 0) f.listing_category = selectedCategories[0];
    if (selectedScopes.length > 0) f.level = selectedScopes;
    return f;
  }, [selectedCategories, selectedScopes]);

  const { items: exams, totalCount, loadMore, isLoading, isFetchingMore, hasMore, error: examsError } = useInfiniteData({
    table: "exams",
    columns: "id,slug,short_id,name,short_name,full_name,logo,priority,status,category,level,duration,mode,exam_type,language,frequency,application_mode,registration_url,listing_category,exam_streams,course_groups,education_levels",
    queryKey: ["infinite-exams"],
    orderBy: "priority",
    ascending: true,
    nullsFirst: false,
    extraOrders: [
      { column: "name", ascending: true },
    ],
    filters: dbFilters,
    arrayFilters: {
      exam_streams: selectedStreams,
      course_groups: selectedCourseGroups,
      education_levels: selectedLevels,
    },
    search: debouncedSearch || undefined,
    searchFields: ["name", "short_name", "full_name", "slug", "category", "exam_type", "level"],
    includeCount: true,
  });

  const seoLandingMatches = isSeoLandingPath
    && !debouncedSearch
    && selectedCategories.length === 0
    && sameStringList(selectedStreams, seoSlugFilters.stream ? [seoSlugFilters.stream] : [])
    && selectedCourseGroups.length === 0
    && selectedLevels.length === 0
    && sameStringList(selectedScopes, seoSlugFilters.scope ? [seoSlugFilters.scope] : []);

  useEffect(() => {
    if (skipNextListingSyncRef.current) {
      skipNextListingSyncRef.current = false;
      return;
    }
    if (seoLandingMatches) return;
    const params = new URLSearchParams();
    writeMultiParam(params, "category", selectedCategories);
    writeMultiParam(params, "stream", selectedStreams);
    writeMultiParam(params, "group", selectedCourseGroups);
    writeMultiParam(params, "level", [...selectedLevels, ...selectedScopes]);
    if (debouncedSearch) params.set("search", debouncedSearch);
    const newPath = params.toString() ? `/exams?${params.toString()}` : "/exams";
    const currentUrl = `${location.pathname}${location.search}`;
    if (currentUrl !== newPath) {
      pendingListingUrlRef.current = newPath;
      navigate(newPath, { replace: true });
    } else if (pendingListingUrlRef.current === newPath) {
      pendingListingUrlRef.current = null;
    }
  }, [selectedStreams, selectedCategories, selectedCourseGroups, selectedLevels, selectedScopes, debouncedSearch, seoLandingMatches, navigate, location.pathname, location.search]);

  const activeFilters = uniqueValues([...selectedCategories, ...selectedStreams, ...selectedCourseGroups, ...selectedLevels, ...selectedScopes]);

  const filtered = useMemo(() => {
    return exams;
  }, [exams]);

  const heading = useMemo(() => {
    const categoryOnly = selectedCategories.length === 1 && selectedStreams.length === 0
      && selectedCourseGroups.length === 0 && selectedLevels.length === 0 && selectedScopes.length === 0;
    if (categoryOnly && examCategoryHeadings[selectedCategories[0]]) return examCategoryHeadings[selectedCategories[0]];
    return getExamHeading({
      category: selectedCategories[0],
      stream: selectedStreams[0],
      courseGroup: selectedCourseGroups[0],
      level: selectedScopes[0] || selectedLevels[0],
    });
  }, [selectedStreams, selectedCategories, selectedCourseGroups, selectedLevels, selectedScopes]);

  const queryMatchesFilters = selectedCategories.length === 1 && selectedCategories[0] === searchParams.get("category")
    && selectedStreams.length === 0 && selectedCourseGroups.length === 0
    && selectedLevels.length === 0 && selectedScopes.length === 0 && !debouncedSearch;
  const matchingEdgeRobots = initialDirectorySeo.current?.locationKey === location.key
    ? initialDirectorySeo.current.robots : undefined;
  const directoryRobots = location.pathname !== "/exams" || !location.search ? undefined
    : !supportedCategoryQuery(location.search) ? "noindex, follow"
    : matchingEdgeRobots && /^noindex\b/i.test(matchingEdgeRobots) ? matchingEdgeRobots
    : !queryMatchesFilters || isLoading || examsError
      ? matchingEdgeRobots || "noindex, follow"
      : filtered.some((exam: any) => exam.listing_category === selectedCategories[0]) ? undefined : "noindex, follow";
  const canonical = seoLandingMatches ? location.pathname
    : location.pathname === "/exams" && location.search && !keepListingQueryCanonical
      ? "/exams" : `/exams${searchParams.toString() ? `?${searchParams.toString()}` : ""}`;
  useSEO({ title: heading, description: `${heading} - dates, eligibility, syllabus, application steps and previous year papers.`, canonical, robots: directoryRobots });

  const clearAll = () => {
    setSelectedCategories([]); setSelectedStreams([]);
    setSelectedCourseGroups([]); setSelectedLevels([]); setSelectedScopes([]);
    setSearch("");
  };

  const removeFilter = (f: string) => {
    setSelectedCategories(prev => prev.filter(x => x !== f));
    setSelectedStreams(prev => prev.filter(x => x !== f));
    setSelectedCourseGroups(prev => prev.filter(x => x !== f));
    setSelectedLevels(prev => prev.filter(x => x !== f));
    setSelectedScopes(prev => prev.filter(x => x !== f));
  };

  const filterConfigs = [
    { title: "Category of Exams", items: examCategories, selected: selectedCategories, onChange: (v: string[]) => setSelectedCategories(lastSelected(v)), singleSelect: true },
    { title: "Streams of Exams", items: examStreams, selected: selectedStreams, onChange: (v: string[]) => setSelectedStreams(lastSelected(v)), singleSelect: true },
    { title: "Course Groups", items: examCourseGroups, selected: selectedCourseGroups, onChange: (v: string[]) => setSelectedCourseGroups(lastSelected(uniqueValues(v.map(normalizeCollegeCourseGroup)))), singleSelect: true },
    { title: "Level of Exams", items: examLevels, selected: selectedLevels, onChange: (v: string[]) => setSelectedLevels(lastSelected(v)), singleSelect: true },
  ];

  const ITEMS_PER_AD = 6;

  return (
    <div className="min-h-screen bg-background">
      <Navbar />
      <main className="px-3 md:container py-4 md:py-6">
        <PageBreadcrumb items={[{ label: "Exams" }]} />
        <header className="mb-4">
          <h1 className="text-xl md:text-2xl font-bold text-primary mb-1">{heading}</h1>
          <p className="text-sm text-muted-foreground">Complete guide to {totalCount} exams - dates, eligibility, syllabus & preparation tips</p>
        </header>

        <AlsoCheckSection variant="strip" className="mb-4" />

        <div className="flex items-center gap-2 mb-4">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
            <Input value={search} onChange={(e) => setSearch(e.target.value)} onFocus={() => setSearchFocused(true)} onBlur={() => window.setTimeout(() => setSearchFocused(false), 160)} onKeyDown={(e) => {
              if (e.key === "Enter" && search.trim() === debouncedSearch && filtered.length) navigate(`/exams/${filtered[0].slug}`);
            }} placeholder="Search exams (e.g. JEE, NEET, CAT...)" aria-label="Search exams" className="pl-10 rounded-xl h-10" />
            {searchFocused && search.trim().length >= 2 && search.trim() === debouncedSearch && !isLoading && !examsError && filtered.length > 0 && (
              <div className="absolute inset-x-0 top-full z-30 mt-1 overflow-hidden rounded-xl border bg-background shadow-lg">
                {filtered.slice(0, 5).map((exam: any) => (
                  <button key={exam.slug} type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => navigate(`/exams/${exam.slug}`)} className="block w-full px-4 py-2 text-left text-sm hover:bg-muted">
                    <span className="font-medium">{exam.name}</span>{exam.full_name && exam.full_name !== exam.name && <span className="ml-2 text-muted-foreground">{exam.full_name}</span>}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* SEO Quick Links */}
        <div className="mb-4 flex flex-wrap gap-1.5">
          {examSeoRoutes.map(route => (
            <Link key={route.label} to={`/exams?${new URLSearchParams(route.params).toString()}`}
              className="px-2.5 py-1 text-[11px] bg-card border border-border/60 rounded-full text-muted-foreground hover:text-foreground hover:border-primary/40 hover:bg-primary/5 transition-all">
              {route.label}
            </Link>
          ))}
        </div>

        {/* Top Searches - mobile only */}
        <div className="lg:hidden mb-4">
          <p className="text-xs font-semibold text-muted-foreground mb-2">Top Searches</p>
          <div className="flex flex-wrap gap-1.5">
            {topSearches.map(s => (
              <button key={s} onClick={() => setSearch(s)}
                className={`px-3 py-1.5 rounded-full text-xs font-medium border transition-colors ${
                  search === s ? "bg-primary text-primary-foreground border-primary" : "bg-card border-border text-foreground hover:bg-muted"
                }`}>{s}</button>
            ))}
          </div>
        </div>

        {activeFilters.length > 0 && (
          <div className="flex flex-wrap gap-1.5 mb-4">
            {activeFilters.map(f => (
              <Badge key={f} variant="secondary" className="gap-1 pr-1 text-xs">{f}<button onClick={() => removeFilter(f)} className="ml-1"><X className="w-3 h-3" /></button></Badge>
            ))}
            <button onClick={clearAll} className="text-xs text-primary hover:underline">Clear all</button>
          </div>
        )}

        <div className="flex gap-6">
          <aside className="hidden lg:block w-64 shrink-0">
            <div className="sticky top-20 space-y-3 max-h-[calc(100vh-6rem)] overflow-y-auto scrollbar-hide">
              <div className="flex items-center justify-between mb-2">
                <span className="text-sm font-bold text-foreground">Filter By</span>
                {activeFilters.length > 0 && <button onClick={clearAll} className="text-xs text-destructive hover:underline">Reset</button>}
              </div>
              {filterConfigs.map(fc => <FilterSection key={fc.title} {...fc} />)}
              <LeadCaptureForm variant="sidebar" title="Need Exam Guidance?" subtitle="Get free preparation strategy" source="exams_sidebar" />
              <DynamicAdBanner variant="vertical" position="sidebar" page="exams" />
            </div>
          </aside>

          <div className="flex-1 min-w-0">
            <div className="grid min-h-[640px] content-start sm:grid-cols-2 xl:grid-cols-3 gap-3 content-visibility-auto">
              {isLoading ? (
                Array.from({ length: 6 }).map((_, i) => <ExamCardSkeleton key={i} />)
              ) : (
                filtered.map((exam: any, i: number) => (
                  <Fragment key={exam.slug}>
                    <ExamCard exam={exam} index={Math.min(i, 5)} />
                    {(i + 1) % ITEMS_PER_AD === 0 && i < filtered.length - 1 && (
                      <InlineAdSlot page="exams" index={Math.floor(i / ITEMS_PER_AD)} source={`exams_inline_${i}`} />
                    )}
                  </Fragment>
                ))
              )}
            </div>

            {hasMore && <button type="button" className="mx-auto my-4 block rounded-lg border px-4 py-2" disabled={isFetchingMore} onClick={() => void loadMore()}>Show more exams</button>}
            {examsError && <p className="text-center text-sm text-destructive py-5">Exams could not be loaded. Please retry.</p>}
            {!isLoading && !examsError && filtered.length === 0 && <p className="text-center text-sm text-muted-foreground py-8">No exams match these filters.</p>}
            {isFetchingMore && (
              <div className="flex justify-center py-6"><Loader2 className="w-6 h-6 animate-spin text-primary" /></div>
            )}
            {!hasMore && filtered.length > 0 && (
              <p className="text-center text-sm text-muted-foreground py-4">You've seen all exams</p>
            )}

            {/* Empty state intentionally renders blank grid */}
            <div className="mt-6">
              <LeadCaptureForm variant="banner" title="📝 Need help preparing? Get expert guidance for free!" subtitle="Our counselors help you plan the perfect exam strategy" source="exams_bottom_banner" />
            </div>
          </div>
        </div>
      </main>
      <Footer />

      <MobileBottomFilter activeCount={activeFilters.length} onOpen={() => setFilterOpen(true)} />
      <MobileFilterSheet filters={filterConfigs} activeCount={activeFilters.length} onClearAll={clearAll} open={filterOpen} onOpenChange={setFilterOpen} />
    </div>
  );
}

function FilterSection({ title, items, selected, onChange, singleSelect }: { title: string; items: string[]; selected: string[]; onChange: (v: string[]) => void; singleSelect?: boolean }) {
  const [expanded, setExpanded] = useState(true);
  const [showAll, setShowAll] = useState(false);
  const displayItems = showAll ? items : items.slice(0, 4);

  const toggle = (item: string) => {
    if (singleSelect) onChange(selected.includes(item) ? [] : [item]);
    else onChange(selected.includes(item) ? selected.filter(x => x !== item) : [...selected, item]);
  };

  return (
    <div className="bg-card rounded-xl border border-border p-3">
      <button onClick={() => setExpanded(!expanded)} className="flex items-center justify-between w-full text-sm font-semibold text-foreground">
        {title}
        {selected.length > 0 && <Badge variant="secondary" className="text-[10px] ml-2 px-1.5">{selected.length}</Badge>}
        <span className="ml-auto">{expanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}</span>
      </button>
      {expanded && (
        <div className="mt-2 space-y-1.5">
          {displayItems.map(item => (
            <label key={item} className="flex items-center gap-2 text-sm cursor-pointer hover:bg-muted rounded px-1 py-0.5">
              <Checkbox checked={selected.includes(item)} onCheckedChange={() => toggle(item)} className="w-4 h-4" />
              <span className="text-xs">{item}</span>
            </label>
          ))}
          {items.length > 4 && (
            <button onClick={() => setShowAll(!showAll)} className="text-xs text-primary hover:underline mt-1">
              {showAll ? "Show less" : `+ ${items.length - 4} more`}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
