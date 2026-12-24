import { Toaster } from "@/components/ui/toaster";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Suspense, useEffect, useState } from "react";
import { BrowserRouter, Routes, Route, Navigate, useParams } from "react-router-dom";
import { AuthProvider, useAuth } from "@/hooks/useAuth";
import { backendClient } from "@/integrations/backend/client";
import { ProtectedRoute } from "@/components/ProtectedRoute";
import { CompareProvider } from "@/contexts/CompareContext";
import { HomeMobileBottomNav } from "@/components/HomeMobileBottomNav";
import { GlobalInternalAds } from "@/components/GlobalInternalAds";
import { AdminActionGuard } from "@/components/AdminActionGuard";
import { UserTrackingProvider } from "@/hooks/useUserTracking";
import { CookieConsent } from "@/components/CookieConsent";
import { ArticleLeadLinks } from "@/components/ArticleLeadLinks";
import { PeriodicLeadPopup } from "@/components/PeriodicLeadPopup";

import { ScrollToTop } from "@/components/ScrollToTop";
import { ScrollLockGuard } from "@/components/ScrollLockGuard";
import { lazyRetry } from "@/lib/lazyRetry";
import { ChunkErrorBoundary } from "@/components/ChunkErrorBoundary";
import { useLocation } from "react-router-dom";
import admissionColleges from "../public/lp/data/colleges.json";
import { SITE_URL } from "@/lib/constant";

const CompareFloatingBar = lazyRetry(() => import("@/components/CompareFloatingBar").then((module) => ({ default: module.CompareFloatingBar })), "CompareFloatingBar");
const LockTargetFloatingPromo = lazyRetry(() => import("@/components/LockTargetFloatingPromo").then((module) => ({ default: module.LockTargetFloatingPromo })), "LockTargetFloatingPromo");
const FloatingBot = lazyRetry(() => import("@/components/FloatingBot").then((module) => ({ default: module.FloatingBot })), "FloatingBot");
const DeploymentUpdateCoordinator = lazyRetry(() => import("@/components/DeploymentUpdateCoordinator").then((module) => ({ default: module.DeploymentUpdateCoordinator })), "DeploymentUpdateCoordinator");
const WhatsAppButton = lazyRetry(() => import("@/components/WhatsAppButton").then((module) => ({ default: module.WhatsAppButton })), "WhatsAppButton");
const PreferredSourceNudge = lazyRetry(() => import("@/components/PreferredSourceNudge").then((module) => ({ default: module.PreferredSourceNudge })), "PreferredSourceNudge");
const WriterProfile = lazyRetry(() => import("@/pages/WriterProfile"), "WriterProfile");
const WriterLinks = lazyRetry(() => import("@/pages/WriterLinks"), "WriterLinks");
const SiteIntegrations = lazyRetry(() => import("@/components/SiteIntegrations").then((module) => ({ default: module.SiteIntegrations })), "SiteIntegrations");
const AdsenseLoader = lazyRetry(() => import("@/components/ads/AdsenseLoader").then((module) => ({ default: module.AdsenseLoader })), "AdsenseLoader");
const IntentTrackingProvider = lazyRetry(() => import("@/components/IntentTrackingProvider").then((module) => ({ default: module.IntentTrackingProvider })), "IntentTrackingProvider");

function GlobalWhatsApp() {
  const { pathname } = useLocation();
  if (pathname === "/apply" || pathname.startsWith("/admin") || pathname.startsWith("/ad/")) return null;
  return <WhatsAppButton />;
}

function GlobalDiya() {
  const { pathname } = useLocation();
  const isNews = pathname === "/news" || pathname.startsWith("/news/") || pathname === "/articles" || pathname.startsWith("/articles/");
  const isUpgradeYourself = pathname === "/premium-programs" || pathname.startsWith("/premium-programs/");
  const hidden = pathname === "/apply" || pathname.startsWith("/admin") || pathname.startsWith("/auth") || pathname.startsWith("/ad/") || isNews || isUpgradeYourself;

  useEffect(() => {
    if (hidden || window.sessionStorage.getItem("dc:open-diya-after-navigation") !== "footer") return;
    window.sessionStorage.removeItem("dc:open-diya-after-navigation");
    const timer = window.setTimeout(() => window.dispatchEvent(new CustomEvent("dc:open-diya")), 0);
    return () => window.clearTimeout(timer);
  }, [hidden, pathname]);

  if (hidden) return null;
  return <FloatingBot />;
}

function GlobalMobileNavigation() {
  const { pathname } = useLocation();
  if (pathname === "/apply" || pathname.startsWith("/admin") || pathname.startsWith("/lp") || pathname.startsWith("/ad/") || pathname.startsWith("/landing/")) return null;
  return <HomeMobileBottomNav />;
}

function GlobalPeriodicLeadPopup() {
  const { pathname } = useLocation();
  if (/^\/(admin|auth|dashboard|onboarding|target-dashboard|my-targets)(\/|$)/.test(pathname)) return null;
  if (pathname === "/ad/design") return <PeriodicLeadPopup key="design" title="Get the free design guide and UCEED papers" subtitle="Save your details to open the guide and official past papers." source="design_ad_popup" fixedCourse="B.Des" interestedExamSlug="uceed" contactOnly />;
  return <PeriodicLeadPopup key="site" />;
}

