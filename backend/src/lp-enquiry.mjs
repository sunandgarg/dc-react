import { createHash, randomUUID } from "node:crypto";
import colleges from "../assets/lp-colleges.json" with { type: "json" };

const byId = new Map(colleges.map(college => [college.id, college]));
const landingPaths = new Set(["/lp", ...colleges.map(college => college.route)]);
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
export const LP_SOURCE = "lp_direct_enquiry";
const consentVersion = "2026-12-direct-v3";
const consentText = "I agree to receive a phone or email reply about my enquiry. I confirm I am 18 or older and agree to the Privacy Policy and Terms of Use.";
const trackingKeys = ["utm_source", "utm_medium", "utm_campaign", "utm_content", "utm_term", "gclid", "fbclid"];

function reject(message, status = 400) {
  throw Object.assign(new Error(message), { status, code: "LP_ENQUIRY" });
}
function field(value, max, min = 0) {
  const text = typeof value === "string" ? value.trim() : "";
  if (text.length < min || text.length > max) reject("Please check your enquiry details and try again.");
  return text || null;
}
function choice(input) {
  const college = byId.get(input.collegeId);
  const campus = byId.get(input.campusId);
  if (input.collegeId && !college) reject("Choose a college from the list.");
  if (input.campusId && (!campus || college?.id !== "amity-all" || campus.id === "amity-all" || !campus.id.startsWith("amity-"))) {
    reject("Choose an available campus.");
  }
  return campus || college;
}
function contact(input) {
  const name = field(input.name, 120, 2);
  const email = field(input.email, 254, 3).toLowerCase();
  const phone = field(input.phone, 10, 10);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email) || !/^[6-9]\d{9}$/.test(phone)) reject("Enter a valid email and Indian mobile number.");
  if (input.consent !== true || input.consentVersion !== consentVersion) reject("Please accept the contact terms before submitting.");
  return { name, email, phone };
}
function studyInterest(college, course) {
  return {
    interested_college_slug: college?.route.split("/").at(-1) || null,
    current_situation: course,
    initial_query: [college?.name, course].filter(Boolean).join(" | ") || "College admission guidance",
  };
}

// Ownership stays outside the public REST models. A retry of the same form uses the original lead.
export async function ensureLpEnquiryReceipts(db) {
  await db.$executeRawUnsafe(
    "CREATE TABLE IF NOT EXISTS lp_enquiry_receipts (id CHAR(36) NOT NULL PRIMARY KEY, owner_hash CHAR(64) NOT NULL, request_key CHAR(36) NOT NULL, UNIQUE KEY lp_owner_request (owner_hash, request_key)) ENGINE=InnoDB"
  );
}

export async function saveLpEnquiry(db, input) {
  if (!input || typeof input !== "object" || !uuid.test(input.sessionKey || "") || input.website) reject("Invalid enquiry session.");
  const owner = createHash("sha256").update(input.sessionKey).digest("hex");
  const action = input.action;
  if (action === "withdraw") {
    if (input.scope !== "all") reject("Unknown contact preference.");
    return db.$transaction(async tx => {
      const receipts = await tx.$queryRaw`SELECT id FROM lp_enquiry_receipts WHERE owner_hash = ${owner} FOR UPDATE`;
      const ids = receipts.map(row => row.id);
      if (!ids.length) return { success: true, count: 0 };
      const where = { id: { in: ids } };
      const result = await tx.leads.updateMany({
        where: { ...where, source_category: LP_SOURCE, consent_terms_accepted: true },
        data: { consent_terms_accepted: false, status: "do_not_contact", updated_at: new Date() },
      });
      await tx.landing_page_leads.updateMany({ where, data: { consent: false } });
      return { success: true, count: result.count };
    });
  }

  if (!["create", "contact", "preferences"].includes(action)) reject("Unknown enquiry action.");
  if (action === "create" ? !uuid.test(input.requestKey || "") : !uuid.test(input.id || "")) reject("Invalid enquiry reference.");
  const identity = action === "preferences" ? null : contact(input);
  const college = choice(input);
  const course = field(input.course, 240, action === "preferences" ? 2 : 0);
  const city = action === "preferences" ? field(input.city, 100, 2) : null;
  const state = action === "preferences" ? field(input.state, 100, 2) : null;
  if (action === "create" && !landingPaths.has(input.landingPath)) reject("Unknown admissions page.");
  const tags = Object.fromEntries(trackingKeys.map(key => [key, field(input.attribution?.[key], 150)]));

  return db.$transaction(async tx => {
    let id = input.id;
    if (action === "create") {
      const newId = randomUUID();
      await tx.$executeRaw`INSERT INTO lp_enquiry_receipts (id, owner_hash, request_key) VALUES (${newId}, ${owner}, ${input.requestKey}) ON DUPLICATE KEY UPDATE id = id`;
      const [receipt] = await tx.$queryRaw`SELECT id FROM lp_enquiry_receipts WHERE owner_hash = ${owner} AND request_key = ${input.requestKey} FOR UPDATE`;
      id = receipt.id;
      if (id === newId) {
        const path = input.landingPath;
        const pageUrl = "https://dekhocampus.com" + path;
        await tx.leads.create({ data: {
          id, ...identity, ...studyInterest(college, course), site_scope: "dekhocampus", source: "lp_admissions",
          source_category: LP_SOURCE, program_mode: "regular", status: "new", page_url: pageUrl,
          cta: "Request admission guidance", consent_terms_accepted: true, consent_at: new Date(),
          consent_text: consentText + " (" + consentVersion + ")", utm_source: tags.utm_source,
          utm_medium: tags.utm_medium, utm_campaign: tags.utm_campaign,
        } });
        await tx.landing_page_leads.create({ data: {
          id, ...identity, ...tags, landing_slug: path.split("/").at(-1), page_url: pageUrl, course, consent: true,
        } });
        return { success: true, id };
      }
    } else {
      const owned = await tx.$queryRaw`SELECT id FROM lp_enquiry_receipts WHERE id = ${id} AND owner_hash = ${owner} FOR UPDATE`;
      if (!owned.length) reject("This enquiry is unavailable in this session.", 404);
    }
    const lead = await tx.leads.findUnique({ where: { id }, select: { consent_terms_accepted: true, source_category: true } });
    if (!lead || lead.source_category !== LP_SOURCE) reject("This enquiry is unavailable.", 404);
    if (!lead.consent_terms_accepted) reject("Contact was switched off for this enquiry.", 409);
    if (action !== "create") {
      const changes = action === "contact" ? identity : { state, city };
      await tx.leads.update({ where: { id }, data: { ...changes, ...studyInterest(college, course), updated_at: new Date() } });
      await tx.landing_page_leads.update({ where: { id }, data: { ...changes, course } });
    }
    return { success: true, id };
  });
}
