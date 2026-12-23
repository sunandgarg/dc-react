import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import { UsefulLinks } from "./UsefulLinks";

function renderLinks(city: string, state = "", directCourseUrl?: string) {
  render(
    <MemoryRouter>
      <UsefulLinks
        type="college"
        name="Sample College"
        slug="sample-college-123"
        city={city}
        state={state}
        sections={[{ id: "overview", label: "Overview" }]}
        directCourseUrl={directCourseUrl}
      />
    </MemoryRouter>,
  );
}

describe("UsefulLinks college location listings", () => {
  it("does not link an unknown place to generated top-college URLs that return 404", () => {
    renderLinks("West Kameng", "Arunachal Pradesh");
    expect(screen.getByRole("button", { name: "Overview" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: /Explore colleges in/ })).toBeNull();
    expect(document.querySelector('a[href^="/colleges/top-"]')).toBeNull();
  });

  it("shows only curated, Worker-backed listings for a supported location", () => {
    renderLinks("Bangalore", "Karnataka");
    expect(screen.getByRole("heading", { name: "Explore colleges in Bangalore" })).toBeInTheDocument();
    const links = [
      screen.getByRole("link", { name: "Engineering colleges in Bangalore" }),
      screen.getByRole("link", { name: "MBA colleges in Bangalore" }),
    ];
    const worker = readFileSync(resolve(process.cwd(), "public/_worker.js"), "utf8");
    for (const link of links) {
      const href = link.getAttribute("href") || "";
      const slug = href.split("/").at(-1);
      expect(worker).toContain(`"${slug}": {`);
    }
    expect(links.map((link) => link.getAttribute("href"))).toEqual([
      "/colleges/top-engineering-colleges-in-bangalore",
      "/colleges/top-mba-colleges-in-bangalore",
    ]);
  });

  it("uses a curated state when the city has no listing", () => {
    renderLinks("Noida", "Delhi NCR");
    expect(screen.getByRole("heading", { name: "Explore colleges in Delhi NCR" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "MBA colleges in Delhi NCR" })).toHaveAttribute("href", "/colleges/top-mba-colleges-in-delhi-ncr");
  });

  it("hides location listings on direct-admission pages", () => {
    renderLinks("Noida", "Delhi NCR", "https://noida.amity.edu/admission-open/");
    expect(screen.queryByRole("heading", { name: /Explore colleges in/ })).toBeNull();
  });
});
