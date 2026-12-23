import { useState, useMemo, useEffect, useRef } from "react";
import { Search, X } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Navbar } from "@/components/Navbar";
import { Footer } from "@/components/Footer";
import { AlsoCheckSection } from "@/components/AlsoCheckSection";
import { PageBreadcrumb } from "@/components/PageBreadcrumb";
import { LeadCaptureForm } from "@/components/LeadCaptureForm";
import { DynamicAdBanner } from "@/components/DynamicAdBanner";
import { CollegeCardSkeleton } from "@/components/SkeletonCards";
import { CollegeCard } from "@/components/CollegeCard";
import { MobileFilterSheet } from "@/components/MobileFilterSheet";
import { MobileBottomFilter } from "@/components/MobileBottomFilter";
import { FilterAccordionGroup } from "@/components/FilterAccordion";
import { useCollegeDirectory } from "@/hooks/useCollegeDirectory";
import { getCollegeHeading, collegeSeoRoutes } from "@/lib/seoSlugs";
import { useSEO } from "@/hooks/useSEO";
import { parseCollegeSlug } from "@/lib/seoSlugRoutes";
import { useCanonical } from "@/hooks/useCanonical";
import { absoluteCanonical } from "@/lib/constant";
import {
  getCourseGroupSearchTerms,
  lastSelected,
  normalizeCollegeCourseGroup,
  readMultiParam,
  resolveFacetCategories,
  sameStringList,
  uniqueValues,
  writeMultiParam,
} from "@/lib/listingFilters";
import {
  collegeStreams, collegeTypes,
  collegeFeeRanges, collegeCourseGroups, collegeExams,
} from "@/data/indianLocations";
import { useStatesAndCities } from "@/hooks/useLocations";
import { Link, useSearchParams, useLocation, useNavigate } from "react-router-dom";
import { ChevronDown, ChevronUp } from "lucide-react";

