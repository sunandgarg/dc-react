export const SITE_CONFIG = {
  name: "DekhoCampus",
  domain: "dekhocampus.com",
  scheme: "https",
  supportEmail: "outreach@dekhocampus.com",
  searchPath: "/colleges",
  ogImagePath: "/og-image.jpg",
  logoPath: "/logo.png",
} as const;

export const SITE_URL = `${SITE_CONFIG.scheme}://${SITE_CONFIG.domain}`;
export const SITE_HOST = SITE_CONFIG.domain;

export function absoluteSiteUrl(path = "/") {
  const normalized = path.startsWith("/") ? path : `/${path}`;
  return `${SITE_URL}${normalized}`;
}

export function absoluteCanonical(urlOrPath?: string) {
  if (!urlOrPath) return undefined;
  if (/^https?:\/\//i.test(urlOrPath)) return urlOrPath;
  return absoluteSiteUrl(urlOrPath);
}

export function socialPreviewUrl(urlOrPath?: string) {
  const absolute = absoluteCanonical(urlOrPath);
  if (!absolute) return undefined;
  const url = new URL(absolute);
  if ([SITE_URL, "https://aws-origin.dekhocampus.com"].includes(url.origin)
    && /^\/storage\/v1\/object\/public\/(?:admin-uploads|ad-images|legacy-public-assets)\/.+\.(?:webp|avif|png|jpe?g)$/i.test(url.pathname)) {
    return `${SITE_URL}/share-image/${url.pathname.slice("/storage/v1/object/public/".length)}.jpg`;
  }
  return url.href;
}
