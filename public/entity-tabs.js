// Keep the public entity sections recognised by the Pages Worker and the
// backend HTML renderer in one place. An unknown tab must be a real 404.
export const ENTITY_DETAIL_TABS = Object.freeze({
  colleges: Object.freeze(["overview", "highlights", "courses", "admissions", "placements", "cutoff", "rankings", "infrastructure", "gallery", "faculty", "recruiters", "scholarships", "hostel", "compare", "faq", "news"]),
  courses: Object.freeze(["overview", "highlights", "eligibility", "syllabus", "fees", "admission", "career", "placements", "specializations", "top-exams", "top-colleges", "cutoff", "faq"]),
  exams: Object.freeze(["overview", "highlights", "dates", "application", "eligibility", "syllabus", "pattern", "preparation", "admit-card", "answer-key", "results", "counselling", "cutoff", "colleges", "faq", "sample-paper"]),
});

export function isKnownEntityTab(type, tab) {
  return Object.hasOwn(ENTITY_DETAIL_TABS, type) && ENTITY_DETAIL_TABS[type].includes(tab);
}