function RouteSeoPolicy() {
  const { pathname } = useLocation();
  useEffect(() => {
    const privateRoute = pathname.startsWith("/admin") || pathname.startsWith("/ad/") || pathname.startsWith("/dashboard") || pathname === "/auth" || pathname === "/onboarding" || pathname.startsWith("/target-dashboard") || pathname.startsWith("/my-targets");
    let robots = document.querySelector('meta[name="robots"]') as HTMLMetaElement | null;
    if (!robots) {
      robots = document.createElement("meta");
      robots.name = "robots";
      document.head.appendChild(robots);
    }
    robots.content = privateRoute ? "noindex, nofollow, noarchive" : pathname.startsWith("/pyq-pdfs/") && pathname !== "/pyq-pdfs/past-years/year-wise/jee/jee-main" ? "noindex, follow" : "index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1";

    const canonical = document.querySelector('link[rel="canonical"]') as HTMLLinkElement | null;
    let canonicalPath = "";
    try { canonicalPath = canonical ? new URL(canonical.href).pathname : ""; } catch { /* replace invalid canonical below */ }
    if (!canonical || canonicalPath !== pathname) {
      const link = canonical || document.head.appendChild(document.createElement("link"));
      link.rel = "canonical";
      link.href = `${SITE_URL}${pathname.replace(/\/+$/, "") || "/"}`;
    }
  }, [pathname]);
  return null;
}

function ImpersonationBanner() {
  const { session } = useAuth();
  const delegated = session?.impersonation;
  const returnToAdmin = async () => {
    await backendClient.auth.stopImpersonation();
    window.location.assign("/admin/users");
  };

  useEffect(() => {
    if (!delegated) return;
    const remaining = Math.max(0, delegated.expires_at * 1000 - Date.now());
    const timer = window.setTimeout(() => { void returnToAdmin(); }, remaining);
    return () => window.clearTimeout(timer);
  }, [delegated?.session_id, delegated?.expires_at]);

  if (!delegated) return null;
  return <div role="status" className="fixed inset-x-0 bottom-0 z-[200] flex items-center justify-between gap-3 border-t border-amber-300 bg-amber-100 px-4 py-3 text-sm text-amber-950 shadow-lg">
    <span><strong>Viewing as {session.user.user_metadata?.display_name || session.user.phone || session.user.email || "another user"}.</strong> Your admin login is preserved in this browser. Actions here use this user's permissions and are audited. Session ends after 15 minutes.</span>
    <button type="button" onClick={() => { void returnToAdmin(); }} className="shrink-0 rounded-lg bg-amber-950 px-4 py-2 font-semibold text-white hover:bg-amber-900">Return to admin</button>
  </div>;
}

