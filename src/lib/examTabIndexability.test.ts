import { describe, expect, it } from "vitest";
import { isSubstantiveExamTab as edgeDecision } from "../../public/edge-seo.js";
import { isSubstantiveExamTab as clientDecision } from "./examTabIndexability";

const rich = "The authority published the complete section notice with specific instructions, candidate requirements and the official next step for this exam cycle.";

describe("exam section indexability parity", () => {
  it("agrees between initial HTML and hydrated React for filled and empty tabs", () => {
    const fixtures = [
      { result_content: rich },
      { result_content: "Results will be announced soon." },
      { question_paper: `The answer key is available. ${rich}` },
      { question_paper: rich },
      { center_content: `Download the admit card from the official portal. ${rich}` },
      { center_content: rich },
      { important_dates: [{ event: "Apply by", date: "20 December 2026" }, { event: "Exam", date: "15 January 2027" }] },
      { important_dates: [{ event: "Exam", date: "15 January 2027" }] },
      { important_dates: [{ label: "Exam date", date: "15 January 2027" }] },
      { syllabus: ["Physical chemistry and quantitative analysis", "Organic chemistry and reaction mechanisms", "Inorganic chemistry, elements and coordination compounds"] },
      { sample_paper_url: "https://issuer.example/paper.pdf" },
      { sample_paper_url: "#" },
      { cutoff_content: rich, summary_content: rich },
    ];
    for (const exam of fixtures) {
      for (const tab of ["overview", "highlights", "dates", "application", "eligibility", "syllabus", "pattern", "preparation", "admit-card", "answer-key", "results", "counselling", "cutoff", "colleges", "faq", "sample-paper"]) {
        expect(clientDecision(exam, tab), `${tab}: ${JSON.stringify(exam)}`).toBe(edgeDecision(exam, tab));
      }
    }
  });

  it("keeps mapped content, while consolidating empty and known duplicate routes", () => {
    expect(clientDecision({ result_content: rich }, "results")).toBe(true);
    expect(clientDecision({ result_content: "Results will be announced soon." }, "results")).toBe(true);
    expect(clientDecision({ result_content: "<p>&nbsp;</p>" }, "results")).toBe(false);
    expect(clientDecision({ cutoff_content: rich, summary_content: rich }, "cutoff")).toBe(true);
    expect(clientDecision({ important_dates: [{ event: "Apply by", date: "20 December 2026" }, { event: "Exam", date: "15 January 2027" }] }, "dates")).toBe(true);
    expect(clientDecision({ result_content: rich }, "overview")).toBe(false);
    expect(clientDecision({ result_content: rich }, "colleges")).toBe(true);
    expect(clientDecision({ result_content: rich }, "faq")).toBe(true);
  });
});
