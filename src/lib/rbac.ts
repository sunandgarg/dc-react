// Centralized RBAC capability matrix
export type AppRole = "admin" | "manager" | "content_head" | "content" | "content_writer" | "article_writer" | "editor" | "contributor" | "lead_push" | "user";
export type Module =
  | "articles" | "colleges" | "courses" | "exams" | "study_material"
  | "leads" | "users" | "integrations" | "backup" | "ads" | "banners"
  | "promoted_programs" | "featured" | "ai_providers" | "otp_providers"
  | "applications" | "referrals" | "careers" | "companies" | "placements"
  | "faculty" | "facilities" | "contacts" | "course_fees" | "partners" | "cat_universe"
  | "content" | "media" | "legal" | "sitemap" | "docs" | "authors" | "scholarships" | "jobs" | "faqs";

export type Action = "view" | "create" | "edit" | "edit_own" | "delete" | "publish";

// admin & manager defaults: full
const ALL: Action[] = ["view", "create", "edit", "edit_own", "delete"];
const VIEW: Action[] = ["view"];
const CREATE_ONLY: Action[] = ["view", "create"]; // can add but not change after save
const EDIT_OWN: Action[] = ["view", "create", "edit_own"]; // edit only their own
const NO_DELETE: Action[] = ["view", "create", "edit", "edit_own"];
const REVIEW_AND_PUBLISH: Action[] = ["view", "create", "edit", "edit_own", "publish"];

type Matrix = Record<AppRole, Partial<Record<Module, Action[]>>>;

export const CAPABILITIES: Matrix = {
  admin: Object.fromEntries(
    ([
      "articles","colleges","courses","exams","study_material","leads","users",
      "integrations","backup","ads","banners","promoted_programs","featured",
      "ai_providers","otp_providers","applications","referrals","careers",
      "companies","placements","faculty","facilities","contacts","course_fees",
      "partners","cat_universe","content","media","legal","sitemap","docs",
    ] as Module[]).map(m => [m, ALL])
  ),
  manager: {
    articles: REVIEW_AND_PUBLISH, colleges: REVIEW_AND_PUBLISH, courses: REVIEW_AND_PUBLISH, exams: REVIEW_AND_PUBLISH,
    study_material: REVIEW_AND_PUBLISH, leads: VIEW, applications: NO_DELETE, referrals: VIEW,
    ads: REVIEW_AND_PUBLISH, banners: REVIEW_AND_PUBLISH, promoted_programs: REVIEW_AND_PUBLISH, featured: REVIEW_AND_PUBLISH,
    careers: REVIEW_AND_PUBLISH, companies: REVIEW_AND_PUBLISH, placements: REVIEW_AND_PUBLISH, faculty: REVIEW_AND_PUBLISH,
    facilities: REVIEW_AND_PUBLISH, contacts: REVIEW_AND_PUBLISH, course_fees: REVIEW_AND_PUBLISH,
    partners: REVIEW_AND_PUBLISH, cat_universe: REVIEW_AND_PUBLISH, content: REVIEW_AND_PUBLISH, legal: REVIEW_AND_PUBLISH, sitemap: VIEW, docs: VIEW,
    media: NO_DELETE,
    authors: REVIEW_AND_PUBLISH, scholarships: REVIEW_AND_PUBLISH, jobs: REVIEW_AND_PUBLISH,
  },
  content_head: {
    articles: REVIEW_AND_PUBLISH,
    colleges: REVIEW_AND_PUBLISH,
    courses: REVIEW_AND_PUBLISH,
    exams: REVIEW_AND_PUBLISH,
    faqs: ALL,
    media: NO_DELETE,
  },
  content: {
    articles: NO_DELETE, colleges: NO_DELETE, courses: NO_DELETE, exams: NO_DELETE,
    study_material: NO_DELETE, careers: NO_DELETE, companies: NO_DELETE,
    placements: NO_DELETE, faculty: NO_DELETE, facilities: NO_DELETE,
    contacts: NO_DELETE, course_fees: NO_DELETE, content: NO_DELETE,
    promoted_programs: NO_DELETE, authors: NO_DELETE, scholarships: NO_DELETE,
    jobs: NO_DELETE,
    media: NO_DELETE,
  },
  content_writer: {
    articles: CREATE_ONLY, colleges: CREATE_ONLY, courses: CREATE_ONLY, exams: CREATE_ONLY,
  },
  article_writer: {
    articles: REVIEW_AND_PUBLISH,
    faqs: ALL,
    media: CREATE_ONLY,
  },
  editor: {
    articles: NO_DELETE, colleges: CREATE_ONLY, courses: VIEW, exams: VIEW,
    study_material: NO_DELETE, content: NO_DELETE, faculty: NO_DELETE, cat_universe: NO_DELETE,
  },
  contributor: {
    articles: EDIT_OWN, // can add new, edit only their own, never delete
  },
  lead_push: {
    leads: VIEW, // can see All Leads + Lead Push hub (path-gated in ProtectedRoute)
  },
  user: {},
};

export function highestRole(roles: AppRole[]): AppRole {
  const order: AppRole[] = ["admin", "manager", "content_head", "content", "content_writer", "article_writer", "editor", "contributor", "lead_push", "user"];
  return order.find(r => roles.includes(r)) ?? "user";
}

export function can(roles: AppRole[], module: Module, action: Action): boolean {
  for (const r of roles) {
    const allowed = CAPABILITIES[r]?.[module];
    if (allowed?.includes(action)) return true;
  }
  return false;
}

// Convenience: any-action access (used to show/hide nav items)
export function canAccessModule(roles: AppRole[], module: Module): boolean {
  return roles.some(r => !!CAPABILITIES[r]?.[module]?.length);
}