function DeferredGlobalUi() {
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let timer = 0;
    let idleHandle: number | undefined;
    const show = () => setReady(true);
    const win = window as any;
    const schedule = () => {
      if ("requestIdleCallback" in win) idleHandle = win.requestIdleCallback(show, { timeout: 2500 });
      else timer = win.setTimeout(show, 1200);
    };
    if (document.readyState === "complete") schedule();
    else window.addEventListener("load", schedule, { once: true });
    return () => {
      window.removeEventListener("load", schedule);
      if (idleHandle !== undefined && "cancelIdleCallback" in win) win.cancelIdleCallback(idleHandle);
      if (timer) window.clearTimeout(timer);
    };
  }, []);

  if (!ready) return null;
  return (
    <Suspense fallback={null}>
      <DeploymentUpdateCoordinator />
      <SiteIntegrations />
      <AdsenseLoader />
      <CompareFloatingBar />
      <LockTargetFloatingPromo />
      <IntentTrackingProvider>{null}</IntentTrackingProvider>
      <GlobalWhatsApp />
      <GlobalDiya />
      <PreferredSourceNudge />
    </Suspense>
  );
}
const Index = lazyRetry(() => import("./pages/Index"), "Index");
const Apply = lazyRetry(() => import("./pages/Apply"), "Apply");
const NotFound = lazyRetry(() => import("./pages/NotFound"), "NotFound");
const AllColleges = lazyRetry(() => import("./pages/AllColleges"), "AllColleges");
const ComparePage = lazyRetry(() => import("./pages/ComparePage"), "compare");
const AllCourses = lazyRetry(() => import("./pages/AllCourses"), "AllCourses");
const AllExams = lazyRetry(() => import("./pages/AllExams"), "AllExams");
const Questions = lazyRetry(() => import("./pages/Questions"), "Questions");
const QuestionCollection = lazyRetry(() => import("./pages/Questions").then((module) => ({ default: module.QuestionCollection })), "QuestionCollection");
const AllArticles = lazyRetry(() => import("./pages/AllArticles"), "AllArticles");
const CollegeDetail = lazyRetry(() => import("./pages/CollegeDetail"), "CollegeDetail");
const CourseDetail = lazyRetry(() => import("./pages/CourseDetail"), "CourseDetail");
const ExamDetail = lazyRetry(() => import("./pages/ExamDetail"), "ExamDetail");
const ArticleDetail = lazyRetry(() => import("./pages/ArticleDetail"), "ArticleDetail");
const JeeMainAdPage = lazyRetry(() => import("./pages/JeeMainAdPage"), "JeeMainAdPage");
const ExamAdGuide = lazyRetry(() => import("./pages/ExamAdGuide"), "ExamAdGuide");
const AviationAdPage = lazyRetry(() => import("./pages/AviationAdPage"), "AviationAdPage");
const DesignAdPage = lazyRetry(() => import("./pages/DesignAdPage"), "DesignAdPage");
const Auth = lazyRetry(() => import("./pages/Auth"), "Auth");
const AdminDashboard = lazyRetry(() => import("./pages/AdminDashboard"), "AdminDashboard");
const AdminAds = lazyRetry(() => import("./pages/AdminAds"), "AdminAds");
const AdminAdDiagnostics = lazyRetry(() => import("./pages/AdminAdDiagnostics"), "AdminAdDiagnostics");
const AdminAdsense = lazyRetry(() => import("./pages/AdminAdsense"), "AdminAdsense");
const AdminFeatured = lazyRetry(() => import("./pages/AdminFeatured"), "AdminFeatured");
const AdminLeads = lazyRetry(() => import("./pages/AdminLeads"), "AdminLeads");
const AdminLeadIntelligence = lazyRetry(() => import("./pages/AdminLeadIntelligence"), "AdminLeadIntelligence");
const AdminIntentConfig = lazyRetry(() => import("./pages/AdminIntentConfig"), "AdminIntentConfig");
const AdminIntentAnalytics = lazyRetry(() => import("./pages/AdminIntentAnalytics"), "AdminIntentAnalytics");
const AdminContent = lazyRetry(() => import("./pages/AdminContent"), "AdminContent");
const AdminColleges = lazyRetry(() => import("./pages/AdminColleges"), "AdminColleges");
const AdminCourses = lazyRetry(() => import("./pages/AdminCourses"), "AdminCourses");
const AdminExams = lazyRetry(() => import("./pages/AdminExams"), "AdminExams");
const AdminArticles = lazyRetry(() => import("./pages/AdminArticles"), "AdminArticles");
const AdminMedia = lazyRetry(() => import("./pages/AdminMedia"), "AdminMedia");
const AdminContentReview = lazyRetry(() => import("./pages/AdminContentReview"), "AdminContentReview");
const AdminDataCleaner = lazyRetry(() => import("./pages/AdminDataCleaner"), "AdminDataCleaner");
const AdminDataCleanerPreview = lazyRetry(() => import("./pages/AdminDataCleanerPreview"), "AdminDataCleanerPreview");
const AdminDocs = lazyRetry(() => import("./pages/AdminDocs"), "AdminDocs");
const AdminBanners = lazyRetry(() => import("./pages/AdminBanners"), "AdminBanners");
const AdminHeroSettings = lazyRetry(() => import("./pages/AdminHeroSettings"), "AdminHeroSettings");
const AdminHeroCategories = lazyRetry(() => import("./pages/AdminHeroCategories"), "AdminHeroCategories");
const AdminPopupAnalytics = lazyRetry(() => import("./pages/AdminPopupAnalytics"), "AdminPopupAnalytics");
const AdminCtaConversions = lazyRetry(() => import("./pages/AdminCtaConversions"), "AdminCtaConversions");
const ToolPage = lazyRetry(() => import("./pages/ToolPage"), "ToolPage");
const AllTools = lazyRetry(() => import("./pages/AllTools"), "AllTools");
const AdminPartners = lazyRetry(() => import("./pages/AdminPartners"), "AdminPartners");
const AdminAIProviders = lazyRetry(() => import("./pages/AdminAIProviders"), "AdminAIProviders");
const AdminReferrals = lazyRetry(() => import("./pages/AdminReferrals"), "AdminReferrals");
const AdminOtpProviders = lazyRetry(() => import("./pages/AdminOtpProviders"), "AdminOtpProviders");
const AdminLogs = lazyRetry(() => import("./pages/AdminLogs"), "AdminLogs");
const AdminExplainSystem = lazyRetry(() => import("./pages/AdminExplainSystem"), "AdminExplainSystem");
const AdminEmailProviders = lazyRetry(() => import("./pages/AdminEmailProviders"), "AdminEmailProviders");
const AdminBackup = lazyRetry(() => import("./pages/AdminBackup"), "AdminBackup");
const AdminLeadPush = lazyRetry(() => import("./pages/AdminLeadPush"), "AdminLeadPush");
const AdminLeadPushHub = lazyRetry(() => import("./pages/AdminLeadPushHub"), "AdminLeadPushHub");
const AdminLeadPushV2 = lazyRetry(() => import("./pages/AdminLeadPushV2"), "AdminLeadPushV2");
const AdminUrlShortener = lazyRetry(() => import("./pages/AdminUrlShortener"), "AdminUrlShortener");
const AdminMarketingAutomation = lazyRetry(() => import("./pages/AdminMarketingAutomation"), "AdminMarketingAutomation");
const UrlRedirect = lazyRetry(() => import("./pages/UrlRedirect"), "UrlRedirect");
const News = lazyRetry(() => import("./pages/News"), "News");
const UserDashboard = lazyRetry(() => import("./pages/UserDashboard"), "UserDashboard");
const LegalPage = lazyRetry(() => import("./pages/LegalPage"), "LegalPage");
const AllCareers = lazyRetry(() => import("./pages/AllCareers"), "AllCareers");
const CareerDetail = lazyRetry(() => import("./pages/CareerDetail"), "CareerDetail");
const AdminLegalPages = lazyRetry(() => import("./pages/AdminLegalPages"), "AdminLegalPages");
const AdminSitemap = lazyRetry(() => import("./pages/AdminSitemap"), "AdminSitemap");
const AdminIntegrations = lazyRetry(() => import("./pages/AdminIntegrations"), "AdminIntegrations");
const AdminAlsoCheck = lazyRetry(() => import("./pages/AdminAlsoCheck"), "AdminAlsoCheck");
const AdminCareers = lazyRetry(() => import("./pages/AdminCareers"), "AdminCareers");
const AdminJobs = lazyRetry(() => import("./pages/AdminJobs"), "AdminJobs");
const AllJobs = lazyRetry(() => import("./pages/AllJobs"), "AllJobs");
const JobDetail = lazyRetry(() => import("./pages/JobDetail"), "JobDetail");
const AdminApplications = lazyRetry(() => import("./pages/AdminApplications"), "AdminApplications");
const AdminJobApplications = lazyRetry(() => import("./pages/AdminJobApplications"), "AdminJobApplications");
const AdminUsers = lazyRetry(() => import("./pages/AdminUsers"), "AdminUsers");
const AdminFaculty = lazyRetry(() => import("./pages/AdminFaculty"), "AdminFaculty");
const AdminCompanies = lazyRetry(() => import("./pages/AdminCompanies"), "AdminCompanies");
const AdminPlacements = lazyRetry(() => import("./pages/AdminPlacements"), "AdminPlacements");
const AdminFacilities = lazyRetry(() => import("./pages/AdminFacilities"), "AdminFacilities");
const AdminContacts = lazyRetry(() => import("./pages/AdminContacts"), "AdminContacts");
const AdminCourseFees = lazyRetry(() => import("./pages/AdminCourseFees"), "AdminCourseFees");
const AdminPromotedPrograms = lazyRetry(() => import("./pages/AdminPromotedPrograms"), "AdminPromotedPrograms");
const PremiumProgramDetail = lazyRetry(() => import("./pages/PremiumProgramDetail"), "PremiumProgramDetail");
const AllPremiumPrograms = lazyRetry(() => import("./pages/AllPremiumPrograms"), "AllPremiumPrograms");
const AdminPriority = lazyRetry(() => import("./pages/AdminPriority"), "AdminPriority");
const AdminBulk = lazyRetry(() => import("./pages/AdminBulk"), "AdminBulk");
const StudyMaterial = lazyRetry(() => import("./pages/StudyMaterial"), "StudyMaterial");
const Resources = lazyRetry(() => import("./pages/Resources"), "Resources");
const StudyClass = lazyRetry(() => import("./pages/StudyClass"), "StudyClass");
const StudySubject = lazyRetry(() => import("./pages/StudySubject"), "StudySubject");
const AdminStudyMaterial = lazyRetry(() => import("./pages/AdminStudyMaterial"), "AdminStudyMaterial");
const AdminCollegeStudy = lazyRetry(() => import("./pages/AdminCollegeStudy"), "AdminCollegeStudy");
const CollegeStudyMaterial = lazyRetry(() => import("./pages/CollegeStudyMaterial"), "CollegeStudyMaterial");
const CollegeProgram = lazyRetry(() => import("./pages/CollegeProgram"), "CollegeProgram");
const CollegeUniversity = lazyRetry(() => import("./pages/CollegeUniversity"), "CollegeUniversity");
const CollegeSubject = lazyRetry(() => import("./pages/CollegeSubject"), "CollegeSubject");
const AdminToppers = lazyRetry(() => import("./pages/AdminToppers"), "AdminToppers");
const AdminTagsManager = lazyRetry(() => import("./pages/AdminTagsManager"), "AdminTagsManager");
const AdminBoardLinks = lazyRetry(() => import("./pages/AdminBoardLinks"), "AdminBoardLinks");
const LandingPage = lazyRetry(() => import("./pages/LandingPage"), "LandingPage");
const AdminLandingPages = lazyRetry(() => import("./pages/AdminLandingPages"), "AdminLandingPages");
const AdminReviews = lazyRetry(() => import("./pages/AdminReviews"), "AdminReviews");
const AdminAIReports = lazyRetry(() => import("./pages/AdminAIReports"), "AdminAIReports");
const AdminApprovalBodies = lazyRetry(() => import("./pages/AdminApprovalBodies"), "AdminApprovalBodies");
const AdminCategories = lazyRetry(() => import("./pages/AdminCategories"), "AdminCategories");
const AdminArticleCategories = lazyRetry(() => import("./pages/AdminArticleCategories"), "AdminArticleCategories");
const Scholarships = lazyRetry(() => import("./pages/Scholarships"), "Scholarships");
const ScholarshipDetail = lazyRetry(() => import("./pages/ScholarshipDetail"), "ScholarshipDetail");
const AdminScholarships = lazyRetry(() => import("./pages/AdminScholarships"), "AdminScholarships");
const Onboarding = lazyRetry(() => import("./pages/Onboarding"), "Onboarding");
const AboutUs = lazyRetry(() => import("./pages/AboutUs"), "AboutUs");
const AdminAbout = lazyRetry(() => import("./pages/AdminAbout"), "AdminAbout");
const AdminAuthors = lazyRetry(() => import("./pages/AdminAuthors"), "AdminAuthors");
const AuthorPage = lazyRetry(() => import("./pages/AuthorPage"), "AuthorPage");
const AdminUserAnalytics = lazyRetry(() => import("./pages/AdminUserAnalytics"), "AdminUserAnalytics");
const AdminFunnel = lazyRetry(() => import("./pages/AdminFunnel"), "AdminFunnel");
const AdminHeatmap = lazyRetry(() => import("./pages/AdminHeatmap"), "AdminHeatmap");
const ExamCalendar = lazyRetry(() => import("./pages/ExamCalendar"), "ExamCalendar");
const EligibilityChecker = lazyRetry(() => import("./pages/EligibilityChecker"), "EligibilityChecker");
const CollegePredictor = lazyRetry(() => import("./pages/CollegePredictor"), "CollegePredictor");
const LockTarget = lazyRetry(() => import("./pages/LockTarget"), "LockTarget");
const TargetDashboard = lazyRetry(() => import("./pages/TargetDashboard"), "TargetDashboard");
const CatUniverse = lazyRetry(() => import("./pages/CatUniverse"), "CatUniverse");
const CatUniverseModulePage = lazyRetry(() => import("./pages/CatUniverseModulePage"), "CatUniverseModulePage");
const CatPreparationKit = lazyRetry(() => import("./pages/CatPreparationKit"), "CatPreparationKit");
const CatInterviewPractice = lazyRetry(() => import("./pages/CatInterviewPractice"), "CatInterviewPractice");
const CatAiCoach = lazyRetry(() => import("./pages/CatAiCoach"), "CatAiCoach");
const AdminCatUniverse = lazyRetry(() => import("./pages/AdminCatUniverse"), "AdminCatUniverse");


