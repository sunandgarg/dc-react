// Keep this client predicate in parity with isSubstantiveExamTab in
// public/edge-seo.js. That module also gates both sitemap generators.
const TAB_FIELDS: Record<string, string[]> = {
  application: ["application_process"],
  eligibility: ["eligibility"],
  pattern: ["exam_pattern"],
  preparation: ["preparation_tips"],
  "admit-card": ["center_content"],
  "answer-key": ["question_paper"],
  results: ["result_content"],
  counselling: ["counselling_content"],
  cutoff: ["cutoff_content"],
};

const text = (value: unknown) => String(value || "")
  .replace(/<(script|style|iframe|object|embed|form)\b[\s\S]*?<\/\1>/gi, " ")
  .replace(/<[^>]*>/g, " ")
  .replace(/&(?:nbsp|amp);/gi, " ")
  .replace(/\s+/g, " ")
  .trim();

const realDate = (value: unknown) => {
  const date = String(value || "").trim();
  return Boolean(date && /\d/.test(date) && !/^(?:tba|tbd|n\/?a|not announced|to be announced|coming soon|pending|--?)$/i.test(date));
};

function parseArray(value: unknown): unknown[] {
  if (typeof value === "string") {
    try { value = JSON.parse(value); } catch { return []; }
  }
  return Array.isArray(value) ? value : [];
}

function validPaperUrl(value: unknown) {
  const raw = String(value || "").trim();
  if (!raw || raw === "#") return false;
  try {
    const url = new URL(raw, "https://dekhocampus.com");
    return ["http:", "https:"].includes(url.protocol) && !url.username && !url.password;
  } catch { return false; }
}

export function isSubstantiveExamTab(exam: Record<string, unknown> | null | undefined, tab: string | undefined) {
  if (!exam || !tab) return false;
  if (tab === "colleges" || tab === "faq") return true;
  if (tab === "overview" || tab === "highlights") return false;
  if (tab === "sample-paper") {
    return Boolean((exam.sample_paper_url && validPaperUrl(exam.sample_paper_url)) ||
      parseArray(exam.question_papers).some((paper) => {
        const item = paper as Record<string, unknown>;
        return item && text(item.label) && validPaperUrl(item.url);
      }));
  }
  if (tab === "dates") {
    if (text(exam.dates_content)) return true;
    const explicit = parseArray(exam.important_dates).filter((entry) => {
      const item = entry as Record<string, unknown>;
      return item && text(item.event || item.label) && realDate(item.date);
    });
    if (explicit.length) return true;
    return [exam.application_start_date, exam.application_end_date, exam.exam_date, exam.result_date].some(realDate);
  }
  if (tab === "syllabus") {
    const items = parseArray(exam.syllabus).filter((item): item is string => typeof item === "string" && !!text(item));
    return items.length > 0;
  }
  const fields = TAB_FIELDS[tab];
  if (!fields?.length) return false;
  return fields.some((field) => Boolean(text(exam[field])));
}
