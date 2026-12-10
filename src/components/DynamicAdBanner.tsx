import { motion } from "framer-motion";
import { ExternalLink, X } from "lucide-react";
import { useState, type MouseEvent } from "react";
import { useAds } from "@/hooks/useAds";
import { useInternalAdTracking } from "@/hooks/useInternalAdTracking";
import { resolveDirectoryMediaUrl } from "@/lib/directorySearch";

interface DynamicAdBannerProps {
  variant?: "horizontal" | "vertical" | "square" | "leaderboard";
  position?: string;
  page?: string;
  itemSlug?: string;
  state?: string;
  city?: string;
  className?: string;
}

export function DynamicAdBanner({
  variant,
  position = "mid-page",
  page,
  itemSlug,
  state,
  city,
  className = "",
}: DynamicAdBannerProps) {
  const [isVisible, setIsVisible] = useState(true);
  const { data: ad } = useAds({ page, itemSlug, state, city, variant, position });
  const { trackRef, trackClick } = useInternalAdTracking(ad?.id, isVisible);

  if (!isVisible || !ad) return null;

  const trackingProps = {
    ref: trackRef,
    onClickCapture: (event: MouseEvent<HTMLElement>) => {
      if (event.target instanceof Element && event.target.closest("a[href]")) trackClick();
    },
  };

  const { title, subtitle, cta_text, link_url, bg_gradient, image_url } = ad;
  const effectiveVariant = (variant || ad.variant || "horizontal") as NonNullable<DynamicAdBannerProps["variant"]>;
  const isSpotlight = position === "top" || position === "leaderboard";
  const featuredUniversity = /amity/i.test(title) ? "amity" : /\bLPU\b|lovely professional/i.test(title) ? "lpu" : null;
  const featuredUrl = featuredUniversity === "amity"
    ? "https://noida.amity.edu/admission-open/?utm_source=dekhocampus&utm_medium=website&utm_campaign=top_bar1"
    : "https://admission.lpu.in/?utm_source=dekhocampus&utm_medium=website&utm_campaign=top_bar2";

  if (featuredUniversity && isSpotlight) {
    const isAmity = featuredUniversity === "amity";
    return (
      <motion.a
        {...trackingProps}
        href={featuredUrl}
        data-no-lead-gate
        target="_blank"
        rel="noopener noreferrer sponsored"
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        data-ad-position={position}
        data-ad-variant={effectiveVariant}
        className={`group relative flex min-h-[62px] w-full items-center overflow-hidden rounded-xl border border-slate-200 px-2 py-1.5 text-slate-900 shadow-sm transition-all hover:border-orange-300 hover:shadow-md focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary md:min-h-[96px] md:px-7 ${isAmity ? "bg-rose-50/60" : "bg-orange-50/60"} ${className}`}
      >
        <span className={`absolute inset-y-0 left-0 w-1.5 ${isAmity ? "bg-rose-700" : "bg-orange-500"}`} />
        <img src={isAmity ? "/university-logos/directory/amity-university-noida.webp" : "/university-logos/directory/lpu.webp"} alt="" className="mr-2 h-9 w-9 shrink-0 rounded-lg bg-white object-contain p-1 md:mr-5 md:h-16 md:w-16" />
        <span className="min-w-0 flex-1">
          <span className="block text-[9px] font-bold uppercase tracking-wider text-orange-700 md:text-[10px] md:tracking-widest">{isAmity ? "Amity Noida" : "LPU"} admissions</span>
          <span className="block text-xs font-extrabold leading-tight md:text-xl">{isAmity ? "Your next chapter starts at Amity Noida" : "Big plans? Start at LPU."}</span>
          <span className="mt-0.5 hidden text-[11px] text-slate-600 sm:block md:text-sm">Explore courses and apply on the official admissions site.</span>
        </span>
        <span className={`ml-1 shrink-0 rounded-full px-2 py-1.5 text-[10px] font-bold text-white transition-transform group-hover:scale-105 md:px-5 md:py-2 md:text-sm ${isAmity ? "bg-rose-700" : "bg-orange-600"}`}>Apply now ↗</span>
      </motion.a>
    );
  }

  const bgStyle = image_url
    ? { backgroundImage: `url(${resolveDirectoryMediaUrl(image_url)})`, backgroundSize: "cover", backgroundPosition: "center" }
    : {};
  const overlayClass = image_url ? "bg-black/40" : "";

  if (effectiveVariant === "horizontal" && isSpotlight && image_url) {
    return (
      <motion.a
        {...trackingProps}
        href={link_url}
        data-no-lead-gate
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        data-ad-position={position}
        data-ad-variant={effectiveVariant}
        className={`group relative flex h-[78px] w-full items-center overflow-hidden rounded-xl bg-slate-900 bg-cover bg-center text-white shadow-sm transition-shadow hover:shadow-md focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary md:h-[88px] ${className}`}
        style={bgStyle}
      >
        <span className="absolute inset-0 bg-gradient-to-r from-slate-950/90 via-slate-950/65 to-slate-950/20 transition-colors group-hover:from-slate-950/80" />
        <span className="relative z-10 flex w-full min-w-0 items-center justify-between gap-3 px-4 md:px-6">
          <span className="min-w-0">
            <span className="block truncate text-sm font-bold md:text-lg">{title}</span>
            {subtitle && <span className="block truncate text-[11px] text-white/85 md:text-sm">{subtitle}</span>}
          </span>
          <span className="flex shrink-0 items-center gap-1 rounded-md bg-white px-2.5 py-1.5 text-[11px] font-bold text-slate-900 md:px-4 md:py-2 md:text-sm">
            {cta_text}<ExternalLink className="h-3 w-3 md:h-4 md:w-4" />
          </span>
        </span>
        <span className="absolute bottom-1 left-4 text-[9px] uppercase tracking-wider text-white/65 md:left-6">Ad</span>
      </motion.a>
    );
  }

  if (effectiveVariant === "leaderboard") {
    return (
      <motion.div
        {...trackingProps}
        initial={{ opacity: 0, y: -10 }}
        animate={{ opacity: 1, y: 0 }}
        data-ad-position={position}
        data-ad-variant={effectiveVariant}
        className={`relative w-full bg-gradient-to-r ${bg_gradient} h-14 md:h-16 flex items-center justify-center px-4 overflow-hidden ${className}`}
        style={bgStyle}
      >
        {image_url && <div className={`absolute inset-0 ${overlayClass}`} />}
        <div className="relative z-10 mx-5 flex min-w-0 items-center gap-2 md:gap-4">
          <p className="min-w-0 truncate text-white text-xs font-semibold md:text-base">
            {title}
          </p>
           <a
            href={link_url}
            data-no-lead-gate
            target="_blank"
            rel="noopener noreferrer"
            className="flex-shrink-0 rounded-full bg-white px-3 py-1.5 text-xs font-bold text-slate-900 shadow-lg transition-transform hover:scale-105 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white md:px-4 md:text-sm"
          >
            {cta_text}
          </a>
        </div>
        <button onClick={() => setIsVisible(false)} className="absolute right-2 top-1/2 -translate-y-1/2 w-6 h-6 flex items-center justify-center text-white/70 hover:text-white z-10" aria-label="Close ad">
          <X className="w-4 h-4" />
        </button>
        <span className="absolute left-2 top-1/2 -translate-y-1/2 text-[10px] text-white/50 uppercase tracking-wider z-10">Ad</span>
      </motion.div>
    );
  }

  if (effectiveVariant === "horizontal") {
    return (
      <motion.div
        {...trackingProps}
        initial={{ opacity: 0, y: 20 }}
        whileInView={{ opacity: 1, y: 0 }}
        viewport={{ once: true }}
        data-ad-position={position}
        data-ad-variant={effectiveVariant}
        className={`relative w-full bg-gradient-to-r ${bg_gradient} h-24 md:h-28 rounded-2xl overflow-hidden ${className}`}
        style={bgStyle}
      >
        {image_url && <div className={`absolute inset-0 ${overlayClass}`} />}
        <div className="relative h-full flex items-center justify-between px-6 md:px-8">
          <div className="min-w-0 flex-1 pr-3">
            <h4 className="truncate text-base font-bold text-white md:text-xl">{title}</h4>
            {subtitle && <p className="truncate text-xs text-white/80 md:text-sm">{subtitle}</p>}
          </div>
          <a href={link_url} data-no-lead-gate target="_blank" rel="noopener noreferrer" className={`flex shrink-0 items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold shadow-lg transition-transform hover:scale-105 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white md:px-5 md:py-2.5 md:text-base ${isSpotlight ? "bg-white text-slate-900" : "bg-accent text-accent-foreground"}`}>
            {cta_text}
            <ExternalLink className="w-4 h-4" />
          </a>
        </div>
        <span className="absolute left-3 bottom-2 text-[10px] text-white/40 uppercase tracking-wider z-10">Ad</span>
      </motion.div>
    );
  }

  if (effectiveVariant === "vertical") {
    return (
      <motion.div
        {...trackingProps}
        initial={{ opacity: 0, x: 20 }}
        whileInView={{ opacity: 1, x: 0 }}
        viewport={{ once: true }}
        data-ad-position={position}
        data-ad-variant={effectiveVariant}
        className={`relative mx-auto w-full max-w-[300px] bg-gradient-to-b ${bg_gradient} min-h-[280px] rounded-2xl overflow-hidden flex flex-col justify-between p-5 ${className}`}
        style={bgStyle}
      >
        {image_url && <div className={`absolute inset-0 ${overlayClass}`} />}
        <div className="relative">
          <span className="text-[10px] text-white/50 uppercase tracking-wider mb-3 block">Ad</span>
          <h4 className="text-xl font-bold text-white mb-2">{title}</h4>
          {subtitle && <p className="text-white/80 text-sm">{subtitle}</p>}
        </div>
        <a href={link_url} data-no-lead-gate target="_blank" rel="noopener noreferrer" className="relative w-full py-2.5 bg-accent text-accent-foreground font-semibold rounded-xl hover:bg-accent/90 transition-colors mt-4 text-center block">
          {cta_text}
        </a>
      </motion.div>
    );
  }

  // Square
  return (
    <motion.div
      {...trackingProps}
      initial={{ opacity: 0, scale: 0.95 }}
      whileInView={{ opacity: 1, scale: 1 }}
      viewport={{ once: true }}
      data-ad-position={position}
      data-ad-variant={effectiveVariant}
      className={`relative mx-auto aspect-[6/5] w-full max-w-[336px] bg-gradient-to-br ${bg_gradient} rounded-2xl overflow-hidden flex flex-col items-center justify-center p-5 text-center ${className}`}
      style={bgStyle}
    >
      {image_url && <div className={`absolute inset-0 ${overlayClass}`} />}
      <span className="absolute top-2 left-2 text-[10px] text-white/50 uppercase tracking-wider z-10">Ad</span>
      <div className="relative">
        <h4 className="text-xl font-bold text-white mb-2">{title}</h4>
        {subtitle && <p className="text-white/80 text-sm mb-4">{subtitle}</p>}
        <a href={link_url} data-no-lead-gate target="_blank" rel="noopener noreferrer" className="px-6 py-2 bg-accent text-accent-foreground font-semibold rounded-xl hover:bg-accent/90 transition-colors">
          {cta_text}
        </a>
      </div>
    </motion.div>
  );
}
