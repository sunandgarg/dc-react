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
import { CourseCard } from "@/components/CourseCard";
import { CourseCardSkeleton } from "@/components/SkeletonCards";
import { AlsoCheckSection } from "@/components/AlsoCheckSection";
import { InlineAdSlot } from "@/components/InlineAdSlot";
import { MobileFilterSheet } from "@/components/MobileFilterSheet";
import { MobileBottomFilter } from "@/components/MobileBottomFilter";
import { useInfiniteData } from "@/hooks/useInfiniteData";
import { getCourseHeading, courseSeoRoutes } from "@/lib/seoSlugs";
import { useSEO } from "@/hooks/useSEO";
import { parseCourseSlug } from "@/lib/seoSlugRoutes";
import { absoluteCanonical } from "@/lib/constant";
import { getCourseGroupSearchTerms, lastSelected, normalizeCourseGroup, readMultiParam, resolveFacetCategories, sameStringList, uniqueValues, writeMultiParam } from "@/lib/listingFilters";
import { useSearchParams, Link, useLocation, useNavigate } from "react-router-dom";
import {
  courseStreams, courseCourseGroups, courseSpecializations,
  courseModes, courseDurations, courseLevels,
} from "@/data/indianLocations";

const topSearches = ["B.Tech", "MBA", "MBBS", "B.Sc", "BBA", "MCA", "B.Com", "LLB"];
const courseListingQueryKeys = new Set(["stream", "group", "specialization", "mode", "duration"]);

function supportedStreamQuery(search: string) {
  const entries = [...new URLSearchParams(search).entries()];
  return entries.length === 1 && entries[0][0] === "stream" && courseStreams.includes(entries[0][1]);
}

function listingQueryHasCanonical(search: string) {
  const entries = [...new URLSearchParams(search).entries()];
  return entries.length > 0 && entries.every(([key, value]) => courseListingQueryKeys.has(key) && Boolean(value.trim()));
}

