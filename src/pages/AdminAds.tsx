import { useEffect, useState } from "react";
import { AdminLayout } from "@/components/AdminLayout";
import { decodeAdLocation, encodeAdLocation, useAllAds } from "@/hooks/useAds";
import { backendClient } from "@/integrations/backend/client";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { useToast } from "@/hooks/use-toast";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import {
  Plus, Pencil, Trash2, X, ExternalLink, Copy, Search,
  Megaphone, HelpCircle, Eye, MousePointerClick, Info, Timer, Radio, ArrowRight,
} from "lucide-react";
import { SearchableSelect } from "@/components/SearchableSelect";
import { SearchableMultiSelect } from "@/components/SearchableMultiSelect";
import { AdEntitySearchSelect } from "@/components/admin/AdEntitySearchSelect";
import { ImageUploadField } from "@/components/admin/ImageUploadField";
import { useStatesAndCities } from "@/hooks/useLocations";

import { CSVTools } from "@/components/CSVTools";
import { useDraftState } from "@/hooks/useDraftState";
import { resetBootstrap } from "@/lib/bootstrap";
import { resolveDirectoryMediaUrl } from "@/lib/directorySearch";
import { useSiteIntegration } from "@/hooks/useSiteIntegration";
import { HeaderPromotionCard } from "@/components/MegaMenu";
import {
  DEFAULT_ANNOUNCEMENT_ROTATION_SECONDS,
  MAX_ANNOUNCEMENT_ROTATION_SECONDS,
  MIN_ANNOUNCEMENT_ROTATION_SECONDS,
  normalizeAnnouncementRotation,
} from "@/lib/announcementRotation";
// ─── Friendly labels ───────────────────────────────────────────────────

const AUDIENCE_OPTIONS = [
  { value: "universal", emoji: "🌍", label: "Show Everywhere", help: "This ad will appear on every page as a fallback when no better-matched ad exists." },
  { value: "page", emoji: "📄", label: "Show on a Specific Page", help: "This ad appears only on one listing page - like All Colleges, All Courses, etc." },
  { value: "item", emoji: "🎯", label: "Show on a Specific College / Course / Exam / Article", help: "This ad appears only when someone visits a specific detail page, e.g. the IIT Delhi page." },
  { value: "state", emoji: "📍", label: "Show for Selected Locations", help: "Target a state, multiple cities, or both. City choices are independent of the selected state." },
] as const;

const PAGE_OPTIONS = [
  { value: "home", label: "Homepage" },
  { value: "colleges", label: "Colleges Page" },
  { value: "courses", label: "Courses Page" },
  { value: "exams", label: "Exams Page" },
  { value: "articles", label: "Articles / News Page" },
  { value: "premium_programs", label: "Upgrade Yourself / Premium Programs" },
  { value: "scholarships", label: "Scholarships" },
  { value: "careers", label: "Careers and Jobs" },
  { value: "tools", label: "Tools" },
  { value: "study_material", label: "Study Material" },
  { value: "cat_universe", label: "CAT Universe" },
] as const;

const ITEM_PAGE_OPTIONS = PAGE_OPTIONS.filter((page) => ["colleges", "courses", "exams", "articles"].includes(page.value));
const HEADER_MENU_OPTIONS = [
  ...PAGE_OPTIONS.filter((page) => ["colleges", "courses", "exams", "scholarships"].includes(page.value)),
  { value: "more", label: "More Menu" },
];

const LOOK_OPTIONS = [
  { value: "announcement", emoji: "AD", label: "Announcement Bar", help: "A compact rotating offer above the main navigation", size: "Text-led responsive strip" },
  { value: "horizontal", emoji: "▬", label: "Wide Banner", help: "A horizontal banner shown in the main content area", size: "728 × 90 px or 970 × 250 px" },
  { value: "vertical", emoji: "▮", label: "Tall Sidebar Ad", help: "A vertical ad shown in the sidebar", size: "300 × 600 px or 160 × 600 px" },
  { value: "square", emoji: "⬜", label: "Square Box", help: "A compact square ad, great for sidebars", size: "300 × 250 px or 336 × 280 px" },
  { value: "leaderboard", emoji: "━━", label: "Full-Width Strip", help: "A slim strip across the top of the page", size: "970 × 90 px or 728 × 90 px" },
] as const;

const PLACEMENT_OPTIONS = [
  { value: "header-menu", label: "Header Menu - Right Card" },
  { value: "announcement-bar", label: "Above Main Navigation" },
  { value: "leaderboard", label: "Top of Page (strip)" },
  { value: "mid-page", label: "Middle of Page" },
  { value: "sidebar-top", label: "Article Sidebar (above lead form)" },
  { value: "sidebar", label: "Sidebar" },
  { value: "top", label: "Top of Content" },
  { value: "bottom", label: "Bottom of Content" },
] as const;

const COLOR_OPTIONS = [
  { value: "from-violet-600 to-purple-600", label: "Purple" },
  { value: "from-teal-500 to-emerald-500", label: "Teal" },
  { value: "from-amber-500 to-orange-500", label: "Orange" },
  { value: "from-rose-500 to-pink-500", label: "Pink" },
  { value: "from-blue-500 to-indigo-500", label: "Blue" },
  { value: "from-green-500 to-teal-500", label: "Green" },
  { value: "from-red-500 to-rose-500", label: "Red" },
  { value: "from-cyan-500 to-blue-500", label: "Cyan" },
  { value: "from-slate-700 to-slate-900", label: "Dark" },
  { value: "from-pink-500 to-violet-500", label: "Magenta" },
] as const;

function audienceLabel(type: string) {
  const normalized = type === "city" ? "state" : type;
  return AUDIENCE_OPTIONS.find((a) => a.value === normalized)?.label ?? normalized;
}

// ─── Form shape ────────────────────────────────────────────────────────

interface AdForm {
  title: string;
  subtitle: string;
  cta_text: string;
  link_url: string;
  image_url: string;
  variant: string;
  bg_gradient: string;
  target_type: string;
  target_page: string;
  target_item_slug: string;
  target_state: string;
  target_cities: string[];
  position: string;
  priority: number;
  is_active: boolean;
  start_date: string;
  end_date: string;
}

const emptyForm: AdForm = {
  title: "", subtitle: "", cta_text: "Learn More", link_url: "", image_url: "",
  variant: "horizontal", bg_gradient: "from-violet-600 to-purple-600",
  target_type: "universal", target_page: "", target_item_slug: "", target_state: "", target_cities: [],
  position: "mid-page", priority: 10, is_active: true, start_date: "", end_date: "",
};