const admissionPaths = new Set([
  "/lp", ...admissionColleges.map(college => college.route),
  ...["about", "contact", "disclaimer", "privacy-policy", "refund-policy", "terms"].map(slug => `/lp/${slug}`),
]);
function AdmissionsCampaignRoute() {
  const { pathname } = useLocation();
  const path = pathname.replace(/\/$/, "");
  useEffect(() => {
    if (!admissionPaths.has(path)) return;
    // The campaign is a standalone document, including when reached through the SPA.
    window.location.replace(path + ".html" + window.location.search + window.location.hash);
  }, [path]);
  return admissionPaths.has(path) ? null : <NotFound />;
}

function CollegeRoute() {
  const { slug } = useParams<{ slug: string }>();
  return slug?.startsWith("top-") ? <AllColleges /> : <CollegeDetail />;
}

function CollegeNestedRoute() {
  const { slug } = useParams<{ slug: string }>();
  return slug?.startsWith("top-") ? <AllColleges /> : <CollegeDetail />;
}

function LegacyCollegeRoute() {
  const { slug = "" } = useParams<{ slug: string }>();
  return <Navigate to={`/colleges/${slug}`} replace />;
}

function LegacyArticlesRoute() {
  const { slug } = useParams<{ slug?: string }>();
  return <Navigate to={slug ? `/news/${slug}` : "/news"} replace />;
}

