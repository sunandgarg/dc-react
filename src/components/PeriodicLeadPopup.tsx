import { useEffect, useRef, useState } from "react";
import { LeadGateDialog } from "@/components/LeadGateDialog";
import { trackEvent } from "@/lib/analytics";
import { hasCapturedLead, LEAD_CAPTURED_KEY, LEAD_SESSION_EVENT } from "@/lib/leadSession";

const FIRST_DELAY_MS = 2_000;
const FIRST_RETRY_MS = 20_000;
const REPEAT_RETRY_MS = 30_000;

export function PeriodicLeadPopup({ title = "Need help choosing a college?", subtitle = "Tell us what you want to study. We’ll help you compare your options.", source = "periodic_popup", fixedCourse, interestedExamSlug, contactOnly = false }: {
  title?: string;
  subtitle?: string;
  source?: string;
  fixedCourse?: string;
  interestedExamSlug?: string;
  contactOnly?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const dismissCount = useRef(0);
  const timer = useRef<number | null>(null);

  const schedule = (delay: number) => {
    if (timer.current !== null) window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      timer.current = null;
      if (hasCapturedLead()) return;
      if (document.querySelector('[role="dialog"][data-state="open"]')) {
        schedule(FIRST_DELAY_MS);
        return;
      }
      setOpen(true);
      trackEvent("lp_popup_scheduled_show", { source, dismiss_count: dismissCount.current });
    }, delay);
  };

  useEffect(() => {
    if (hasCapturedLead()) return;
    schedule(FIRST_DELAY_MS);
    const stop = () => {
      if (timer.current !== null) window.clearTimeout(timer.current);
      timer.current = null;
      setOpen(false);
    };
    const onStorage = (event: StorageEvent) => {
      if (event.key === LEAD_CAPTURED_KEY && event.newValue === "1") stop();
    };
    window.addEventListener(LEAD_SESSION_EVENT, stop);
    window.addEventListener("storage", onStorage);
    return () => {
      window.removeEventListener(LEAD_SESSION_EVENT, stop);
      window.removeEventListener("storage", onStorage);
      if (timer.current !== null) window.clearTimeout(timer.current);
    };
    // The timer belongs to this mounted visit, not each open/close render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleOpenChange = (next: boolean) => {
    setOpen(next);
    if (next || hasCapturedLead()) return;
    dismissCount.current += 1;
    trackEvent("lp_popup_dismiss_periodic", { source, dismiss_count: dismissCount.current });
    schedule(dismissCount.current === 1 ? FIRST_RETRY_MS : REPEAT_RETRY_MS);
  };

  const handleSuccess = () => {
    if (timer.current !== null) window.clearTimeout(timer.current);
    timer.current = null;
    setOpen(false);
    trackEvent("lp_popup_submit_periodic", { source, dismiss_count: dismissCount.current });
  };

  return <LeadGateDialog
    open={open}
    onOpenChange={handleOpenChange}
    onSuccess={handleSuccess}
    title={title}
    subtitle={subtitle}
    source={source}
    fixedCourse={fixedCourse}
    interestedExamSlug={interestedExamSlug}
    contactOnly={contactOnly}
    forceShow
  />;
}
