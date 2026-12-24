import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { saveLpEnquiry, LP_SOURCE } from "../src/lp-enquiry.mjs";
import { isLeadAutomationAllowed } from "../src/lead-automation.mjs";

const contact = () => ({
  action: "create", requestKey: randomUUID(), sessionKey: randomUUID(), name: "Test Student",
  email: "student@example.invalid", phone: "9000000001", consent: true, consentVersion: "2026-12-direct-v3",
  landingPath: "/lp/amity-university-all-campuses", collegeId: "amity-all", campusId: "amity-noida",
  course: "Bachelor of Pharmacy", attribution: { utm_source: "directory" },
});

test("campaign capture requires explicit consent, a published route and a matching campus", async () => {
  for (const invalid of [{ consent: false }, { landingPath: "/admin" }, { collegeId: "geu" }, { campusId: "unknown" }, { phone: "1234" }]) {
    await assert.rejects(saveLpEnquiry({}, { ...contact(), ...invalid }), { status: 400 });
  }
});

test("capture records the same lead in admissions reporting and the DekhoCampus CRM", async () => {
  let id;
  const rows = {};
  const db = { $transaction: fn => fn({
    $executeRaw: async (_sql, newId) => { id = newId; },
    $queryRaw: async () => [{ id }],
    leads: { create: ({ data }) => { rows.lead = data; } },
    landing_page_leads: { create: ({ data }) => { rows.landing = data; } },
  }) };
  const result = await saveLpEnquiry(db, contact());
  assert.equal(result.id, rows.lead.id);
  assert.equal(result.id, rows.landing.id);
  assert.equal(rows.lead.interested_college_slug, "amity-university-noida");
  assert.equal(rows.landing.landing_slug, "amity-university-all-campuses");
  assert.equal(rows.landing.utm_source, "directory");
  assert.equal(rows.lead.source_category, LP_SOURCE);
  assert.equal(isLeadAutomationAllowed(rows.lead), false);
});

test("edits require the original session and an active enquiry", async () => {
  const input = { ...contact(), id: randomUUID(), action: "preferences", state: "Delhi", city: "Delhi" };
  const run = (owns, consent) => saveLpEnquiry({ $transaction: fn => fn({
    $queryRaw: async () => owns ? [{ id: input.id }] : [],
    leads: { findUnique: async () => ({ source_category: LP_SOURCE, consent_terms_accepted: consent }) },
  }) }, input);
  await assert.rejects(run(false, true), { status: 404 });
  await assert.rejects(run(true, false), { status: 409 });
});