function CourseRoute() {
  const { slug } = useParams<{ slug: string }>();
  return slug?.startsWith("top-") ? <AllCourses /> : <CourseDetail />;
}

function CourseNestedRoute() {
  const { slug } = useParams<{ slug: string }>();
  return slug?.startsWith("top-") ? <AllCourses /> : <CourseDetail />;
}

function ExamRoute() {
  const { slug } = useParams<{ slug: string }>();
  return slug?.startsWith("top-") ? <AllExams /> : <ExamDetail />;
}

function ExamNestedRoute() {
  const { slug } = useParams<{ slug: string }>();
  return slug?.startsWith("top-") ? <AllExams /> : <ExamDetail />;
}

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 10 * 60 * 1000,
      gcTime: 30 * 60 * 1000,
      retry: 1,
      refetchOnWindowFocus: false,
      refetchOnReconnect: false,
    },
  },
});

const firstPagePath = window.location.pathname;
const hasFirstPageHtml = Boolean(document.querySelector("#dc-edge-fallback > [data-dc-edge-prerender]"));

function PageLoader() {
  const { pathname } = useLocation();
  // Do not replace already-visible server content with a blank loading screen.
  if (hasFirstPageHtml && pathname === firstPagePath) return null;
  return (
    <div className="min-h-screen bg-background flex items-center justify-center">
      <div className="w-8 h-8 border-3 border-primary border-t-transparent rounded-full animate-spin" />
    </div>
  );
}