function toDateTimeInput(value?: string | null) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60_000);
  return local.toISOString().slice(0, 16);
}

// ─── Inline hint component ────────────────────────────────────────────

function Hint({ children }: { children: React.ReactNode }) {
  return (
    <p className="flex items-start gap-1.5 text-xs text-muted-foreground mt-1.5 bg-muted/50 rounded-lg px-2.5 py-1.5">
      <Info className="w-3 h-3 mt-0.5 shrink-0 text-primary" />
      <span>{children}</span>
    </p>
  );
}

// ─── Main Component ───────────────────────────────────────────────────

export default function AdminAds() {
  const { data: ads, isLoading } = useAllAds();
  const { data: metrics, isLoading: metricsLoading, error: metricsError } = useQuery({
    queryKey: ["internal-ad-stats"],
    queryFn: async (): Promise<{ since: string; by_ad: Record<string, { impressions: number; clicks: number }> }> => {
      const { data, error } = await backendClient.functions.invoke("internal-ad-stats", { method: "GET" });
      if (error) throw error;
      return data;
    },
    staleTime: 60_000,
    refetchInterval: 60_000,
  });
  const { data: locations } = useStatesAndCities();
  const { data: rotationValue = String(DEFAULT_ANNOUNCEMENT_ROTATION_SECONDS) } = useSiteIntegration("announcement_rotation_seconds");
  const queryClient = useQueryClient();
  const { toast } = useToast();

  const [showForm, setShowForm] = useDraftState<boolean>('admin.ads.showForm.v1', false);
  const [editingId, setEditingId] = useDraftState<string | null>('admin.ads.editingId.v1', null);
  const [form, setForm] = useDraftState<AdForm>('admin.ads.form.v1', emptyForm);
  const [saving, setSaving] = useState(false);
  const [searchQuery, setSearchQuery] = useDraftState<string>('admin.ads.search.v1', "");
  const [filterTarget, setFilterTarget] = useDraftState<string>('admin.ads.filterTarget.v1', "all");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [showGuide, setShowGuide] = useState(false);
  const [rotationSeconds, setRotationSeconds] = useState(DEFAULT_ANNOUNCEMENT_ROTATION_SECONDS);
  const [savingRotation, setSavingRotation] = useState(false);
  const targetCities = form.target_cities || [];
  const allCities = Array.from(new Set(Object.values(locations?.citiesByState || {}).flat())).sort((a, b) => a.localeCompare(b));

  useEffect(() => {
    setRotationSeconds(normalizeAnnouncementRotation(rotationValue));
  }, [rotationValue]);

  // ── Actions ──

  const openCreate = () => { setForm(emptyForm); setEditingId(null); setErrors({}); setShowForm(true); };
  const openHeaderPromotion = () => {
    setForm({ ...emptyForm, variant: "vertical", position: "header-menu" });
    setEditingId(null); setErrors({}); setShowForm(true);
  };
  const openAnnouncement = () => {
    setForm({
      ...emptyForm,
      cta_text: "",
      variant: "announcement",
      bg_gradient: "from-slate-700 to-slate-900",
      position: "announcement-bar",
      priority: 50,
    });
    setEditingId(null);
    setErrors({});
    setShowForm(true);
  };

  const displayState = (value?: string | null) => {
    const clean = value?.trim() || "";
    if (clean === "Delhi") return "Delhi NCR";
    if (locations?.states.includes(clean)) return clean;
    return Object.entries(locations?.citiesByState || {}).find(([, cities]) =>
      cities.some((city) => city.toLowerCase() === clean.toLowerCase())
    )?.[0] || clean;
  };

  const openEdit = (ad: any) => {
    const location = decodeAdLocation(ad.target_state || ad.target_city);
    setForm({
      title: ad.title, subtitle: ad.subtitle || "", cta_text: ad.cta_text, link_url: ad.link_url,
      image_url: resolveDirectoryMediaUrl(ad.image_url), variant: ad.variant, bg_gradient: ad.bg_gradient,
      target_type: ad.target_type === "city" ? "state" : ad.target_type, target_page: ad.target_page || "",
      target_item_slug: ad.target_item_slug || "", target_state: displayState(location.state), target_cities: location.cities,
      position: ad.position, priority: ad.priority, is_active: ad.is_active,
      start_date: toDateTimeInput(ad.start_date), end_date: toDateTimeInput(ad.end_date),
    });
    setEditingId(ad.id); setErrors({}); setShowForm(true);
  };

  const duplicateAd = (ad: any) => {
    openEdit({ ...ad, title: ad.title + " (Copy)", is_active: false, id: undefined });
    setEditingId(null);
  };

  const validate = (): boolean => {
    const e: Record<string, string> = {};
    if (!form.title.trim()) e.title = "Please enter a title for your ad";
    if (!form.link_url.trim()) e.link_url = "Please enter the URL people go to when they click the ad";
    else if (!/^(https?:\/\/|\/|#).+/.test(form.link_url.trim()) && form.link_url.trim() !== "#")
      e.link_url = "Use a website URL or an internal path such as /colleges";
    if ((form.target_type === "page" || form.target_type === "item") && !form.target_page)
      e.target_page = "Please choose which page this ad should appear on";
    if (form.target_type === "item" && !form.target_item_slug.trim())
      e.target_item_slug = "Please choose the specific item this ad is for";
    if (form.target_type === "state" && !form.target_state.trim() && !targetCities.length)
      e.target_state = "Please choose a state or at least one city";
    if (form.start_date && form.end_date && new Date(form.end_date).getTime() <= new Date(form.start_date).getTime())
      e.end_date = "End time must be after the start time";
    setErrors(e);
    return Object.keys(e).length === 0;
  };

  const handleSave = async () => {
    if (!validate()) return;
    setSaving(true);
    const payload = {
      title: form.title.trim(),
      subtitle: form.subtitle.trim() || null,
      cta_text: form.variant === "announcement" ? form.cta_text.trim() : form.cta_text.trim() || "Learn More",
      link_url: form.link_url.trim(),
      image_url: form.image_url.trim() || null,
      variant: form.variant,
      bg_gradient: form.bg_gradient,
      target_type: form.target_type === "state" ? "city" : form.target_type,
      target_page: ["page", "item"].includes(form.target_type) && form.target_page ? form.target_page : null,
      target_item_slug: form.target_type === "item" && form.target_item_slug ? form.target_item_slug : null,
      // Keep writing the existing column as a compatibility bridge. The UI and
      // runtime treat it as a state, while the additive migration copies it to
      // target_state when the production project owner applies the migration.
      target_city: encodeAdLocation(form.target_state, targetCities),
      position: form.position,
      priority: form.priority,
      is_active: form.is_active,
      start_date: form.start_date ? new Date(form.start_date).toISOString() : null,
      end_date: form.end_date ? new Date(form.end_date).toISOString() : null,
    };
    try {
      if (editingId) {
        const { error } = await backendClient.from("ads").update(payload).eq("id", editingId);
        if (error) throw error;
        toast({ title: "✅ Ad updated!" });
      } else {
        const { error } = await backendClient.from("ads").insert(payload);
        if (error) throw error;
        toast({ title: "✅ Ad created!" });
      }
      resetBootstrap();
      queryClient.invalidateQueries({ queryKey: ["admin-ads"] });
      queryClient.invalidateQueries({ queryKey: ["ads"] });
      setShowForm(false);
    } catch (err: any) {
      toast({ title: "Error", description: err.message, variant: "destructive" });
    } finally { setSaving(false); }
  };

  const saveRotation = async () => {
    const seconds = normalizeAnnouncementRotation(rotationSeconds);
    setSavingRotation(true);
    const { error } = await (backendClient as any).from("site_integrations").upsert({
      key: "announcement_rotation_seconds",
      label: "Announcement rotation interval",
      category: "website",
      value: String(seconds),
      enabled: true,
      notes: "Seconds between automatic announcement-bar changes",
    }, { onConflict: "key" });
    setSavingRotation(false);
    if (error) {
      toast({ title: "Could not save announcement timing", description: error.message, variant: "destructive" });
      return;
    }
    setRotationSeconds(seconds);
    resetBootstrap();
    await queryClient.invalidateQueries({ queryKey: ["site-integrations", "all"] });
    toast({ title: `Announcements will change every ${seconds} seconds` });
  };

  const handleDelete = async (id: string) => {
    if (!confirm("Delete this ad? This cannot be undone.")) return;
    const { error } = await backendClient.from("ads").delete().eq("id", id);
    if (!error) {
      toast({ title: "🗑️ Ad deleted" });
      resetBootstrap();
      queryClient.invalidateQueries({ queryKey: ["admin-ads"] });
      queryClient.invalidateQueries({ queryKey: ["ads"] });
    }
  };

  const handleToggle = async (id: string, active: boolean) => {
    await backendClient.from("ads").update({ is_active: active }).eq("id", id);
    resetBootstrap();
    queryClient.invalidateQueries({ queryKey: ["admin-ads"] });
    queryClient.invalidateQueries({ queryKey: ["ads"] });
    toast({ title: active ? "✅ Ad is now live" : "⏸️ Ad paused" });
  };

  const filteredAds = (ads ?? []).filter((ad) => {
    const s = searchQuery.toLowerCase();
    const matchSearch = !s || ad.title.toLowerCase().includes(s) || (ad.target_state ?? ad.target_city ?? "").toLowerCase().includes(s);
    const matchTarget = filterTarget === "all" || ad.target_type === filterTarget || (filterTarget === "state" && ad.target_type === "city");
    return matchSearch && matchTarget;
  });
  const totals = (ads ?? []).reduce((sum, ad) => ({
    impressions: sum.impressions + (metrics?.by_ad[ad.id]?.impressions || 0),
    clicks: sum.clicks + (metrics?.by_ad[ad.id]?.clicks || 0),
  }), { impressions: 0, clicks: 0 });

  const whereText = () => {
    if (form.position === "header-menu") return form.target_type === "page"
      ? `This promotion appears inside the ${form.target_page || "selected"} header menu on every page.`
      : "This promotion appears in the header menu's right-hand card, and below the menu links on mobile. Page targeting selects which menu uses it.";
    if (form.target_type === "universal") return "This ad will show in the selected position on every public page.";
    const cityText = targetCities.length ? `${targetCities.length} selected ${targetCities.length === 1 ? "city" : "cities"}` : "";
    if (form.target_type === "page" && form.target_page && (form.target_state || cityText))
      return `This ad will show on the ${form.target_page} page for visitors in ${[form.target_state, cityText].filter(Boolean).join(" and ")}.`;
    if (form.target_type === "page" && form.target_page)
      return `This ad will show on the ${form.target_page} listing page.`;
    if (form.target_type === "item" && form.target_item_slug)
      return `This ad will show only on the detail page of "${form.target_item_slug}".`;
    if (form.target_type === "state" && (form.target_state || cityText))
      return `This ad will show on public pages for visitors in ${[form.target_state, cityText].filter(Boolean).join(" and ")}.`;
    return "Choose targeting options above to see where this ad will appear.";
  };

  const selectedLook = LOOK_OPTIONS.find((l) => l.value === form.variant);

  return (
    <AdminLayout title="Ad Manager">
      <section className="mb-5 flex flex-col gap-4 rounded-lg border border-orange-200 bg-orange-50 p-4 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <div className="flex items-center gap-2 text-sm font-extrabold text-orange-800">
            <Radio className="h-4 w-4" /> Announcement carousel
          </div>
          <p className="mt-1 text-sm text-slate-600">Create scheduled offers above the main navigation and control how quickly they rotate.</p>
        </div>
        <div className="flex flex-wrap items-end gap-2">
          <div>
            <Label htmlFor="announcement-rotation" className="text-xs">Change every</Label>
            <div className="mt-1 flex items-center gap-2">
              <Input
                id="announcement-rotation"
                type="number"
                min={MIN_ANNOUNCEMENT_ROTATION_SECONDS}
                max={MAX_ANNOUNCEMENT_ROTATION_SECONDS}
                step={0.1}
                value={rotationSeconds}
                onChange={(event) => setRotationSeconds(Number(event.target.value))}
                className="h-9 w-24 rounded-lg bg-white"
              />
              <span className="text-xs text-muted-foreground">seconds (0.1-1000)</span>
            </div>
          </div>
          <Button variant="outline" onClick={() => void saveRotation()} disabled={savingRotation} className="h-9 gap-2 rounded-lg bg-white">
            <Timer className="h-4 w-4" /> {savingRotation ? "Saving" : "Save timing"}
          </Button>
          <Button onClick={openAnnouncement} className="h-9 gap-2 rounded-lg bg-red-600 text-white hover:bg-red-700">
            <Plus className="h-4 w-4" /> New announcement
          </Button>
        </div>
      </section>
      <section className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-blue-200 bg-blue-50 p-4">
        <div><p className="text-sm font-bold text-slate-900">Header menu promotions</p><p className="mt-1 text-sm text-slate-600">Add an image, message and button to the right of your dropdowns. Choose a menu, or use one promotion across all menus.</p></div>
        <Button variant="outline" onClick={openHeaderPromotion} className="gap-2 bg-white"><Plus className="h-4 w-4" />New menu promotion</Button>
      </section>
      <div className="mb-4">
        <CSVTools table="ads" filename="ads.csv" columns="*" upsertKey="id" />
      </div>

      {/* Top bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
        <div className="flex items-center gap-4">
          <span className="text-2xl font-bold">{ads?.length ?? 0} ads</span>
          <Badge variant="outline" className="gap-1 text-xs">
            <span className="w-2 h-2 rounded-full bg-emerald-500 inline-block" />
            {ads?.filter((a) => a.is_active).length ?? 0} live
          </Badge>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" onClick={() => setShowGuide(!showGuide)} className="rounded-xl gap-2 text-sm">
            <HelpCircle className="w-4 h-4" />
            {showGuide ? "Hide Guide" : "How do Ads work?"}
          </Button>
          <Button onClick={openCreate} className="rounded-xl gradient-primary text-primary-foreground gap-2">
            <Plus className="w-4 h-4" /> New Ad
          </Button>
        </div>
      </div>

      <section className="mb-6" aria-label="Internal ad performance">
        <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-base font-bold">Ad performance</h2>
          <p className="text-xs text-muted-foreground">Last 30 days · Counts begin when tracking goes live</p>
        </div>
        {metricsError ? <p role="alert" className="rounded-xl border border-destructive/30 p-3 text-sm text-destructive">Could not load ad performance. Refresh this page to retry.</p> : (
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="rounded-xl border bg-card p-4"><p className="flex items-center gap-2 text-sm text-muted-foreground"><Eye className="h-4 w-4" /> Impressions</p><p className="mt-1 text-2xl font-bold">{metricsLoading ? "…" : totals.impressions.toLocaleString()}</p></div>
            <div className="rounded-xl border bg-card p-4"><p className="flex items-center gap-2 text-sm text-muted-foreground"><MousePointerClick className="h-4 w-4" /> Clicks</p><p className="mt-1 text-2xl font-bold">{metricsLoading ? "…" : totals.clicks.toLocaleString()}</p></div>
            <div className="rounded-xl border bg-card p-4"><p className="text-sm text-muted-foreground">Click rate</p><p className="mt-1 text-2xl font-bold">{metricsLoading ? "…" : totals.impressions ? `${(totals.clicks / totals.impressions * 100).toFixed(1)}%` : "N/A"}</p></div>
          </div>
        )}
      </section>

      {/* ── Quick Guide ─────────────────────────────────────── */}
      {showGuide && <QuickGuide onClose={() => setShowGuide(false)} />}

      {/* Search & Filter */}
      <div className="flex flex-col sm:flex-row gap-3 mb-6">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
          <Input value={searchQuery} onChange={(e) => setSearchQuery(e.target.value)} placeholder="Search ads..." className="pl-10 rounded-xl" />
        </div>
        <Select value={filterTarget} onValueChange={setFilterTarget}>
          <SelectTrigger className="w-[180px] rounded-xl"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Types</SelectItem>
            {AUDIENCE_OPTIONS.map((a) => (
              <SelectItem key={a.value} value={a.value}>{a.emoji} {a.label}</SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {/* ── Create / Edit Form ──────────────────────────────── */}
      {showForm && (
        <div className="bg-card rounded-2xl border border-border p-5 md:p-6 mb-6 shadow-lg">
          <div className="flex items-center justify-between mb-6">
            <h3 className="text-lg font-bold">{editingId ? "✏️ Edit Ad" : "➕ Create a New Ad"}</h3>
            <button onClick={() => setShowForm(false)} className="text-muted-foreground hover:text-foreground"><X className="w-5 h-5" /></button>
          </div>

          <div className="space-y-8">
            {/* STEP 1 */}
            <Section step={1} title="What does your ad say?">
              <div className="space-y-4">
                <Field label="Ad Headline" error={errors.title} hint="The main text people see. Keep it short and catchy!">
                  <Input value={form.title} onChange={(e) => { setForm({ ...form, title: e.target.value }); setErrors({ ...errors, title: "" }); }} placeholder='e.g. "🎓 Get 50% Off Coaching!"' className={`rounded-xl ${errors.title ? "border-destructive" : ""}`} />
                </Field>
                <Field label="Short Description (optional)" hint="A line below the headline. Leave empty if not needed.">
                  <Textarea value={form.subtitle} onChange={(e) => setForm({ ...form, subtitle: e.target.value })} placeholder="e.g. Limited time offer - apply before March 31" className="rounded-xl min-h-[60px]" />
                </Field>
                <div className="grid sm:grid-cols-2 gap-4">
                  <Field
                    label={form.variant === "announcement" ? "Button Text (optional)" : "Button Text"}
                    hint={form.variant === "announcement" ? "Leave blank to show only the red arrow." : 'What the clickable button says, e.g. "Learn More"'}
                  >
                    <Input
                      value={form.cta_text}
                      onChange={(e) => setForm({ ...form, cta_text: e.target.value })}
                      placeholder={form.variant === "announcement" ? "Optional, e.g. Apply Now" : "Learn More"}
                      className="rounded-xl"
                    />
                  </Field>
                  <Field label="Link URL" error={errors.link_url} hint="Where people go when they click the ad">
                    <Input value={form.link_url} onChange={(e) => { setForm({ ...form, link_url: e.target.value }); setErrors({ ...errors, link_url: "" }); }} placeholder="https://example.com" className={`rounded-xl ${errors.link_url ? "border-destructive" : ""}`} />
                  </Field>
                </div>

                {/* Image upload */}
                <Field label="Ad Image (optional)" hint={`Upload a banner image. Recommended size for "${selectedLook?.label}": ${selectedLook?.size}`}>
                  <ImageUploadField
                    value={form.image_url}
                    onChange={(imageUrl) => setForm({ ...form, image_url: imageUrl })}
                    folder="ad-images"
                    maxSizeMb={8}
                    placeholder="Paste an ad image URL"
                  />
                </Field>
              </div>
            </Section>

            {/* STEP 2 */}
            <Section step={2} title="Who should see this ad?">
              <div className="grid sm:grid-cols-2 gap-3 mb-4">
                {AUDIENCE_OPTIONS.filter((opt) => form.position !== "header-menu" || opt.value !== "item").map((opt) => (
                  <button
                    key={opt.value}
                    onClick={() => setForm({ ...form, target_type: opt.value, target_page: "", target_item_slug: "", target_state: "", target_cities: [] })}
                    className={`text-left p-3 rounded-xl border-2 transition-all ${form.target_type === opt.value ? "border-primary bg-primary/5" : "border-border hover:border-muted-foreground/30"}`}
                  >
                    <div className="flex items-center gap-2 font-medium text-sm">
                      <span className="text-lg">{opt.emoji}</span>
                      {form.position === "header-menu" && opt.value === "page" ? "Show in a Specific Menu" : opt.label}
                    </div>
                    <p className="text-xs text-muted-foreground mt-1">{form.position === "header-menu" && opt.value === "page" ? "Select Colleges, Courses, Exams, Scholarships or More." : opt.help}</p>
                  </button>
                ))}
              </div>

              {(form.target_type === "page" || form.target_type === "item") && (
                <Field label={form.position === "header-menu" ? "Which header menu?" : "Which page?"} error={errors.target_page}>
                  <Select value={form.target_page} onValueChange={(v) => { setForm({ ...form, target_page: v, target_item_slug: "" }); setErrors({ ...errors, target_page: "" }); }}>
                    <SelectTrigger className={`rounded-xl ${errors.target_page ? "border-destructive" : ""}`}><SelectValue placeholder="Choose a page..." /></SelectTrigger>
                    <SelectContent>
                      {(form.position === "header-menu" ? HEADER_MENU_OPTIONS : form.target_type === "item" ? ITEM_PAGE_OPTIONS : PAGE_OPTIONS).map((p) => <SelectItem key={p.value} value={p.value}>{p.label}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </Field>
              )}

              {form.target_type === "item" && form.target_page && (
                <Field label={`Which specific ${form.target_page.slice(0, -1)}?`} error={errors.target_item_slug} hint="Searches the complete live database, including records that were missing from the old static dropdown.">
                  <AdEntitySearchSelect
                    page={form.target_page as "colleges" | "courses" | "exams" | "articles"}
                    value={form.target_item_slug}
                    error={errors.target_item_slug}
                    onChange={(slug) => { setForm({ ...form, target_item_slug: slug }); setErrors({ ...errors, target_item_slug: "" }); }}
                  />
                </Field>
              )}

              {(form.target_type === "state" || form.target_type === "page") && (
                <div className="grid gap-4 md:grid-cols-2">
                  <Field label={form.target_type === "state" ? "State (optional if cities selected)" : "State filter (optional)"} error={errors.target_state} hint="Uses the same complete state list as public filters.">
                    <SearchableSelect
                      options={locations?.states || []}
                      value={form.target_state}
                      onChange={(state) => { setForm({ ...form, target_state: state }); setErrors({ ...errors, target_state: "" }); }}
                      placeholder="All states"
                    />
                  </Field>
                  <Field label="Cities (optional, select many)" hint="Searches all Indian cities independently - selecting a state does not limit this list.">
                    <SearchableMultiSelect
                      options={allCities}
                      value={targetCities}
                      onChange={(cities) => { setForm({ ...form, target_cities: cities }); setErrors({ ...errors, target_state: "" }); }}
                      placeholder="Search and select cities..."
                    />
                  </Field>
                </div>
              )}

              <div className="mt-3 p-3 bg-primary/5 rounded-xl border border-primary/20">
                <p className="text-sm font-medium flex items-center gap-2">
                  <Eye className="w-4 h-4 text-primary" />
                  {whereText()}
                </p>
              </div>
            </Section>

            {/* STEP 3 */}
            <Section step={3} title="How should it look?">
              <div className="space-y-4">
                <Field label="Ad Shape">
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    {LOOK_OPTIONS.map((opt) => (
                      <button
                        key={opt.value}
                        onClick={() => setForm({
                          ...form,
                          variant: opt.value,
                          position: opt.value === "announcement" ? "announcement-bar" : form.position === "announcement-bar" ? "mid-page" : form.position,
                        })}
                        className={`p-3 rounded-xl border-2 text-center transition-all ${form.variant === opt.value ? "border-primary bg-primary/5" : "border-border hover:border-muted-foreground/30"}`}
                      >
                        <span className="text-2xl block mb-1">{opt.emoji}</span>
                        <span className="text-xs font-medium block">{opt.label}</span>
                        <span className="text-[10px] text-muted-foreground block mt-0.5">{opt.size}</span>
                      </button>
                    ))}
                  </div>
                </Field>

                <div className="grid sm:grid-cols-2 gap-4">
                  <Field label="Where on the page?" hint="Which section of the page should this ad appear in">
                    <Select value={form.position} onValueChange={(v) => setForm({ ...form, position: v, ...(v === "header-menu" ? { variant: "vertical", target_type: "universal", target_page: "", target_item_slug: "" } : {}) })}>
                      <SelectTrigger className="rounded-xl"><SelectValue /></SelectTrigger>
                      <SelectContent>
                        {PLACEMENT_OPTIONS.map((p) => <SelectItem key={p.value} value={p.value}>{p.label}</SelectItem>)}
                      </SelectContent>
                    </Select>
                  </Field>
                  <Field label="Color Theme" hint={form.position === "header-menu" ? "Header promotions use the site's light orange theme. The image is shown above the text." : "Background color if no image is used"}>
                    <Select disabled={form.position === "header-menu"} value={form.bg_gradient} onValueChange={(v) => setForm({ ...form, bg_gradient: v })}>
                      <SelectTrigger className="rounded-xl"><SelectValue /></SelectTrigger>
                      <SelectContent>
                        {COLOR_OPTIONS.map((c) => (
                          <SelectItem key={c.value} value={c.value}>
                            <div className="flex items-center gap-2">
                              <div className={`w-6 h-4 rounded bg-gradient-to-r ${c.value}`} />
                              {c.label}
                            </div>
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </Field>
                </div>

                <div className="grid sm:grid-cols-2 gap-4">
                  <Field label="Priority" hint="Higher number = this ad wins over others. Range: 0-100">
                    <Input type="number" value={form.priority} onChange={(e) => setForm({ ...form, priority: Math.min(100, Math.max(0, parseInt(e.target.value) || 0)) })} className="rounded-xl" min={0} max={100} />
                  </Field>
                  <div className="flex items-center gap-3 pt-6">
                    <Switch checked={form.is_active} onCheckedChange={(v) => setForm({ ...form, is_active: v })} />
                    <div>
                      <Label className="text-sm font-medium">{form.is_active ? "🟢 Live" : "⏸️ Paused"}</Label>
                      <p className="text-xs text-muted-foreground">{form.is_active ? "People can see this ad" : "Ad is hidden"}</p>
                    </div>
                  </div>
                </div>

                <div className="grid sm:grid-cols-2 gap-4">
                  <Field label="Start date and time (optional)" hint="Leave empty to make it eligible immediately.">
                    <Input type="datetime-local" value={form.start_date || ""} onChange={(event) => setForm({ ...form, start_date: event.target.value })} className="rounded-xl" />
                  </Field>
                  <Field label="End date and time (optional)" error={errors.end_date} hint="Leave empty to keep it active until you pause it.">
                    <Input type="datetime-local" value={form.end_date || ""} onChange={(event) => { setForm({ ...form, end_date: event.target.value }); setErrors({ ...errors, end_date: "" }); }} className={errors.end_date ? "rounded-xl border-destructive" : "rounded-xl"} />
                  </Field>
                </div>
              </div>
            </Section>

            {/* STEP 4 */}
            <Section step={4} title="Preview">
              <div className="bg-muted rounded-xl p-4">
                <AdPreview form={form} />
              </div>
            </Section>
          </div>

          <div className="flex gap-2 mt-6 pt-4 border-t border-border">
            <Button onClick={handleSave} disabled={saving} className="rounded-xl gradient-primary text-primary-foreground px-8">
              {saving ? "Saving..." : editingId ? "Save Changes" : "Create Ad"}
            </Button>
            <Button variant="outline" onClick={() => setShowForm(false)} className="rounded-xl">Cancel</Button>
          </div>
        </div>
      )}

      {/* ── Ads List ────────────────────────────────────────── */}
      {isLoading ? (
        <div className="text-center py-12 text-muted-foreground">Loading ads...</div>
      ) : filteredAds.length === 0 ? (
        <div className="text-center py-12 bg-card rounded-2xl border border-border">
          <Megaphone className="w-10 h-10 text-muted-foreground mx-auto mb-3" />
          <h3 className="font-semibold mb-1">{searchQuery || filterTarget !== "all" ? "No ads match" : "No ads yet"}</h3>
          <p className="text-sm text-muted-foreground mb-4">
            {searchQuery || filterTarget !== "all" ? "Try a different search or filter" : "Create your first ad to get started!"}
          </p>
          {!searchQuery && filterTarget === "all" && (
            <Button onClick={openCreate} className="rounded-xl gradient-primary text-primary-foreground gap-2"><Plus className="w-4 h-4" /> Create First Ad</Button>
          )}
        </div>
      ) : (
        <div className="space-y-3">
          {filteredAds.map((ad) => (
            <div key={ad.id} className={`bg-card rounded-2xl border transition-all ${ad.is_active ? "border-border" : "border-border/50 opacity-60"}`}>
              <div className="p-4 flex flex-col lg:flex-row lg:items-center gap-4">
                {/* Image or color chip */}
                {ad.image_url ? (
                  <img src={resolveDirectoryMediaUrl(ad.image_url)} alt="" className="w-full lg:w-24 h-14 object-cover rounded-xl shrink-0" />
                ) : (
                  <div className={`w-full lg:w-20 h-14 rounded-xl bg-gradient-to-r ${ad.bg_gradient} flex items-center justify-center shrink-0`}>
                    <span className="text-xs text-white/80 uppercase font-medium">
                      {LOOK_OPTIONS.find(l => l.value === ad.variant)?.emoji}
                    </span>
                  </div>
                )}

                {/* Info */}
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 mb-1">
                    <h4 className="font-semibold truncate">{ad.title}</h4>
                    {!ad.is_active && <Badge variant="outline" className="text-xs shrink-0">Paused</Badge>}
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5 text-xs">
                    <Badge variant="secondary" className="capitalize">{audienceLabel(ad.target_type)}</Badge>
                    {ad.target_page && <Badge variant="outline">{ad.target_page}</Badge>}
                    {ad.target_item_slug && <Badge variant="outline" className="font-mono">{ad.target_item_slug}</Badge>}
                    {(ad.target_state || ad.target_city) && (() => {
                      const location = decodeAdLocation(ad.target_state || ad.target_city);
                      return <Badge variant="outline">📍 {[displayState(location.state), location.cities.length ? `${location.cities.length} cities` : ""].filter(Boolean).join(" + ")}</Badge>;
                    })()}
                    <span className="text-muted-foreground">• {PLACEMENT_OPTIONS.find(p => p.value === ad.position)?.label}</span>
                    <span className="text-muted-foreground">• Priority {ad.priority}</span>
                    {(ad.start_date || ad.end_date) && <span className="text-muted-foreground">• Scheduled</span>}
                  </div>
                  {!metricsError && <p className="mt-2 text-xs text-muted-foreground">
                    {metricsLoading ? "Loading performance…" : `${(metrics?.by_ad[ad.id]?.impressions || 0).toLocaleString()} impressions · ${(metrics?.by_ad[ad.id]?.clicks || 0).toLocaleString()} clicks`}
                  </p>}
                </div>

                {/* Actions */}
                <div className="flex items-center gap-2 shrink-0">
                  <Switch checked={ad.is_active} onCheckedChange={(v) => handleToggle(ad.id, v)} />
                  <Button variant="ghost" size="icon" onClick={() => duplicateAd(ad)} className="w-8 h-8" title="Duplicate"><Copy className="w-3.5 h-3.5" /></Button>
                  <Button variant="ghost" size="icon" onClick={() => openEdit(ad)} className="w-8 h-8" title="Edit"><Pencil className="w-3.5 h-3.5" /></Button>
                  <Button variant="ghost" size="icon" onClick={() => handleDelete(ad.id)} className="w-8 h-8 text-destructive hover:text-destructive" title="Delete"><Trash2 className="w-3.5 h-3.5" /></Button>
                  {ad.link_url && ad.link_url !== "#" && (
                    <a href={ad.link_url} target="_blank" rel="noopener noreferrer" className="text-muted-foreground hover:text-foreground"><ExternalLink className="w-3.5 h-3.5" /></a>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </AdminLayout>
  );
}

// ─── Sub-components ───────────────────────────────────────────────────

function Section({ step, title, children }: { step: number; title: string; children: React.ReactNode }) {
  return (
    <div>
      <h4 className="text-sm font-bold mb-3 flex items-center gap-2">
        <span className="w-7 h-7 rounded-full bg-primary text-primary-foreground flex items-center justify-center text-xs font-bold">{step}</span>
        {title}
      </h4>
      {children}
    </div>
  );
}

function Field({ label, error, hint, children }: { label: string; error?: string; hint?: string; children: React.ReactNode }) {
  return (
    <div className="mt-3 first:mt-0">
      <Label className="text-sm font-medium">{label}</Label>
      <div className="mt-1">{children}</div>
      {error && <p className="text-xs text-destructive mt-1">⚠️ {error}</p>}
      {hint && !error && <Hint>{hint}</Hint>}
    </div>
  );
}

function AdPreview({ form }: { form: AdForm }) {
  const { title, subtitle, cta_text, bg_gradient, variant, image_url } = form;
  const t = title || "Your Ad Title";

  if (form.position === "header-menu") return <div className="pointer-events-none mx-auto max-w-[280px]">
    <HeaderPromotionCard title={t} subtitle={subtitle} image={image_url} cta={cta_text || "Explore"} href={form.link_url || "#"} sponsored />
  </div>;

  const bgStyle = image_url
    ? { backgroundImage: `url(${resolveDirectoryMediaUrl(image_url)})`, backgroundSize: "cover", backgroundPosition: "center" }
    : {};
  const overlayClass = image_url ? "bg-black/40" : "";

  if (image_url && variant === "horizontal" && ["top", "leaderboard"].includes(form.position)) {
    return <div className="relative flex h-[78px] items-center overflow-hidden rounded-xl bg-cover bg-center text-white md:h-[88px]" style={bgStyle}>
      <span className="absolute inset-0 bg-gradient-to-r from-slate-950/90 via-slate-950/65 to-slate-950/20" />
      <span className="relative flex w-full min-w-0 items-center justify-between gap-3 px-4">
        <span className="min-w-0">
          <span className="block truncate text-sm font-bold">{t}</span>
          {subtitle && <span className="block truncate text-[11px] text-white/85">{subtitle}</span>}
        </span>
        <span className="shrink-0 rounded-md bg-white px-2.5 py-1.5 text-[11px] font-bold text-slate-900">{cta_text || "Learn More"}</span>
      </span>
    </div>;
  }

  if (variant === "announcement") {
    const announcementCta = cta_text.trim();
    return (
      <div className="relative flex min-h-14 items-center justify-center gap-3 overflow-hidden border border-neutral-800 bg-black px-4 py-2 text-center">
        <div className="min-w-0">
          <p className="truncate text-sm font-extrabold text-white">{t}</p>
          {subtitle && <p className="truncate text-xs text-white/65">{subtitle}</p>}
        </div>
        {announcementCta ? (
          <span className="shrink-0 bg-red-600 px-4 py-1.5 text-xs font-extrabold text-white">{announcementCta}</span>
        ) : (
          <span className="flex h-8 w-8 shrink-0 items-center justify-center text-red-500">
            <ArrowRight className="h-5 w-5" aria-hidden="true" />
          </span>
        )}
      </div>
    );
  }

  if (variant === "leaderboard") {
    return (
      <div className={`bg-gradient-to-r ${bg_gradient} h-14 rounded-xl flex items-center justify-center px-4 relative overflow-hidden`} style={bgStyle}>
        <div className={`absolute inset-0 ${overlayClass}`} />
        <div className="relative flex items-center gap-4">
          <p className="text-white text-sm font-medium truncate mr-4">{t}</p>
          <span className="px-4 py-1.5 bg-white text-foreground text-sm font-semibold rounded-full">{cta_text || "Learn More"}</span>
        </div>
      </div>
    );
  }
  if (variant === "vertical") {
    return (
      <div className={`bg-gradient-to-b ${bg_gradient} rounded-xl p-5 max-w-[220px] relative overflow-hidden`} style={bgStyle}>
        <div className={`absolute inset-0 ${overlayClass}`} />
        <div className="relative">
          <h4 className="text-lg font-bold text-white mb-2">{t}</h4>
          {subtitle && <p className="text-white/80 text-sm mb-3">{subtitle}</p>}
          <span className="block w-full py-2 bg-white text-foreground text-sm font-semibold rounded-xl text-center">{cta_text || "Learn More"}</span>
        </div>
      </div>
    );
  }
  if (variant === "square") {
    return (
      <div className={`bg-gradient-to-br ${bg_gradient} aspect-square rounded-xl flex flex-col items-center justify-center p-5 text-center max-w-[180px] relative overflow-hidden`} style={bgStyle}>
        <div className={`absolute inset-0 ${overlayClass}`} />
        <div className="relative">
          <h4 className="text-lg font-bold text-white mb-2">{t}</h4>
          {subtitle && <p className="text-white/80 text-sm mb-3">{subtitle}</p>}
          <span className="px-5 py-1.5 bg-white text-foreground text-sm font-semibold rounded-xl">{cta_text || "Learn More"}</span>
        </div>
      </div>
    );
  }
  return (
    <div className={`bg-gradient-to-r ${bg_gradient} h-24 rounded-xl flex items-center justify-between px-6 relative overflow-hidden`} style={bgStyle}>
      <div className={`absolute inset-0 ${overlayClass}`} />
      <div className="relative flex items-center justify-between w-full">
        <div>
          <h4 className="text-lg font-bold text-white">{t}</h4>
          {subtitle && <p className="text-white/80 text-sm">{subtitle}</p>}
        </div>
        <span className="flex items-center gap-2 px-5 py-2 bg-white text-foreground font-semibold rounded-xl text-sm">
          {cta_text || "Learn More"}
          <ExternalLink className="w-3.5 h-3.5" />
        </span>
      </div>
    </div>
  );
}

function QuickGuide({ onClose }: { onClose: () => void }) {
  return (
    <div className="bg-card rounded-2xl border border-primary/20 p-5 md:p-6 mb-6 shadow-md">
      <div className="flex items-center justify-between mb-4">
        <h3 className="text-lg font-bold flex items-center gap-2">
          <HelpCircle className="w-5 h-5 text-primary" />
          Complete Ad System Guide
        </h3>
        <button onClick={onClose} className="text-muted-foreground hover:text-foreground"><X className="w-5 h-5" /></button>
      </div>

      <div className="space-y-6 text-sm">
        {/* Core concept */}
        <div className="p-4 bg-primary/5 rounded-xl border border-primary/10">
          <p className="font-semibold mb-2">💡 The Big Idea</p>
          <p className="text-muted-foreground">
            You create ads and tell the system <strong className="text-foreground">where</strong> they should appear.
            The system automatically picks the <strong className="text-foreground">most relevant ad</strong> for each page a visitor sees.
            More specific ads always win over generic ones.
          </p>
        </div>

        {/* Detailed targeting flows */}
        <div>
          <p className="font-semibold mb-3">🎯 Targeting Types - Explained in Detail</p>
          <div className="space-y-4">
            <GuideCard
              emoji="🎯" title="1. Item-Specific Ad (Highest Priority)"
              what="Shows ONLY on one specific college, course, exam, or article detail page."
              how={[
                'Click "New Ad" → Step 2 → Choose "Show on a Specific College / Course / Exam / Article"',
                'Select the page type (e.g. Colleges Page)',
                'A dropdown appears listing all items - pick the exact one (e.g. "IIT Delhi")',
                'The system uses the "slug" (URL name like "iit-delhi") to match the ad to that page',
              ]}
              example='Ad for "IIT Delhi Admissions 2026" → only shows when someone visits /colleges/iit-delhi'
            />
            <GuideCard
              emoji="📄📍" title="2. Page + State Ad"
              what="Shows on a specific page only for visitors in a selected state."
              how={[
                'Choose "Show on a Specific Page" → pick the page (e.g. Colleges)',
                'Then in the "State filter" search, pick a state (e.g. Maharashtra)',
              ]}
              example='Ad for "Maharashtra Colleges Fair" → shows on /colleges for visitors in Maharashtra'
            />
            <GuideCard
              emoji="📄" title="3. Page-Only Ad"
              what="Shows on a specific page for all visitors regardless of state."
              how={[
                'Choose "Show on a Specific Page" → pick the page (e.g. Exams)',
                'Leave the optional state filter empty',
              ]}
              example='Ad for "JEE Preparation Kit" → shows on /exams page for everyone'
            />
            <GuideCard
              emoji="📍" title="4. State-Only Ad"
              what="Shows on any public page for visitors in a specific state."
              how={[
                'Choose "Show for a Specific State" → search for and select the state',
              ]}
              example='Ad for "Delhi NCR Coaching" → shows across the site for Delhi NCR visitors'
            />
            <GuideCard
              emoji="🌍" title="5. Universal Ad (Lowest Priority - Fallback)"
              what="Shows on any page when no better-matched ad exists. This is your safety net."
              how={[
                'Choose "Show Everywhere" - no other selection needed',
              ]}
              example='Generic "Download Our App" ad → shows everywhere when nothing else matches'
            />
          </div>
        </div>

        {/* Priority */}
        <div className="p-4 bg-primary/5 rounded-xl border border-primary/10">
          <p className="font-semibold mb-2">📊 Priority Order (most specific wins)</p>
          <div className="flex flex-wrap gap-2 text-xs">
            {["🎯 Item", "📄📍 Page+State", "📄 Page", "📍 State", "🌍 Universal"].map((label, i) => (
              <span key={i} className="flex items-center gap-1">
                <span className="bg-primary text-primary-foreground px-2 py-0.5 rounded-full font-bold">{i + 1}</span>
                {label}
                {i < 4 && <span className="text-muted-foreground mx-1">→</span>}
              </span>
            ))}
          </div>
        </div>

        {/* Image sizes */}
        <div>
          <p className="font-semibold mb-3">🖼️ Recommended Image Sizes</p>
          <div className="grid sm:grid-cols-2 gap-2">
            {LOOK_OPTIONS.map((opt) => (
              <div key={opt.value} className="p-3 bg-muted rounded-xl border">
                <p className="font-medium">{opt.emoji} {opt.label}</p>
                <p className="text-xs text-muted-foreground mt-0.5">{opt.help}</p>
                <p className="text-xs font-mono mt-1 text-primary">{opt.size}</p>
              </div>
            ))}
          </div>
          <Hint>Images are optional. Without an image, the ad uses the selected color gradient as background.</Hint>
        </div>

        {/* Quick tips */}
        <div className="p-4 bg-muted rounded-xl">
          <p className="font-semibold mb-2">💡 Quick Tips</p>
          <ul className="space-y-1.5 text-muted-foreground">
            <li>✅ <strong className="text-foreground">Always create at least 1 Universal ad</strong> - it's the safety net that shows when nothing else matches.</li>
            <li>✅ <strong className="text-foreground">Higher priority number wins</strong> - if two ads match the same spot, the one with higher priority shows.</li>
            <li>✅ <strong className="text-foreground">Pause instead of delete</strong> - you can turn ads off temporarily with the toggle.</li>
            <li>✅ <strong className="text-foreground">Use the Duplicate button</strong> - faster than creating from scratch.</li>
            <li>✅ <strong className="text-foreground">Upload images</strong> for better-looking ads, or use gradient colors for quick setup.</li>
          </ul>
        </div>
      </div>
    </div>
  );
}

function GuideCard({ title, what, how, example }: { emoji: string; title: string; what: string; how: string[]; example: string }) {
  return (
    <div className="p-4 bg-muted/50 rounded-xl border border-border">
      <p className="font-semibold text-sm mb-1">{title}</p>
      <p className="text-xs text-muted-foreground mb-2"><strong>What:</strong> {what}</p>
      <p className="text-xs text-muted-foreground mb-1"><strong>How to create:</strong></p>
      <ol className="list-decimal list-inside text-xs text-muted-foreground space-y-0.5 ml-2 mb-2">
        {how.map((step, i) => <li key={i}>{step}</li>)}
      </ol>
      <p className="text-xs bg-primary/5 rounded-lg px-2 py-1 border border-primary/10">
        <strong>Example:</strong> {example}
      </p>
    </div>
  );
}
