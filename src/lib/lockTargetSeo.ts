/**
 * Metadata for the preferred target tool landing page and shareable presets.
 * Presets prefill the same interactive form, so they canonicalize to the
 * landing page and are excluded from indexing.
 */

import { SITE_URL } from "@/lib/constant";

const SITE = SITE_URL;
const BRAND = "DekhoCampus";
const YEAR = new Date().getFullYear() + 1; // forward-looking SEO

// Token → expansion map for nicer titles
const TOKEN_MAP: Record<string, string> = {
  iit: "IIT",
  nit: "NIT",
  iiit: "IIIT",
  iim: "IIM",
  bits: "BITS",
  aiims: "AIIMS",
  nlsiu: "NLSIU",
  nalsar: "NALSAR",
  jipmer: "JIPMER",
  afmc: "AFMC",
  nift: "NIFT",
  nid: "NID",
  srcc: "SRCC",
  lsr: "LSR",
  jnu: "JNU",
  bhu: "BHU",
  du: "Delhi University",
  vit: "VIT",
  iiser: "IISER",
  iisc: "IISc",
  ipm: "IPM",
  mba: "MBA",
  mbbs: "MBBS",
  cse: "CSE",
  llb: "LL.B",
  bcom: "B.Com",
  bdes: "B.Des",
  bsc: "B.Sc",
  bba: "BBA",
  btech: "B.Tech",
};

const COURSE_TO_EXAMS: Record<string, string[]> = {
  cse: ["JEE Main", "JEE Advanced", "BITSAT"],
  btech: ["JEE Main", "JEE Advanced", "BITSAT"],
  mbbs: ["NEET UG"],
  llb: ["CLAT", "AILET"],
  mba: ["CAT", "XAT", "GMAT"],
  ipm: ["IPMAT", "JIPMAT"],
  bdes: ["UCEED", "NID DAT", "NIFT Entrance"],
  bba: ["IPMAT", "DU JAT", "SET"],
  bcom: ["CUET UG"],
  bsc: ["CUET UG", "IISER Aptitude Test", "KVPY"],
};

function pretty(slug: string): { title: string; college: string; course?: string } {
  const parts = slug.split("-").filter(Boolean);
  const mapped = parts.map((p) => TOKEN_MAP[p.toLowerCase()] || (p[0]?.toUpperCase() + p.slice(1)));
  // Heuristic: last token is course if it's a recognised course token
  const lastRaw = parts[parts.length - 1]?.toLowerCase() || "";
  const isCourse = lastRaw in COURSE_TO_EXAMS;
  const course = isCourse ? TOKEN_MAP[lastRaw] || lastRaw.toUpperCase() : undefined;
  const collegeParts = isCourse ? mapped.slice(0, -1) : mapped;
  const college = collegeParts.join(" ").trim() || mapped.join(" ");
  return { title: college + (course ? " " + course : ""), college, course };
}

export interface LockTargetSeo {
  title: string;
  description: string;
  keywords: string;
  canonical: string;
  ogImage: string;
  jsonLd: object[];
  hero: { college: string; course?: string };
}

export function buildLockTargetSeo(slug?: string): LockTargetSeo {
  if (!slug) {
    return {
      title: `🎯 Target with AI - Lock Your Dream College ${YEAR} | ${BRAND}`,
      description: `Tell our AI your dream college. Get a personalised ${YEAR} roadmap PDF - entrance exam, books, weekly plan, mock schedule and backup colleges. Free, GenZ-built.`,
      keywords: [
        "lock target",
        "dream college roadmap",
        "AI college mentor",
        "JEE roadmap",
        "NEET roadmap",
        "CUET roadmap",
        "CLAT roadmap",
        "CAT roadmap",
        `dream college ${YEAR}`,
        "how to crack IIT",
        "how to crack AIIMS",
        "how to crack IIM",
        "study plan class 11 12",
        "college predictor",
        "GenZ study plan",
        "free roadmap pdf",
      ].join(", "),
      canonical: `${SITE}/lock-target`,
      ogImage: `${SITE}/og-lock-target.jpg`,
      jsonLd: [
        {
          "@context": "https://schema.org",
          "@type": "WebApplication",
          name: "Target with AI - Lock Your Dream College",
          applicationCategory: "EducationApplication",
          operatingSystem: "Web",
          description: "AI-powered roadmap to your dream college with downloadable PDF.",
          offers: { "@type": "Offer", price: "0", priceCurrency: "INR" },
          url: `${SITE}/lock-target`,
        },
      ],
      hero: { college: "your dream college" },
    };
  }

  const p = pretty(slug);
  const exams = (p.course && COURSE_TO_EXAMS[p.course.toLowerCase()]) || [];
  const examPhrase = exams.length ? exams.slice(0, 2).join(" / ") : "the right entrance exam";
  const target = p.course ? `${p.college} ${p.course}` : p.college;

  const title = `${target} Roadmap ${YEAR} 🎯 Cut-off, Exam, Books & PDF | ${BRAND}`;
  const description = `Free AI roadmap to crack ${target} in ${YEAR}. ${examPhrase} target score, weekly study plan, best books, mock schedule, backup colleges & downloadable PDF - built for GenZ.`;

  const seedKeywords = [
    `${target} roadmap`,
    `how to get into ${p.college}`,
    `how to crack ${target}`,
    `${target} ${YEAR}`,
    `${p.college} cut off ${YEAR}`,
    `${p.college} eligibility`,
    `${p.college} preparation strategy`,
    `${target} study plan`,
    `${target} books`,
    `${p.college} admission process`,
    `dream college ${p.college}`,
    `is ${p.college} possible`,
    `${target} mock test plan`,
    `${target} class 11 plan`,
    `${target} class 12 plan`,
    `${target} dropper strategy`,
    ...exams.map((e) => `${e} preparation`),
    ...exams.map((e) => `${e} ${YEAR}`),
    "lock target",
    "AI college mentor",
    "free roadmap pdf",
  ];
  const keywords = Array.from(new Set(seedKeywords)).slice(0, 25).join(", ");

  const canonical = `${SITE}/lock-target`;
  const ogImage = `${SITE}/og-lock-target.jpg`;
  const jsonLd: object[] = [];

  return { title, description, keywords, canonical, ogImage, jsonLd, hero: { college: p.college, course: p.course } };
}
