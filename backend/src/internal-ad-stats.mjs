import { prisma } from "./db.mjs";

export async function internalAdStats(database = prisma, now = Date.now()) {
  const since = new Date(now - 30 * 24 * 60 * 60 * 1000);
  const rows = await database.internal_ad_events.groupBy({
    by: ["ad_id", "event_type"],
    where: { created_at: { gte: since } },
    _count: { _all: true },
  });
  const byAd = {};
  for (const row of rows) {
    const metrics = byAd[row.ad_id] ||= { impressions: 0, clicks: 0 };
    metrics[row.event_type === "impression" ? "impressions" : "clicks"] = row._count._all;
  }
  return { since: since.toISOString(), by_ad: byAd };
}

export async function recordInternalAdEvent(input, database = prisma) {
  const adId = String(input.ad_id || "");
  const eventType = String(input.event_type || "");
  if (!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(adId) || !["impression", "click"].includes(eventType)) {
    throw Object.assign(new Error("Invalid ad event"), { status: 400, code: "INVALID_AD_EVENT" });
  }
  const ad = await database.ads.findUnique({ where: { id: adId }, select: { id: true } });
  if (!ad) throw Object.assign(new Error("Ad not found"), { status: 404, code: "AD_NOT_FOUND" });
  await database.internal_ad_events.create({ data: {
    ad_id: adId,
    event_type: eventType,
    page_url: String(input.page_url || "").slice(0, 500),
    device: input.device === "mobile" ? "mobile" : "desktop",
  } });
}