const collegeApprovals = ["AICTE", "UGC", "NAAC", "MCI", "BCI", "AACSB"] as const;
const collegeNaacGrades = ["A++", "A+", "A", "B++", "B+"] as const;
const collegeListingQueryKeys = new Set(["stream", "group", "type", "approval", "naac", "fee", "exam", "state", "city"]);
const locationQueryValue = /^[A-Za-z][A-Za-z .&'-]{0,79}$/;

function supportedLocationQuery(search: string) {
  const entries = [...new URLSearchParams(search).entries()];
  return entries.length >= 1 && entries.length <= 2
    && new Set(entries.map(([key]) => key)).size === entries.length
    && entries.every(([key, value]) => (key === "state" || key === "city") && value === value.trim() && locationQueryValue.test(value));
}

function listingQueryHasCanonical(search: string) {
  const entries = [...new URLSearchParams(search).entries()];
  return entries.length > 0 && entries.every(([key, value]) => collegeListingQueryKeys.has(key) && Boolean(value.trim()));
}

function feeBoundsInLakhs(value: unknown) {
  const text = String(value ?? "");
  const fallbackUnit = /crore|\bcr\b/i.test(text) ? "crore" : /lakh|lac/i.test(text) ? "lakh" : "";
  const amounts = Array.from(text.matchAll(/(\d[\d,]*(?:\.\d+)?)\s*(crore|cr|lakh|lakhs|lac|lacs)?/gi))
    .map((match) => {
      const amount = Number(match[1].replace(/,/g, ""));
      const unit = (match[2] || fallbackUnit).toLowerCase();
      if (!Number.isFinite(amount)) return Number.NaN;
      if (unit === "crore" || unit === "cr") return amount * 100;
      if (unit.startsWith("la")) return amount;
      return amount >= 1_000 ? amount / 100_000 : amount;
    })
    .filter(Number.isFinite);
  return amounts.length ? { min: Math.min(...amounts), max: Math.max(...amounts) } : null;
}

function feeRangeMatches(value: unknown, range: string) {
  const bounds = feeBoundsInLakhs(value);
  if (!bounds) return false;
  if (range === "Less than 1 Lakh") return bounds.min < 1;
  if (range === "Above 25 Lakh") return bounds.max > 25;
  const [low, high] = range.match(/[0-9]+/g)?.map(Number) ?? [];
  return Number.isFinite(low) && Number.isFinite(high) && bounds.max >= low && bounds.min <= high;
}

/**
 * AllColleges - College listing page with:
 * - SEO-optimized dynamic headings based on active filters
 * - Explicit lightweight pagination (24 items per batch)
 * - Sidebar filters with search, checkboxes, and mobile sheet
 * - Featured college priority ordering
 */
export default function AllColleges() {
  const [searchParams] = useSearchParams();
  const location = useLocation();
  const navigate = useNavigate();
  const pendingListingUrlRef = useRef<string | null>(null);
  const skipNextListingSyncRef = useRef(false);
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [filterOpen, setFilterOpen] = useState(false);

  // Parse SEO slug from URL like /colleges/top-btech-colleges-in-delhi
  const seoSlugFilters = useMemo(() => {
    const pathParts = location.pathname.split("/");
    if (pathParts.length >= 3 && pathParts[2]?.startsWith("top-")) {
      return parseCollegeSlug(pathParts.slice(2).join("-"));
    }
    return {};
  }, [location.pathname]);
  const isSeoLandingPath = /^\/colleges\/top-[^/]+$/.test(location.pathname) && !location.search;

  const [selectedStreams, setSelectedStreams] = useState<string[]>(() => {
    return readMultiParam(searchParams, "stream", seoSlugFilters.stream ? [seoSlugFilters.stream] : []);
  });
  const [selectedState, setSelectedState] = useState(() => searchParams.get("state") || seoSlugFilters.state || "");
  const [selectedCity, setSelectedCity] = useState(() => searchParams.get("city") || seoSlugFilters.city || "");
  const [selectedTypes, setSelectedTypes] = useState<string[]>(() => readMultiParam(searchParams, "type", seoSlugFilters.type ? [seoSlugFilters.type] : []));
  const [selectedApprovals, setSelectedApprovals] = useState<string[]>(() => readMultiParam(searchParams, "approval"));
  const [selectedNaac, setSelectedNaac] = useState<string[]>(() => readMultiParam(searchParams, "naac"));
  const [selectedCourseGroups, setSelectedCourseGroups] = useState<string[]>(() => {
    return readMultiParam(searchParams, "group", seoSlugFilters.group ? [normalizeCollegeCourseGroup(seoSlugFilters.group)] : []).map(normalizeCollegeCourseGroup);
  });
  const [selectedFeeRanges, setSelectedFeeRanges] = useState<string[]>(() => readMultiParam(searchParams, "fee"));
  const [selectedExams, setSelectedExams] = useState<string[]>(() => {
    return readMultiParam(searchParams, "exam");
  });
  const showPartnerOnly = searchParams.get("partner") === "true";

  // Hydrate filters from URL/SEO slug whenever the URL changes
  // (so "MSc in Mumbai" → "BSc in Bangalore" navigation reapplies filters)
  useEffect(() => {
    const currentUrl = `${location.pathname}${location.search}`;
    if (pendingListingUrlRef.current) {
      if (pendingListingUrlRef.current !== currentUrl) return;
      pendingListingUrlRef.current = null;
    } else {
      skipNextListingSyncRef.current = true;
    }
    const stream = readMultiParam(searchParams, "stream", seoSlugFilters.stream ? [seoSlugFilters.stream] : []);
    const group = readMultiParam(searchParams, "group", seoSlugFilters.group ? [normalizeCollegeCourseGroup(seoSlugFilters.group)] : []).map(normalizeCollegeCourseGroup);
    const st = searchParams.get("state") || seoSlugFilters.state || "";
    const ci = searchParams.get("city") || seoSlugFilters.city || "";
    const ty = readMultiParam(searchParams, "type", seoSlugFilters.type ? [seoSlugFilters.type] : []);
    const ex = readMultiParam(searchParams, "exam");
    const approvals = readMultiParam(searchParams, "approval");
    const naac = readMultiParam(searchParams, "naac");
    const fees = readMultiParam(searchParams, "fee");
    setSelectedStreams((prev) => (sameStringList(prev, stream) ? prev : stream));
    setSelectedCourseGroups((prev) => (sameStringList(prev, group) ? prev : group));
    setSelectedState((prev) => (prev === st ? prev : st));
    setSelectedCity((prev) => (prev === ci ? prev : ci));
    setSelectedTypes((prev) => (sameStringList(prev, ty) ? prev : ty));
    setSelectedApprovals((prev) => (sameStringList(prev, approvals) ? prev : approvals));
    setSelectedNaac((prev) => (sameStringList(prev, naac) ? prev : naac));
    setSelectedFeeRanges((prev) => (sameStringList(prev, fees) ? prev : fees));
    setSelectedExams((prev) => (sameStringList(prev, ex) ? prev : ex));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.pathname, location.search]);
  const { data: locations } = useStatesAndCities();

  const keepListingQueryCanonical = location.pathname !== "/colleges" || listingQueryHasCanonical(location.search);
  useCanonical(undefined, keepListingQueryCanonical);
  // Direct visits already have a record-aware edge directive. Keep it while
  // the smaller client directory request loads; never upgrade edge noindex.
  const initialDirectorySeo = useRef<{ locationKey: string; robots: string } | null>(null);
  if (!initialDirectorySeo.current && location.pathname === "/colleges" && supportedLocationQuery(location.search) && typeof document !== "undefined") {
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

  const serverCategories = useMemo(
    () => resolveFacetCategories(selectedStreams, selectedCourseGroups),
    [selectedStreams, selectedCourseGroups],
  );
  const directoryFilters = useMemo(() => ({
    search: debouncedSearch,
    categories: serverCategories,
    state: selectedState,
    city: selectedCity,
    types: selectedTypes,
    approvals: selectedApprovals,
    naacGrades: selectedNaac,
    partnerOnly: showPartnerOnly,
  }), [debouncedSearch, serverCategories, selectedState, selectedCity, selectedTypes, selectedApprovals, selectedNaac, showPartnerOnly]);
  const {
    data: directoryPages,
    isLoading,
    isFetchingNextPage,
    hasNextPage,
    fetchNextPage,
    error: directoryError,
  } = useCollegeDirectory(directoryFilters);
  const colleges = useMemo(
    () => directoryPages?.pages.flatMap((page) => page) ?? [],
    [directoryPages],
  );

  const seoLandingMatches = isSeoLandingPath
    && sameStringList(selectedStreams, seoSlugFilters.stream ? [seoSlugFilters.stream] : [])
    && sameStringList(selectedCourseGroups, seoSlugFilters.group ? [normalizeCollegeCourseGroup(seoSlugFilters.group)] : [])
    && selectedState === (seoSlugFilters.state || "")
    && selectedCity === (seoSlugFilters.city || "")
    && sameStringList(selectedTypes, seoSlugFilters.type ? [seoSlugFilters.type] : [])
    && selectedApprovals.length === 0
    && selectedNaac.length === 0
    && selectedFeeRanges.length === 0
    && selectedExams.length === 0
    && !showPartnerOnly;

  // Keep every filter in the URL. This is intentionally lossless: converting
  // arbitrary values to a limited SEO slug used to clear unsupported filters.
  useEffect(() => {
    if (skipNextListingSyncRef.current) {
      skipNextListingSyncRef.current = false;
      return;
    }
    if (seoLandingMatches) return;
    const params = new URLSearchParams();
    writeMultiParam(params, "stream", selectedStreams);
    writeMultiParam(params, "group", selectedCourseGroups);
    writeMultiParam(params, "type", selectedTypes);
    writeMultiParam(params, "approval", selectedApprovals);
    writeMultiParam(params, "naac", selectedNaac);
    writeMultiParam(params, "fee", selectedFeeRanges);
    writeMultiParam(params, "exam", selectedExams);
    if (showPartnerOnly) params.set("partner", "true");
    if (selectedState) params.set("state", selectedState);
    if (selectedCity) params.set("city", selectedCity);
    const newPath = params.toString() ? `/colleges?${params.toString()}` : "/colleges";
    const currentUrl = `${location.pathname}${location.search}`;
    if (currentUrl !== newPath) {
      pendingListingUrlRef.current = newPath;
      navigate(newPath, { replace: true });
    } else if (pendingListingUrlRef.current === newPath) {
      pendingListingUrlRef.current = null;
    }
  }, [selectedStreams, selectedCourseGroups, selectedState, selectedCity, selectedTypes, selectedApprovals, selectedNaac, selectedFeeRanges, selectedExams, showPartnerOnly, seoLandingMatches, navigate, location.pathname, location.search]);

  const activeFilters = uniqueValues([
    ...(showPartnerOnly ? ["Partner colleges"] : []),
    ...selectedStreams, ...selectedTypes, ...selectedApprovals,
    ...selectedNaac, ...selectedCourseGroups, ...selectedFeeRanges,
    ...selectedExams,
    ...(selectedState ? [selectedState] : []),
    ...(selectedCity ? [selectedCity] : []),
  ]);

  const cities = selectedState ? (locations?.citiesByState[selectedState] || []) : [];

  // Exact filters/search are applied by the Node/MySQL API before each 50-card page is
  // transferred. Course/exam synonyms remain a cheap final client-side pass.
  const filtered = useMemo(() => {
    const query = debouncedSearch.toLowerCase();
    const categories = resolveFacetCategories(selectedStreams, selectedCourseGroups);
    const courseTerms = getCourseGroupSearchTerms(selectedCourseGroups).map((term) => term.toLowerCase());
    return colleges.filter((c: any) => {
      const text = [c.name, c.short_name, c.city, c.state, c.location, c.category, ...(c.tags || [])].filter(Boolean).join(" ").toLowerCase();
      const matchSearch = !query || text.includes(query);
      const matchCategory = !categories.length || categories.includes(c.category);
      const matchCourse = !courseTerms.length || courseTerms.some((term) => text.includes(term));
      const matchState = !selectedState || c.state === selectedState;
      const matchCity = !selectedCity || c.city === selectedCity;
      const matchType = !selectedTypes.length || selectedTypes.includes(c.type);
      const matchApproval = selectedApprovals.length === 0 || selectedApprovals.some(a => c.approvals?.includes(a));
      const matchNaac = selectedNaac.length === 0 || selectedNaac.includes(c.naac_grade);
      const matchFee = selectedFeeRanges.length === 0 || selectedFeeRanges.some((range) => feeRangeMatches(c.fees, range));
      const matchExam = !selectedExams.length || selectedExams.some((exam) => text.includes(exam.toLowerCase()));
      const matchPartner = !showPartnerOnly || c.is_partner === true;
      return matchSearch && matchCategory && matchCourse && matchState && matchCity && matchType && matchApproval && matchNaac && matchFee && matchExam && matchPartner;
    });
  }, [colleges, debouncedSearch, selectedStreams, selectedCourseGroups, selectedState, selectedCity, selectedTypes, selectedApprovals, selectedNaac, selectedFeeRanges, selectedExams, showPartnerOnly]);

  // SEO-optimized heading
  const heading = useMemo(() => getCollegeHeading({
    courseGroup: selectedCourseGroups[0],
    stream: selectedStreams[0],
    state: selectedState,
    city: selectedCity,
    type: selectedTypes[0],
    exam: selectedExams[0],
    approval: selectedApprovals[0],
  }), [selectedStreams, selectedCourseGroups, selectedState, selectedCity, selectedTypes, selectedExams, selectedApprovals]);

  const queryMatchesFilters = selectedState === (searchParams.get("state") || "")
    && selectedCity === (searchParams.get("city") || "")
    && selectedStreams.length === 0 && selectedTypes.length === 0
    && selectedApprovals.length === 0 && selectedNaac.length === 0
    && selectedCourseGroups.length === 0 && selectedFeeRanges.length === 0
    && selectedExams.length === 0 && !showPartnerOnly;
  const matchingEdgeRobots = initialDirectorySeo.current?.locationKey === location.key
    ? initialDirectorySeo.current.robots : undefined;
  const directoryRobots = location.pathname !== "/colleges" || !location.search ? undefined
    : !supportedLocationQuery(location.search) ? "noindex, follow"
    : matchingEdgeRobots && /^noindex\b/i.test(matchingEdgeRobots) ? matchingEdgeRobots
    : !queryMatchesFilters || isLoading || !directoryPages || directoryError
      ? matchingEdgeRobots || "noindex, follow"
      : filtered.length > 0 ? undefined : "noindex, follow";
  const canonical = seoLandingMatches ? location.pathname
    : location.pathname === "/colleges" && location.search && !keepListingQueryCanonical
      ? "/colleges" : `/colleges${searchParams.toString() ? `?${searchParams.toString()}` : ""}`;
  useSEO({ title: heading, description: `Explore ${heading.toLowerCase()} - compare fees, placements, NAAC ratings and admissions.`, canonical, robots: directoryRobots });

  const clearAll = () => {
    setSelectedStreams([]); setSelectedState(""); setSelectedCity("");
    setSelectedTypes([]); setSelectedApprovals([]); setSelectedNaac([]);
    setSelectedCourseGroups([]); setSelectedFeeRanges([]); setSelectedExams([]);
    if (showPartnerOnly) {
      pendingListingUrlRef.current = "/colleges";
      navigate("/colleges", { replace: true });
    }
  };

  const removeFilter = (f: string) => {
    if (f === "Partner colleges") {
      pendingListingUrlRef.current = "/colleges";
      navigate("/colleges", { replace: true });
    }
    setSelectedStreams(prev => prev.filter(x => x !== f));
    setSelectedTypes(prev => prev.filter(x => x !== f));
    setSelectedApprovals(prev => prev.filter(x => x !== f));
    setSelectedNaac(prev => prev.filter(x => x !== f));
    setSelectedCourseGroups(prev => prev.filter(x => x !== f));
    setSelectedFeeRanges(prev => prev.filter(x => x !== f));
    setSelectedExams(prev => prev.filter(x => x !== f));
    if (f === selectedState) { setSelectedState(""); setSelectedCity(""); }
    if (f === selectedCity) setSelectedCity("");
  };

  const filterConfigs = [
    { title: "Streams", items: collegeStreams, selected: selectedStreams, onChange: (v: string[]) => setSelectedStreams(lastSelected(v)), singleSelect: true },
    { title: "Course Groups", items: collegeCourseGroups, selected: selectedCourseGroups, onChange: (v: string[]) => setSelectedCourseGroups(lastSelected(uniqueValues(v.map(normalizeCollegeCourseGroup)))), singleSelect: true },
    { title: "States", items: locations?.states || [], selected: selectedState ? [selectedState] : [], onChange: (v: string[]) => { setSelectedState(v[v.length - 1] || ""); setSelectedCity(""); }, singleSelect: true },
    ...(cities.length > 0 ? [{ title: "Cities", items: cities, selected: selectedCity ? [selectedCity] : [], onChange: (v: string[]) => setSelectedCity(v[v.length - 1] || ""), singleSelect: true }] : []),
    { title: "Exams", items: collegeExams, selected: selectedExams, onChange: setSelectedExams },
    { title: "Institute Type", items: collegeTypes, selected: selectedTypes, onChange: setSelectedTypes },
    { title: "Total Fees", items: collegeFeeRanges, selected: selectedFeeRanges, onChange: setSelectedFeeRanges },
    { title: "Approved By", items: collegeApprovals as unknown as string[], selected: selectedApprovals, onChange: setSelectedApprovals },
    { title: "NAAC Grade", items: collegeNaacGrades as unknown as string[], selected: selectedNaac, onChange: setSelectedNaac },
  ];

  return (
    <div className="min-h-screen bg-background">
      <Navbar />
      <main className="px-3 md:container py-4 md:py-6">
        <PageBreadcrumb items={[{ label: "Colleges" }]} />
        <header className="mb-4">
          <h1 className="text-xl md:text-2xl font-bold text-primary mb-1">{heading}</h1>
          <p className="text-sm text-muted-foreground">Top-ranked colleges load first. Load another lightweight batch whenever you are ready.</p>
        </header>

        <AlsoCheckSection variant="strip" className="mb-4" />

        <div className="flex items-center gap-2 mb-4">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
            <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search colleges by name or city..." className="pl-10 rounded-xl h-10" />
          </div>
        </div>

        {/* SEO Quick Links */}
        <div className="mb-4 flex flex-wrap gap-1.5">
          {collegeSeoRoutes.slice(0, 8).map(route => (
            <Link
              key={route.label}
              to={`/colleges?${new URLSearchParams(route.params).toString()}`}
              className="px-2.5 py-1 text-[11px] bg-card border border-border/60 rounded-full text-muted-foreground hover:text-foreground hover:border-primary/40 hover:bg-primary/5 transition-all"
            >
              {route.label}
            </Link>
          ))}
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
            <div className="sticky top-20 max-h-[calc(100vh-6rem)] overflow-y-auto scrollbar-hide">
              <div className="bg-card rounded-2xl border border-border px-4 py-1">
                <div className="flex items-center justify-between py-3 border-b border-border">
                  <span className="text-sm font-bold text-foreground">Filter By</span>
                  {activeFilters.length > 0 && <button onClick={clearAll} className="text-xs font-semibold text-destructive hover:underline">Clear all</button>}
                </div>
                {filterConfigs.map((fc) => <FilterAccordionGroup key={fc.title} {...fc} />)}
              </div>
              <div className="mt-3 space-y-3">
                <LeadCaptureForm variant="sidebar" title="Need Help Choosing?" subtitle="Get free expert counseling" source="colleges_sidebar" />
                <DynamicAdBanner variant="vertical" position="sidebar" page="colleges" />
              </div>
            </div>
          </aside>

          <div className="flex-1 min-w-0">
            <div className="grid min-h-[640px] content-start sm:grid-cols-2 xl:grid-cols-3 gap-3 content-visibility-auto">
              {isLoading ? (
                Array.from({ length: 6 }).map((_, i) => <CollegeCardSkeleton key={i} />)
              ) : (
                filtered.map((college: any, index: number) => <CollegeCard key={college.id} college={college} index={index} />)
              )}
            </div>
            {directoryError && (
              <p className="text-center text-sm text-destructive py-5">Colleges could not be loaded. Please retry.</p>
            )}
            {!isLoading && !directoryError && filtered.length === 0 && (
              <p className="text-center text-sm text-muted-foreground py-8">No colleges match these filters yet.</p>
            )}
            <div className="flex justify-center py-5 min-h-16">
              {hasNextPage && (
                <button
                  type="button"
                  onClick={() => void fetchNextPage()}
                  disabled={isFetchingNextPage}
                  className="rounded-xl border border-primary/25 bg-card px-5 py-2 text-sm font-semibold text-primary hover:bg-primary/5 disabled:opacity-60"
                >
                  {isFetchingNextPage ? "Loading more colleges…" : "Show more colleges"}
                </button>
              )}
            </div>

            {/* Empty state intentionally renders blank grid (filters remain visible on the left) */}
            <div className="mt-6">
              <LeadCaptureForm variant="banner" title="📞 Can't find the right college? Get free expert guidance!" subtitle="Our counselors have helped 50,000+ students" source="colleges_bottom_banner" />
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

function FilterSection({ title, items, selected, onChange, singleSelect }: {
  title: string; items: string[]; selected: string[]; onChange: (v: string[]) => void; singleSelect?: boolean
}) {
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
          {items.length > 10 && (
            <Input value={filterSearch} onChange={e => setFilterSearch(e.target.value)} placeholder={`Search ${title.toLowerCase()}...`} className="h-8 text-xs mb-2 rounded-lg" />
          )}
          <div className="space-y-1.5 max-h-48 overflow-y-auto">
            {displayItems.map(item => (
              <label key={item} className="flex items-center gap-2 text-sm text-foreground cursor-pointer hover:bg-muted rounded px-1 py-0.5">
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
