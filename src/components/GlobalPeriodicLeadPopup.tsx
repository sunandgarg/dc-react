import { useLocation } from "react-router-dom";
import { PeriodicLeadPopup } from "@/components/PeriodicLeadPopup";
import { isAmityNoidaPage } from "@/lib/amityNoida";

export function GlobalPeriodicLeadPopup() {
  const { pathname } = useLocation();
  // Changing to an exempt route must also unmount an already-open popup.
  if (isAmityNoidaPage(pathname) || /^\/(admin|auth|dashboard|onboarding|target-dashboard|my-targets)(\/|$)/.test(pathname)) return null;
  if (pathname === "/ad/design") return <PeriodicLeadPopup key="design" title="Get the free design guide and UCEED papers" subtitle="Save your details to open the guide and official past papers." source="design_ad_popup" fixedCourse="B.Des" interestedExamSlug="uceed" contactOnly />;
  return <PeriodicLeadPopup key="site" />;
}
