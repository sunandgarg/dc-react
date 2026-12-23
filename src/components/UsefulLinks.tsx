import { Link } from "react-router-dom";
import type { ScrollSection } from "@/components/ScrollSpy";

interface UsefulLinksProps {
  type: "college" | "course" | "exam";
  name: string;
  shortName?: string;
  slug: string;
  state?: string;
  city?: string;
  category?: string;
  sections: ScrollSection[];
  courseGroups?: string[];
  topCourses?: { name: string; slug: string }[];
  directCourseUrl?: string;
}

const COURSE_GROUP_LINKS = [
  "B.Tech", "B.Sc", "M.Sc", "MBA", "BBA", "BCA", "MCA",
  "B.Com", "M.Com", "B.A", "M.A", "Ph.D", "B.Des", "LLB",
];

// Only these location listings are backed by a real, record-aware route in
// public/_worker.js. Do not construct top-{course}-colleges-in-{place} slugs
// from arbitrary college locations: those paths return 404.
const CURATED_LOCATION_LISTINGS: Record<string, { location: string; links: { label: string; href: string }[] }> = {
  "delhi ncr": { location: "Delhi NCR", links: [
    { label: "Engineering colleges", href: "/colleges/top-engineering-colleges-in-delhi-ncr" },
    { label: "MBA colleges", href: "/colleges/top-mba-colleges-in-delhi-ncr" },
  ] },
  bangalore: { location: "Bangalore", links: [
    { label: "Engineering colleges", href: "/colleges/top-engineering-colleges-in-bangalore" },
    { label: "MBA colleges", href: "/colleges/top-mba-colleges-in-bangalore" },
  ] },
  pune: { location: "Pune", links: [
    { label: "Engineering colleges", href: "/colleges/top-engineering-colleges-in-pune" },
  ] },
  hyderabad: { location: "Hyderabad", links: [
    { label: "Engineering colleges", href: "/colleges/top-engineering-colleges-in-hyderabad" },
  ] },
  mumbai: { location: "Mumbai", links: [
    { label: "MBA colleges", href: "/colleges/top-mba-colleges-in-mumbai" },
  ] },
  karnataka: { location: "Karnataka", links: [
    { label: "Medical colleges", href: "/colleges/top-medical-colleges-in-karnataka" },
  ] },
};

export function UsefulLinks({
  type, name, shortName, slug, state, city, category,
  sections, courseGroups, topCourses, directCourseUrl,
}: UsefulLinksProps) {
  const displayName = shortName || name;
  const locationKey = [city, state]
    .filter((value): value is string => Boolean(value?.trim()))
    .map((value) => value.trim().toLowerCase().replace(/\s+/g, " "))
    .find((value) => Object.hasOwn(CURATED_LOCATION_LISTINGS, value));
  const curatedLocation = locationKey ? CURATED_LOCATION_LISTINGS[locationKey] : undefined;

  const knowMoreLinks = sections.slice(0, 8).map((s) => ({
    label: s.label,
    sectionId: s.id,
  }));

  const courseGroupLinks = (courseGroups || COURSE_GROUP_LINKS).slice(0, 12).map((cg) => ({
    label: cg,
    href: `/courses?group=${encodeURIComponent(cg)}`,
  }));

  const topCourseLinks = (topCourses || []).slice(0, 8).map((c) => ({
    label: c.name,
    href: `/courses/${c.slug}`,
  }));

  const locationCourseLinks = type === "college" && !directCourseUrl ? curatedLocation?.links || [] : [];

  const scrollToSection = (sectionId: string) => {
    const el = document.getElementById(sectionId);
    if (el) {
      const y = Math.max(0, el.getBoundingClientRect().top + window.scrollY - 150);
      window.scrollTo({ top: y, behavior: "smooth" });
      window.history.replaceState(null, "", `/${type}s/${slug}/${sectionId}`);
    }
  };

  return (
    <section className="bg-card rounded-2xl border border-border p-5 mt-6">
      <h2 className="text-lg font-bold text-foreground mb-5">Useful Links</h2>
      <div className="grid sm:grid-cols-2 gap-6">
        <div>
          <h3 className="text-sm font-semibold text-foreground mb-3">
            Know more about {displayName}
          </h3>
          <div className="flex flex-wrap gap-2">
            {knowMoreLinks.map((l) => (
              <button
                key={l.sectionId}
                onClick={() => scrollToSection(l.sectionId)}
                className="text-xs text-primary hover:underline bg-primary/5 px-2.5 py-1.5 rounded-lg cursor-pointer"
              >
                {l.label}
              </button>
            ))}
          </div>
        </div>

        {type === "college" && (
          <div>
            <h3 className="text-sm font-semibold text-foreground mb-3">
              Top Course Group Offered by {displayName}
            </h3>
            <div className="flex flex-wrap gap-2">
              {courseGroupLinks.map((l) => (
                <Link
                  key={l.label}
                  to={directCourseUrl || l.href}
                  className="text-xs text-primary hover:underline bg-primary/5 px-2.5 py-1.5 rounded-lg"
                >
                  {l.label}
                </Link>
              ))}
            </div>
          </div>
        )}

        {type === "college" && topCourseLinks.length > 0 && (
          <div>
            <h3 className="text-sm font-semibold text-foreground mb-3">
              Top Courses Offered in {displayName}
            </h3>
            <div className="flex flex-wrap gap-2">
              {topCourseLinks.map((l) => (
                <Link
                  key={l.href}
                  to={directCourseUrl || l.href}
                  className="text-xs text-primary hover:underline bg-primary/5 px-2.5 py-1.5 rounded-lg"
                >
                  {l.label}
                </Link>
              ))}
            </div>
          </div>
        )}

        {locationCourseLinks.length > 0 && (
          <div>
            <h3 className="text-sm font-semibold text-foreground mb-3">
              Explore colleges in {curatedLocation?.location}
            </h3>
            <div className="flex flex-wrap gap-2">
              {locationCourseLinks.map((l) => (
                <Link
                  key={l.label}
                  to={l.href}
                  className="text-xs text-primary hover:underline bg-primary/5 px-2.5 py-1.5 rounded-lg"
                >
                  {l.label} in {curatedLocation?.location}
                </Link>
              ))}
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
