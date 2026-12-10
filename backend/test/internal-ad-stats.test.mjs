import assert from "node:assert/strict";
import test from "node:test";
import { internalAdStats, recordInternalAdEvent } from "../src/internal-ad-stats.mjs";

test("internal ad stats group impressions and clicks without Google ad events", async () => {
  const now = Date.UTC(2026, 11, 11);
  const database = { internal_ad_events: { groupBy: async (query) => {
    assert.equal(query.where.created_at.gte.toISOString(), "2026-11-11T00:00:00.000Z");
    return [
      { ad_id: "ad-1", event_type: "impression", _count: { _all: 12 } },
      { ad_id: "ad-1", event_type: "click", _count: { _all: 3 } },
      { ad_id: "ad-2", event_type: "impression", _count: { _all: 5 } },
    ];
  } } };
  const result = await internalAdStats(database, now);
  assert.deepEqual(result.by_ad, {
    "ad-1": { impressions: 12, clicks: 3 },
    "ad-2": { impressions: 5, clicks: 0 },
  });
});

test("only real ads and valid events can be recorded", async () => {
  const adId = "11111111-1111-4111-8111-111111111111";
  const saved = [];
  const database = {
    ads: { findUnique: async ({ where }) => where.id === adId ? { id: adId } : null },
    internal_ad_events: { create: async ({ data }) => saved.push(data) },
  };
  await recordInternalAdEvent({ ad_id: adId, event_type: "click", page_url: "/news", device: "mobile" }, database);
  assert.deepEqual(saved, [{ ad_id: adId, event_type: "click", page_url: "/news", device: "mobile" }]);
  await assert.rejects(recordInternalAdEvent({ ad_id: adId, event_type: "purchase" }, database), { code: "INVALID_AD_EVENT" });
  await assert.rejects(recordInternalAdEvent({ ad_id: "22222222-2222-4222-8222-222222222222", event_type: "click" }, database), { code: "AD_NOT_FOUND" });
});