export default function AllCourses() {
  const [searchParams] = useSearchParams();
  const location = useLocation();
  const navigate = useNavigate();
  const pendingListingUrlRef = useRef<string | null>(null);
  const skipNextListingSyncRef = useRef(false);
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [filterOpen, setFilterOpen] = useState(false);

  const seoSlugFilters = useMemo(() => {
    const pathParts = location.pathname.split("/");
    if (pathParts.length >= 3 && pathParts[2]?.startsWith("top-")) {
      return parseCourseSlug(pathParts.slice(2).join("-"));
    }
    return {};
  }, [location.pathname]);
  const isSeoLandingPath = /^\/courses\/top-[^/]+$/.test(location.pathname) && !location.search;

  const [selectedStreams, setSelectedStreams] = useState<string[]>(() => {
    return readMultiParam(searchParams, "stream", seoSlugFilters.stream ? [seoSlugFilters.stream] : []);
  });
  const [selectedCourseGroups, setSelectedCourseGroups] = useState<string[]>(() => {
    return readMultiParam(searchParams, "group", seoSlugFilters.group ? [normalizeCourseGroup(seoSlugFilters.group)] : []).map(normalizeCourseGroup);
  });
  const [selectedSpecializations, setSelectedSpecializations] = useState<string[]>(() => readMultiParam(searchParams, "specialization"));
  const [selectedLevels, setSelectedLevels] = useState<string[]>(() => readMultiParam(searchParams, "level"));
  const [selectedModes, setSelectedModes] = useState<string[]>(() => readMultiParam(searchParams, "mode", seoSlugFilters.mode ? [seoSlugFilters.mode] : []));
  const [selectedDurations, setSelectedDurations] = useState<string[]>(() => readMultiParam(searchParams, "duration"));

  // Hydrate from URL whenever it changes
  useEffect(() => {
    const currentUrl = `${location.pathname}${location.search}`;
    if (pendingListingUrlRef.current) {
      if (pendingListingUrlRef.current !== currentUrl) return;
      pendingListingUrlRef.current = null;
    } else {
      skipNextListingSyncRef.current = true;
    }
    const streams = readMultiParam(searchParams, "stream", seoSlugFilters.stream ? [seoSlugFilters.stream] : []);
    const groups = readMultiParam(searchParams, "group", seoSlugFilters.group ? [normalizeCourseGroup(seoSlugFilters.group)] : []).map(normalizeCourseGroup);
    const modes = readMultiParam(searchParams, "mode", seoSlugFilters.mode ? [seoSlugFilters.mode] : []);
    const levels = readMultiParam(searchParams, "level");
    const specializations = readMultiParam(searchParams, "specialization");
    const durations = readMultiParam(searchParams, "duration");
    setSelectedStreams((prev) => (sameStringList(prev, streams) ? prev : streams));
    setSelectedCourseGroups((prev) => (sameStringList(prev, groups) ? prev : groups));
    setSelectedModes((prev) => (sameStringList(prev, modes) ? prev : modes));
    setSelectedLevels((prev) => (sameStringList(prev, levels) ? prev : levels));
    setSelectedSpecializations((prev) => (sameStringList(prev, specializations) ? prev : specializations));
    setSelectedDurations((prev) => (sameStringList(prev, durations) ? prev : durations));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.pathname, location.search]);

  const keepListingQueryCanonical = location.pathname !== "/courses" || listingQueryHasCanonical(location.search);
  // A direct visit can carry a record-aware edge noindex. Keep that decision
  // while the client request loads, and never upgrade a zero-result response.
  const initialDirectorySeo = useRef<{ locationKey: string; robots: string } | null>(null);
  if (!initialDirectorySeo.current && location.pathname === "/courses" && supportedStreamQuery(location.search) && typeof document !== "undefined") {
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
    const categories = resolveFacetCategories(selectedStreams, selectedCourseGroups);
    if (categories.length > 0) f.category = categories.length === 1 ? categories[0] : categories;
    if (selectedModes.length > 0) {
      const modes = uniqueValues(selectedModes.flatMap((mode) => mode === "Full Time" ? ["Full Time", "Full-Time"] : mode === "Part Time" ? ["Part Time", "Part-Time"] : [mode]));
      f.mode = modes.length === 1 ? modes[0] : modes;
    }
    if (selectedLevels.length > 0) f.level = selectedLevels.length === 1 ? selectedLevels[0] : selectedLevels;
    if (selectedDurations.length > 0) f.duration = selectedDurations.length === 1 ? selectedDurations[0] : selectedDurations;
    return f;
  }, [selectedStreams, selectedCourseGroups, selectedModes, selectedLevels, selectedDurations]);

  const courseGroupSearch = useMemo(() => getCourseGroupSearchTerms(selectedCourseGroups), [selectedCourseGroups]);

  const { items: courses, loadMore, isLoading, isFetchingMore, hasMore, error: coursesError } = useInfiniteData({
    table: "courses",
    columns: "id,slug,short_id,name,full_name,category,mode,level,specializations,duration,growth,avg_salary,image,priority",
    queryKey: ["infinite-courses"],
    orderBy: "priority",
    ascending: true,
    nullsFirst: false,
    extraOrders: [
      { column: "name", ascending: true },
    ],
    filters: dbFilters,
    arrayFilters: { specializations: selectedSpecializations },
    search: debouncedSearch || undefined,
    searchGroups: courseGroupSearch.length > 0 ? [{ terms: courseGroupSearch, fields: ["name", "full_name", "category", "level", "description"] }] : [],
    searchFields: ["name", "full_name", "category", "mode", "level"],
  });

  const seoLandingMatches = isSeoLandingPath
    && sameStringList(selectedStreams, seoSlugFilters.stream ? [seoSlugFilters.stream] : [])
    && sameStringList(selectedCourseGroups, seoSlugFilters.group ? [normalizeCourseGroup(seoSlugFilters.group)] : [])
    && sameStringList(selectedModes, seoSlugFilters.mode ? [seoSlugFilters.mode] : [])
    && selectedLevels.length === 0
    && selectedSpecializations.length === 0
    && selectedDurations.length === 0;

  useEffect(() => {
    if (skipNextListingSyncRef.current) {
      skipNextListingSyncRef.current = false;
      return;
    }
    if (seoLandingMatches) return;
    const params = new URLSearchParams();
    writeMultiParam(params, "stream", selectedStreams);
    writeMultiParam(params, "group", selectedCourseGroups);
    writeMultiParam(params, "specialization", selectedSpecializations);
    writeMultiParam(params, "mode", selectedModes);
    writeMultiParam(params, "level", selectedLevels);
    writeMultiParam(params, "duration", selectedDurations);
    const newPath = params.toString() ? `/courses?${params.toString()}` : "/courses";
    const currentUrl = `${location.pathname}${location.search}`;
    if (currentUrl !== newPath) {
      pendingListingUrlRef.current = newPath;
      navigate(newPath, { replace: true });
    } else if (pendingListingUrlRef.current === newPath) {
      pendingListingUrlRef.current = null;
    }
  }, [selectedStreams, selectedCourseGroups, selectedSpecializations, selectedModes, selectedLevels, selectedDurations, seoLandingMatches, navigate, location.pathname, location.search]);

  const activeFilters = uniqueValues([...selectedStreams, ...selectedCourseGroups, ...selectedSpecializations, ...selectedLevels, ...selectedModes, ...selectedDurations]);

  const filtered = useMemo(() => courses, [courses]);

  const baseHeading = useMemo(() => getCourseHeading({
    courseGroup: selectedCourseGroups[0],
    stream: selectedStreams[0],
    mode: selectedModes[0],
    duration: selectedDurations[0],
  }), [selectedStreams, selectedCourseGroups, selectedModes, selectedDurations]);
  const heading = selectedLevels[0] ? `${selectedLevels[0]} ${baseHeading}` : baseHeading;

  const queryMatchesFilters = selectedStreams.length === 1 && selectedStreams[0] === searchParams.get("stream")
    && selectedCourseGroups.length === 0 && selectedSpecializations.length === 0
    && selectedLevels.length === 0 && selectedModes.length === 0 && selectedDurations.length === 0;
  const matchingEdgeRobots = initialDirectorySeo.current?.locationKey === location.key
    ? initialDirectorySeo.current.robots : undefined;
  const directoryRobots = location.pathname !== "/courses" || !location.search ? undefined
    : !supportedStreamQuery(location.search) ? "noindex, follow"
    : matchingEdgeRobots && /^noindex\b/i.test(matchingEdgeRobots) ? matchingEdgeRobots
    : !queryMatchesFilters || isLoading || coursesError
      ? matchingEdgeRobots || "noindex, follow"
      : filtered.some((course: any) => course.category === selectedStreams[0]) ? undefined : "noindex, follow";
  const canonical = seoLandingMatches ? location.pathname
    : location.pathname === "/courses" && location.search && !keepListingQueryCanonical
      ? "/courses" : `/courses${searchParams.toString() ? `?${searchParams.toString()}` : ""}`;
  useSEO({ title: heading, description: `Browse ${heading.toLowerCase()} - eligibility, duration, fees, top colleges and career options.`, canonical, robots: directoryRobots });

  const clearAll = () => {
    setSelectedStreams([]); setSelectedCourseGroups([]);
    setSelectedSpecializations([]); setSelectedLevels([]); setSelectedModes([]); setSelectedDurations([]);
  };

  const removeFilter = (f: string) => {
    setSelectedStreams(prev => prev.filter(x => x !== f));
    setSelectedCourseGroups(prev => prev.filter(x => x !== f));
    setSelectedSpecializations(prev => prev.filter(x => x !== f));
    setSelectedLevels(prev => prev.filter(x => x !== f));
    setSelectedModes(prev => prev.filter(x => x !== f));
    setSelectedDurations(prev => prev.filter(x => x !== f));
  };

  const filterConfigs = [
    { title: "Streams", items: courseStreams, selected: selectedStreams, onChange: (v: string[]) => setSelectedStreams(lastSelected(v)), singleSelect: true },
    { title: "Course Groups", items: courseCourseGroups, selected: selectedCourseGroups, onChange: (v: string[]) => setSelectedCourseGroups(lastSelected(uniqueValues(v.map(normalizeCourseGroup)))), singleSelect: true },
    { title: "Specializations", items: courseSpecializations, selected: selectedSpecializations, onChange: setSelectedSpecializations },
    { title: "Course Level", items: courseLevels, selected: selectedLevels, onChange: (v: string[]) => setSelectedLevels(lastSelected(v)), singleSelect: true },
    { title: "Course Modes", items: courseModes, selected: selectedModes, onChange: setSelectedModes },
    { title: "Duration", items: courseDurations, selected: selectedDurations, onChange: setSelectedDurations },
  ];

  const ITEMS_PER_AD = 6;

  return (
    <div className="min-h-screen bg-background">
      <Navbar />
      <main className="px-3 md:container py-4 md:py-6">
        <PageBreadcrumb items={[{ label: "Courses" }]} />
        <header className="mb-4">
          <h1 className="text-xl md:text-2xl font-bold text-primary mb-1">{heading}</h1>
          <p className="text-sm text-muted-foreground">Explore courses - compare eligibility, fees, career prospects & top colleges</p>
        </header>

        <AlsoCheckSection variant="strip" className="mb-4" />

        <div className="flex items-center gap-2 mb-4">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
            <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search courses (e.g. B.Tech, MBA, MBBS...)" className="pl-10 rounded-xl h-10" />
          </div>
        </div>

        {/* SEO Quick Links */}
        <div className="mb-4 flex flex-wrap gap-1.5">
          {courseSeoRoutes.slice(0, 6).map(route => (
            <Link key={route.label} to={`/courses?${new URLSearchParams(route.params).toString()}`}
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
                <span className="text-sm font-bold text-foreground">Filter by</span>
                {activeFilters.length > 0 && <button onClick={clearAll} className="text-xs text-destructive hover:underline">Reset all</button>}
              </div>
              {filterConfigs.map(fc => <FilterSection key={fc.title} {...fc} />)}
              <LeadCaptureForm variant="sidebar" title="Confused About Courses?" subtitle="Get free career counseling" source="courses_sidebar" />
              <DynamicAdBanner variant="vertical" position="sidebar" page="courses" />
            </div>
          </aside>

          <div className="flex-1 min-w-0">
            <div className="grid min-h-[640px] content-start sm:grid-cols-2 xl:grid-cols-3 gap-3 content-visibility-auto">
              {isLoading ? (
                Array.from({ length: 6 }).map((_, i) => <CourseCardSkeleton key={i} />)
              ) : (
                filtered.map((course: any, i: number) => (
                  <Fragment key={course.slug}>
                    <CourseCard course={course} index={Math.min(i, 5)} />
                    {(i + 1) % ITEMS_PER_AD === 0 && i < filtered.length - 1 && (
                      <InlineAdSlot page="courses" index={Math.floor(i / ITEMS_PER_AD)} source={`courses_inline_${i}`} />
                    )}
                  </Fragment>
                ))
              )}
            </div>

            {hasMore && <button type="button" className="mx-auto my-4 block rounded-lg border px-4 py-2" disabled={isFetchingMore} onClick={() => void loadMore()}>Show more courses</button>}
            {coursesError && <p className="text-center text-sm text-destructive py-5">Courses could not be loaded. Please retry.</p>}
            {!isLoading && !coursesError && filtered.length === 0 && <p className="text-center text-sm text-muted-foreground py-8">No courses match these filters.</p>}
            {isFetchingMore && (
              <div className="flex justify-center py-6"><Loader2 className="w-6 h-6 animate-spin text-primary" /></div>
            )}
            {!hasMore && filtered.length > 0 && (
              <p className="text-center text-sm text-muted-foreground py-4">You've seen all courses</p>
            )}

            {/* Empty state intentionally renders blank grid */}
            <div className="mt-6">
              <LeadCaptureForm variant="banner" title="📚 Not sure which course is right? Talk to an expert!" subtitle="Our counselors analyze your interests, scores & goals" source="courses_bottom_banner" />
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
  const [filterSearch, setFilterSearch] = useState("");
  const filteredItems = filterSearch ? items.filter(i => i.toLowerCase().includes(filterSearch.toLowerCase())) : items;
  const displayItems = showAll ? filteredItems : filteredItems.slice(0, 4);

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
        <div className="mt-2">
          {items.length > 10 && <Input value={filterSearch} onChange={e => setFilterSearch(e.target.value)} placeholder={`Search ${title.toLowerCase()}...`} className="h-8 text-xs mb-2 rounded-lg" />}
          <div className="space-y-1.5 max-h-48 overflow-y-auto">
            {displayItems.map(item => (
              <label key={item} className="flex items-center gap-2 text-sm cursor-pointer hover:bg-muted rounded px-1 py-0.5">
                <Checkbox checked={selected.includes(item)} onCheckedChange={() => toggle(item)} className="w-4 h-4" />
                <span className="text-xs">{item}</span>
              </label>
            ))}
          </div>
          {filteredItems.length > 4 && !filterSearch && (
            <button onClick={() => setShowAll(!showAll)} className="text-xs text-primary hover:underline mt-1">
              {showAll ? "Show less" : `+ ${filteredItems.length - 4} more`}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