const App = () => (
  <QueryClientProvider client={queryClient}>

    <AuthProvider>
      <AdminActionGuard />
      <ImpersonationBanner />
      <CompareProvider>
        <TooltipProvider>
          <Toaster />
          <Sonner />
          <BrowserRouter>
            <ArticleLeadLinks articleSlug="site" siteWide />
            <ScrollToTop />
            <ScrollLockGuard />
            <UserTrackingProvider>{null}</UserTrackingProvider>
            <ChunkErrorBoundary>
            <Suspense fallback={<PageLoader />}>
            <RouteSeoPolicy />
            <GlobalInternalAds area="top" />
            <Routes>
              <Route path="/" element={<Index />} />
              <Route path="/apply" element={<Apply />} />
              <Route path="/auth" element={<Auth />} />
              <Route path="/colleges" element={<AllColleges />} />
              <Route path="/colleges/:slug" element={<CollegeRoute />} />
              <Route path="/colleges/:slug/:tab" element={<CollegeNestedRoute />} />
              <Route path="/college/:slug" element={<LegacyCollegeRoute />} />
              <Route path="/courses" element={<AllCourses />} />
              <Route path="/courses/:slug" element={<CourseRoute />} />
              <Route path="/courses/:slug/:tab" element={<CourseNestedRoute />} />
              <Route path="/exams" element={<AllExams />} />
              <Route path="/questions" element={<Questions />} />
              <Route path="/pyq-pdfs/past-years/year-wise/:category/:exam" element={<QuestionCollection />} />
              <Route path="/pyq-pdfs/past-years/:category/:exam" element={<QuestionCollection />} />
              <Route path="/exams/:slug" element={<ExamRoute />} />
              <Route path="/exams/:slug/:tab" element={<ExamNestedRoute />} />
              <Route path="/articles" element={<LegacyArticlesRoute />} />
              <Route path="/articles/:slug" element={<LegacyArticlesRoute />} />
              <Route path="/news" element={<News />} />
              <Route path="/news/tag/:tag" element={<News />} />
              <Route path="/news/:slug" element={<ArticleDetail />} />
              <Route path="/ad/jee-advanced-2027" element={<ExamAdGuide key="jee-advanced-2027" slug="jee-advanced-2027" />} />
              <Route path="/ad/srmjeee-2027" element={<ExamAdGuide key="srmjeee-2027" slug="srmjeee-2027" />} />
              <Route path="/ad/clat-2027" element={<ExamAdGuide key="clat-2027" slug="clat-2027" />} />
              <Route path="/ad/cuet-2027" element={<ExamAdGuide key="cuet-2027" slug="cuet-2027" />} />
              <Route path="/ad/viteee-2027" element={<ExamAdGuide key="viteee-2027" slug="viteee-2027" />} />
              <Route path="/ad/aviation-after-12" element={<AviationAdPage />} />
              <Route path="/ad/design" element={<DesignAdPage />} />
              <Route path="/ad/:slug" element={<JeeMainAdPage />} />
              <Route path="/exam-calendar-2026" element={<ExamCalendar />} />
              <Route path="/exam-calendar" element={<ExamCalendar />} />
              <Route path="/eligibility-checker" element={<EligibilityChecker />} />
              <Route path="/eligibility-checker/:slug" element={<EligibilityChecker />} />
              <Route path="/college-predictor" element={<CollegePredictor />} />
              <Route path="/college-predictor/:slug" element={<CollegePredictor />} />
              <Route path="/cat-universe" element={<CatUniverse />} />
              <Route path="/cat-universe/cat-2026-preparation-kit" element={<CatPreparationKit />} />
              <Route path="/cat-universe/ai-interview-practice" element={<CatInterviewPractice />} />
              <Route path="/cat-universe/ai-coach" element={<CatAiCoach />} />
              <Route path="/cat-universe/:slug" element={<CatUniverseModulePage />} />
              <Route path="/lock-target" element={<LockTarget />} />
              <Route path="/lock-target/:slug" element={<LockTarget />} />
              <Route path="/achieve-target" element={<LockTarget />} />
              <Route path="/achieve-target/:slug" element={<LockTarget />} />
              <Route path="/roadmap" element={<LockTarget />} />
              <Route path="/roadmap/:slug" element={<LockTarget />} />
              <Route path="/dream-college-roadmap" element={<LockTarget />} />
              <Route path="/dream-college-roadmap/:slug" element={<LockTarget />} />
              <Route path="/target-dashboard" element={<TargetDashboard />} />
              <Route path="/my-targets" element={<TargetDashboard />} />
              <Route path="/target-with-ai" element={<TargetDashboard />} />

              <Route path="/dashboard" element={<UserDashboard />} />
              <Route path="/dashboard/:tab" element={<UserDashboard />} />
              {/* Admin routes - require admin role */}
              <Route path="/admin" element={<ProtectedRoute requireAdmin><AdminDashboard /></ProtectedRoute>} />
              <Route path="/admin/colleges" element={<ProtectedRoute module="colleges"><AdminColleges /></ProtectedRoute>} />
              <Route path="/admin/courses" element={<ProtectedRoute module="courses"><AdminCourses /></ProtectedRoute>} />
              <Route path="/admin/exams" element={<ProtectedRoute module="exams"><AdminExams /></ProtectedRoute>} />
              <Route path="/admin/ads" element={<ProtectedRoute module="ads"><AdminAds /></ProtectedRoute>} />
              <Route path="/admin/ads/diagnostics" element={<ProtectedRoute module="ads"><AdminAdDiagnostics /></ProtectedRoute>} />
              <Route path="/admin/adsense" element={<ProtectedRoute module="ads"><AdminAdsense /></ProtectedRoute>} />
              <Route path="/admin/featured" element={<ProtectedRoute module="featured"><AdminFeatured /></ProtectedRoute>} />
              <Route path="/admin/leads" element={<ProtectedRoute module="leads"><AdminLeads /></ProtectedRoute>} />
              <Route path="/admin/sarkari/leads" element={<ProtectedRoute module="leads"><AdminLeads siteScope="sarkari" /></ProtectedRoute>} />
              <Route path="/admin/lead-push" element={<ProtectedRoute requireAdmin><AdminLeadPushV2 /></ProtectedRoute>} />
              <Route path="/admin/lead-intelligence" element={<ProtectedRoute requireAdmin><AdminLeadIntelligence /></ProtectedRoute>} />
              <Route path="/admin/lead-intelligence/config" element={<ProtectedRoute requireAdmin><AdminIntentConfig /></ProtectedRoute>} />
              <Route path="/admin/lead-intelligence/analytics" element={<ProtectedRoute requireAdmin><AdminIntentAnalytics /></ProtectedRoute>} />
              {/* Static child routes MUST be declared before the :view splat so they win the match */}
              <Route path="/admin/lead-push/automation" element={<ProtectedRoute requireAdmin><AdminMarketingAutomation /></ProtectedRoute>} />
              <Route path="/admin/marketing-automation" element={<ProtectedRoute requireAdmin><AdminMarketingAutomation /></ProtectedRoute>} />
              <Route path="/admin/lead-push/:view/*" element={<ProtectedRoute requireAdmin><AdminLeadPushV2 /></ProtectedRoute>} />
              <Route path="/admin/lead-push-legacy" element={<ProtectedRoute requireAdmin><AdminLeadPushHub /></ProtectedRoute>} />
              <Route path="/admin/lead-push-legacy/manage" element={<ProtectedRoute requireAdmin><AdminLeadPush /></ProtectedRoute>} />
              <Route path="/admin/url-shortener" element={<ProtectedRoute requireAdmin><AdminUrlShortener /></ProtectedRoute>} />
              <Route path="/admin/url-shortener/:tab" element={<ProtectedRoute requireAdmin><AdminUrlShortener /></ProtectedRoute>} />
              <Route path="/admin/writer-profile" element={<ProtectedRoute requireAdmin><WriterProfile /></ProtectedRoute>} />
              <Route path="/admin/writer-links" element={<ProtectedRoute requireAdmin><WriterLinks /></ProtectedRoute>} />
              <Route path="/admin/articles" element={<ProtectedRoute module="articles"><AdminArticles /></ProtectedRoute>} />
              <Route path="/admin/media" element={<ProtectedRoute module="media"><AdminMedia /></ProtectedRoute>} />
              <Route path="/admin/sarkari/articles" element={<ProtectedRoute module="articles"><AdminArticles siteScope="sarkari" /></ProtectedRoute>} />
              <Route path="/admin/sarkari/ai-studio" element={<ProtectedRoute module="articles"><AdminArticles siteScope="sarkari" studioMode /></ProtectedRoute>} />
              <Route path="/admin/content-review" element={<ProtectedRoute requireAdmin><AdminContentReview /></ProtectedRoute>} />
              <Route path="/admin/clean-data" element={<ProtectedRoute module="content"><AdminDataCleaner /></ProtectedRoute>} />
              <Route path="/admin/clean-data/preview/:itemId" element={<ProtectedRoute module="content"><AdminDataCleanerPreview /></ProtectedRoute>} />
              <Route path="/admin/content" element={<ProtectedRoute module="content"><AdminContent /></ProtectedRoute>} />
              <Route path="/admin/docs" element={<ProtectedRoute module="docs"><AdminDocs /></ProtectedRoute>} />
              <Route path="/admin/banners" element={<ProtectedRoute module="banners"><AdminBanners /></ProtectedRoute>} />
              <Route path="/admin/hero" element={<ProtectedRoute requireAdmin><AdminHeroSettings /></ProtectedRoute>} />
              <Route path="/admin/hero-categories" element={<ProtectedRoute requireAdmin><AdminHeroCategories /></ProtectedRoute>} />
              <Route path="/admin/cat-universe" element={<ProtectedRoute module="cat_universe"><AdminCatUniverse /></ProtectedRoute>} />
              <Route path="/admin/cat-universe/sections" element={<ProtectedRoute module="cat_universe"><AdminCatUniverse /></ProtectedRoute>} />
              <Route path="/admin/cat-universe/modules" element={<ProtectedRoute module="cat_universe"><AdminCatUniverse /></ProtectedRoute>} />
              <Route path="/admin/cat-universe/resources" element={<ProtectedRoute module="cat_universe"><AdminCatUniverse /></ProtectedRoute>} />
              <Route path="/admin/cat-universe/cutoffs" element={<ProtectedRoute module="cat_universe"><AdminCatUniverse /></ProtectedRoute>} />
              <Route path="/admin/popup-analytics" element={<ProtectedRoute requireAdmin><AdminPopupAnalytics /></ProtectedRoute>} />
              <Route path="/admin/cta-conversions" element={<ProtectedRoute requireAdmin><AdminCtaConversions /></ProtectedRoute>} />
              <Route path="/admin/partners" element={<ProtectedRoute module="partners"><AdminPartners /></ProtectedRoute>} />
              <Route path="/admin/ai-providers" element={<ProtectedRoute requireAdmin><AdminAIProviders /></ProtectedRoute>} />
              <Route path="/admin/referrals" element={<ProtectedRoute module="referrals"><AdminReferrals /></ProtectedRoute>} />
              <Route path="/admin/otp-providers" element={<ProtectedRoute requireAdmin><AdminOtpProviders /></ProtectedRoute>} />
              <Route path="/admin/logs" element={<ProtectedRoute requireAdmin><AdminLogs /></ProtectedRoute>} />
              <Route path="/admin/explain-system" element={<ProtectedRoute requireAdmin><AdminExplainSystem /></ProtectedRoute>} />
              <Route path="/admin/email-providers" element={<ProtectedRoute requireAdmin><AdminEmailProviders /></ProtectedRoute>} />
              <Route path="/admin/backup" element={<ProtectedRoute requireAdmin><AdminBackup /></ProtectedRoute>} />
              <Route path="/admin/legal" element={<ProtectedRoute module="legal"><AdminLegalPages /></ProtectedRoute>} />
              <Route path="/admin/sitemap" element={<ProtectedRoute module="sitemap"><AdminSitemap /></ProtectedRoute>} />
              <Route path="/admin/integrations" element={<ProtectedRoute requireAdmin><AdminIntegrations /></ProtectedRoute>} />
              <Route path="/admin/also-check" element={<ProtectedRoute requireAdmin><AdminAlsoCheck /></ProtectedRoute>} />
              <Route path="/admin/careers" element={<ProtectedRoute module="careers"><AdminCareers /></ProtectedRoute>} />
              <Route path="/admin/applications" element={<ProtectedRoute module="applications"><AdminApplications /></ProtectedRoute>} />
              <Route path="/admin/users" element={<ProtectedRoute requireAdmin><AdminUsers /></ProtectedRoute>} />
              <Route path="/admin/faculty" element={<ProtectedRoute module="faculty"><AdminFaculty /></ProtectedRoute>} />
              <Route path="/admin/companies" element={<ProtectedRoute module="companies"><AdminCompanies /></ProtectedRoute>} />
              <Route path="/admin/placements" element={<ProtectedRoute module="placements"><AdminPlacements /></ProtectedRoute>} />
              <Route path="/admin/facilities" element={<ProtectedRoute module="facilities"><AdminFacilities /></ProtectedRoute>} />
              <Route path="/admin/contacts" element={<ProtectedRoute module="contacts"><AdminContacts /></ProtectedRoute>} />
              <Route path="/admin/course-fees" element={<ProtectedRoute module="course_fees"><AdminCourseFees /></ProtectedRoute>} />
              <Route path="/admin/promoted-programs" element={<ProtectedRoute module="promoted_programs"><AdminPromotedPrograms /></ProtectedRoute>} />
              <Route path="/admin/program-categories" element={<ProtectedRoute module="promoted_programs"><AdminPromotedPrograms /></ProtectedRoute>} />
              <Route path="/premium-programs" element={<AllPremiumPrograms />} />
              <Route path="/premium-programs/:slug" element={<PremiumProgramDetail />} />
              <Route path="/admin/priority" element={<ProtectedRoute requireAdmin><AdminPriority /></ProtectedRoute>} />
              <Route path="/admin/bulk" element={<ProtectedRoute requireAdmin><AdminBulk /></ProtectedRoute>} />
              <Route path="/admin/study-material" element={<ProtectedRoute module="study_material"><AdminStudyMaterial /></ProtectedRoute>} />
              <Route path="/admin/toppers" element={<ProtectedRoute module="study_material"><AdminToppers /></ProtectedRoute>} />
              <Route path="/admin/board-links" element={<ProtectedRoute module="study_material"><AdminBoardLinks /></ProtectedRoute>} />
              <Route path="/admin/tags" element={<ProtectedRoute module="articles"><AdminTagsManager /></ProtectedRoute>} />
              <Route path="/admin/landing-pages" element={<ProtectedRoute requireAdmin><AdminLandingPages /></ProtectedRoute>} />
              <Route path="/admin/reviews" element={<ProtectedRoute requireAdmin><AdminReviews /></ProtectedRoute>} />
              <Route path="/admin/ai-reports" element={<ProtectedRoute requireAdmin><AdminAIReports /></ProtectedRoute>} />
              <Route path="/admin/approval-bodies" element={<ProtectedRoute module="colleges"><AdminApprovalBodies /></ProtectedRoute>} />
              <Route path="/admin/categories" element={<ProtectedRoute module="colleges"><AdminCategories /></ProtectedRoute>} />
              <Route path="/admin/article-categories" element={<ProtectedRoute module="articles"><AdminArticleCategories /></ProtectedRoute>} />
              <Route path="/lp" element={<AdmissionsCampaignRoute />} />
              <Route path="/lp/:campaign" element={<AdmissionsCampaignRoute />} />
              <Route path="/landing/:slug" element={<LandingPage />} />
              <Route path="/study-material" element={<StudyMaterial />} />
              <Route path="/resources" element={<Resources />} />
              <Route path="/resources/:slug" element={<Resources />} />
              <Route path="/study-material/:classSlug" element={<StudyClass />} />
              <Route path="/study-material/:classSlug/:boardSlug" element={<StudyClass />} />
              <Route path="/study-material/:classSlug/:boardSlug/:subjectSlug" element={<StudySubject />} />
              <Route path="/study-material/:classSlug/:boardSlug/:subjectSlug/:chapterSlug" element={<StudySubject />} />
              <Route path="/college-study-material" element={<CollegeStudyMaterial />} />
              <Route path="/college-study-material/:programSlug" element={<CollegeProgram />} />
              <Route path="/college-study-material/:programSlug/:universitySlug" element={<CollegeUniversity />} />
              <Route path="/college-study-material/:programSlug/:universitySlug/:semSlug" element={<CollegeUniversity />} />
              <Route path="/college-study-material/:programSlug/:universitySlug/:semSlug/:subjectSlug" element={<CollegeSubject />} />
              <Route path="/admin/college-study" element={<ProtectedRoute module="study_material"><AdminCollegeStudy /></ProtectedRoute>} />
              <Route path="/tools" element={<AllTools />} />
              <Route path="/tools/:slug" element={<ToolPage />} />
              <Route path="/legal/:slug" element={<LegalPage />} />
              <Route path="/careers" element={<AllCareers />} />
              <Route path="/careers/:slug" element={<CareerDetail />} />
              <Route path="/jobs" element={<AllJobs />} />
              <Route path="/jobs/:slug" element={<JobDetail />} />
              <Route path="/vacancies" element={<AllJobs />} />
              <Route path="/vacancies/:slug" element={<JobDetail />} />
              <Route path="/admin/jobs" element={<ProtectedRoute module="jobs"><AdminJobs /></ProtectedRoute>} />
              <Route path="/admin/vacancies" element={<ProtectedRoute module="jobs"><AdminJobs /></ProtectedRoute>} />
              <Route path="/admin/vacancy-applications" element={<ProtectedRoute requireAdmin><AdminJobApplications /></ProtectedRoute>} />
              <Route path="/compare" element={<ComparePage />} />
              <Route path="/scholarships" element={<Scholarships />} />
              <Route path="/scholarships/:slug" element={<ScholarshipDetail />} />
              <Route path="/admin/scholarships" element={<ProtectedRoute module="scholarships"><AdminScholarships /></ProtectedRoute>} />
              <Route path="/onboarding" element={<Onboarding />} />
              <Route path="/about-us" element={<AboutUs />} />
              <Route path="/about" element={<AboutUs />} />
              <Route path="/admin/about" element={<ProtectedRoute requireAdmin><AdminAbout /></ProtectedRoute>} />
              <Route path="/admin/authors" element={<ProtectedRoute module="authors"><AdminAuthors /></ProtectedRoute>} />
              <Route path="/author/:slug" element={<AuthorPage />} />
              <Route path="/admin/user-analytics" element={<ProtectedRoute requireAdmin><AdminUserAnalytics /></ProtectedRoute>} />
              <Route path="/admin/funnel" element={<ProtectedRoute requireAdmin><AdminFunnel /></ProtectedRoute>} />
              <Route path="/admin/heatmap" element={<ProtectedRoute requireAdmin><AdminHeatmap /></ProtectedRoute>} />

              <Route path="/s/:code" element={<UrlRedirect />} />
              <Route path="/s/:header/:code" element={<UrlRedirect />} />
              <Route path="/r/:code" element={<UrlRedirect />} />
              <Route path="/r/:header/:code" element={<UrlRedirect />} />
              <Route path="*" element={<NotFound />} />
            </Routes>
           </Suspense>
           </ChunkErrorBoundary>
           <GlobalMobileNavigation />
           <CookieConsent />
           <GlobalPeriodicLeadPopup />
           <DeferredGlobalUi />
         </BrowserRouter>
        </TooltipProvider>
      </CompareProvider>
    </AuthProvider>
  </QueryClientProvider>
);

export default App;
