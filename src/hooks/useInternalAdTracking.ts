import { useEffect, useRef } from "react";
import { functionUrl } from "@/lib/backendMode";

type EventKind = "impression" | "click";

function recordAdEvent(adId: string, kind: EventKind) {
  void fetch(functionUrl("internal-ad-event"), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      ad_id: adId,
      event_type: kind,
      page_url: window.location.pathname,
      device: window.matchMedia("(max-width: 768px)").matches ? "mobile" : "desktop",
    }),
    keepalive: true,
  }).catch(() => {});
}

export function useInternalAdTracking(adId?: string, enabled = true) {
  const node = useRef<HTMLElement | null>(null);
  const seen = useRef(new Set<string>());

  useEffect(() => {
    if (!adId || !enabled || !node.current || seen.current.has(adId)) return;
    const observer = new IntersectionObserver((entries) => {
      if (!entries.some((entry) => entry.isIntersecting && entry.intersectionRatio >= 0.5)) return;
      seen.current.add(adId);
      recordAdEvent(adId, "impression");
      observer.disconnect();
    }, { threshold: 0.5 });
    observer.observe(node.current);
    return () => observer.disconnect();
  }, [adId, enabled]);

  return {
    trackRef: (element: HTMLElement | null) => { node.current = element; },
    trackClick: () => { if (adId && enabled) recordAdEvent(adId, "click"); },
  };
}
