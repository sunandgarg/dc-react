import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import colleges from "../../public/lp/data/colleges.json" with { type: "json" };
import details from "./cards.json" with { type: "json" };

interface Card {
  city: string;
  region?: string;
  photo: string;
  width: number;
  height: number;
  widths: number[];
  logo: string;
  primary: string;
  accent: string;
  accentText: string;
  facts?: string[][];
  locations?: number;
}
const cards: Record<string, Card> = details;
const escape = (text: string | number) => String(text).replace(/[&<>"']/g, c =>
  ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

function cardFacts(id: string, card: Card): (string | number)[][] {
  if (card.facts) return card.facts;
  const groups: { courses: string[]; campusId?: string }[] = JSON.parse(
    readFileSync(resolve("public/lp/data/programmes", id + ".json"), "utf8"),
  );
  const listings = groups.reduce((count, group) => count + group.courses.length, 0);
  if (groups.length && groups.every(group => group.campusId)) {
    const states = new Set(groups.map(group => cards[group.campusId!].region));
    return [[listings, "Programme listings"], [groups.length, "Campuses listed"], [states.size, "States covered"]];
  }
  return [[listings, "Programmes listed"], [groups.length, "Study areas"],
    card.locations ? [card.locations, "Study locations"] : [card.region!, "State"]];
}

// Insert real links and images into the served HTML so browsing and discovery
// do not depend on client-side rendering.
export function admissionsDirectoryCards() {
  return colleges.map(({ id, name, route }) => {
    const card = cards[id];
    if (!card) throw new Error("Missing admissions directory card: " + id);
    const photo = "/lp/assets/responsive/" + card.photo;
    const srcset = card.widths.map(width =>
      photo.replace(/-\d+(?=-[a-f\d]{8}\.webp$)/, "-" + width) + " " + width + "w").join(", ");
    const brandClass = card.logo.startsWith("/lp/brand/") ? " lp-card-logo-colour" : "";
    const campusName = id === "amity-all" ? "Amity University Noida" : id === "uid" ? name + ", Ahmedabad" : name;
    const universityName = id.startsWith("amity-") ? "Amity University" : name;
    const facts = cardFacts(id, card).map(([value, label]) =>
      `<div><dt>${escape(label)}</dt><dd${label === "State" ? ' class="lp-card-place"' : ""}>${escape(value)}</dd></div>`).join("");
    const keywords = escape([id, card.region].filter(Boolean).join(" "));
    return `<article class="lp-college-card" data-college-card data-search="${keywords}" style="--lp-ink:${card.primary};--lp-accent:${card.accent};--lp-on-accent:${card.accentText}">
  <a class="lp-card-photo" href="${route}" aria-label="Explore ${escape(name)}">
    <img class="lp-card-campus" alt="${escape(campusName)} campus" src="${photo}" srcset="${srcset}" sizes="(min-width: 1024px) 390px, (min-width: 640px) 48vw, 94vw" width="${card.width}" height="${card.height}" loading="lazy" decoding="async">
    <img class="lp-card-logo${brandClass}" src="${escape(card.logo)}" alt="${escape(universityName)} logo" loading="lazy" decoding="async">
    <span class="lp-card-city"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M20 10c0 6-8 12-8 12S4 16 4 10a8 8 0 1 1 16 0Z"/><circle cx="12" cy="10" r="2.5"/></svg>${escape(card.city)}</span>
  </a>
  <div class="lp-card-body"><h3><a href="${route}">${escape(name)}</a></h3>
    <dl class="lp-card-facts">${facts}</dl>
    <div class="lp-card-actions"><a href="${route}">Explore college <span aria-hidden="true">↗</span></a><a class="lp-card-enquire" href="${route}#apply" aria-label="Enquire about ${escape(name)}">Enquire <span aria-hidden="true">→</span></a></div>
  </div>
</article>`;
  }).join("\n");
}
