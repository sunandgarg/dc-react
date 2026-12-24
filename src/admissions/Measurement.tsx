import { useEffect, useRef, useState } from "react";
import { CookieConsent } from "@/components/CookieConsent";
import { SiteIntegrations } from "@/components/SiteIntegrations";
import { IntentTrackingProvider } from "@/components/IntentTrackingProvider";
import { UserTrackingProvider } from "@/hooks/useUserTracking";
import { ensureGtag, trackEvent, trackLeadConversion } from "@/lib/analytics";
import { COOKIE_CONSENT_KEY, COOKIE_RESOLVED_EVENT } from "@/lib/promptSequence";

function allowsMeasurement() {
  try {
    if (localStorage.getItem(COOKIE_CONSENT_KEY) !== "accepted") return false;
    const prefs = JSON.parse(localStorage.getItem("dc_cookie_prefs_v1") || "{}");
    return prefs.analytics !== false && prefs.marketing !== false;
  } catch {
    return false;
  }
}

export function AdmissionsMeasurement() {
  const [enabled, setEnabled] = useState(allowsMeasurement);
  const previouslyEnabled = useRef(false);
  useEffect(() => {
    const update = () => setEnabled(allowsMeasurement());
    window.addEventListener(COOKIE_RESOLVED_EVENT, update);
    window.addEventListener("storage", update);
    return () => {
      window.removeEventListener(COOKIE_RESOLVED_EVENT, update);
      window.removeEventListener("storage", update);
    };
  }, []);

  useEffect(() => {
    if (!enabled && !previouslyEnabled.current) return;
    previouslyEnabled.current = enabled;
    const consent = enabled ? "granted" : "denied";
    ensureGtag()("consent", "update", { analytics_storage: consent, ad_storage: consent,
      ad_user_data: consent, ad_personalization: consent });
    type Clarity = ((...args: unknown[]) => void) & { q?: unknown[][] };
    const tags = window as Window & { clarity?: Clarity; fbq?: (...args: unknown[]) => void };
    // GTM loads Clarity asynchronously. Queue the choice for the same SDK.
    tags.clarity ||= (...args) => { (tags.clarity!.q ||= []).push(args); };
    tags.clarity("consentv2", { analytics_Storage: consent, ad_Storage: consent });
    tags.fbq?.("consent", enabled ? "grant" : "revoke");
    if (!enabled) return;
    const slug = location.pathname.replace(/\.html$/, "").replace(/\/$/, "").split("/").pop() || "lp";
    const source = "admissions_lp";
    trackEvent("lp_view", { lp_slug: slug, source });
    const recordLead = (event: Event) => {
      const id = (event as CustomEvent<{ id: string }>).detail?.id;
      if (id) trackLeadConversion({ transaction_id: id, source });
    };
    const recordClick = (event: MouseEvent) => {
      const link = event.target instanceof Element ? event.target.closest("a") : null;
      if (!link) return;
      const cta = link.hash === "#apply" ? "enquire"
        : link.protocol === "tel:" ? "call"
        : link.hostname === "wa.me" ? "whatsapp"
        : link.closest("[data-college-card]") ? "explore_college" : null;
      if (cta) trackEvent("cta_click", { page: source, cta, slug: link.pathname.startsWith("/lp/") ? link.pathname.split("/").pop() : slug });
    };
    document.addEventListener("dc:admissions-lead-saved", recordLead);
    document.addEventListener("click", recordClick, true);
    return () => {
      document.removeEventListener("dc:admissions-lead-saved", recordLead);
      document.removeEventListener("click", recordClick, true);
    };
  }, [enabled]);

  return <>
    <CookieConsent />
    {enabled && <>
      <SiteIntegrations />
      <UserTrackingProvider>{null}</UserTrackingProvider>
      <IntentTrackingProvider>{null}</IntentTrackingProvider>
    </>}
  </>;
}
