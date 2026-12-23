import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { render } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import { Footer } from "./Footer";

vi.mock("@/components/QuickLinksBar", () => ({ QuickLinksBar: () => null }));
vi.mock("@/components/GlobalInternalAds", () => ({ GlobalInternalAds: () => null }));

describe("Footer ranking links", () => {
  it("links only to college listings handled by the Worker", () => {
    const worker = readFileSync(resolve(process.cwd(), "public/_worker.js"), "utf8");
    const collegeListings = worker.match(/const CURATED_LISTINGS = \{\s*colleges: \{([\s\S]*?)\n  \},\s*courses:/)?.[1];
    expect(collegeListings).toBeTruthy();
    const supportedPaths = new Set(
      [...collegeListings!.matchAll(/^\s*"([^"]+)": \{/gm)].map((match) => `/colleges/${match[1]}`),
    );

    const { container } = render(<MemoryRouter><Footer /></MemoryRouter>);
    const rankingLinks = [...container.querySelectorAll<HTMLAnchorElement>('footer a[href^="/colleges/top-"]')];
    expect(rankingLinks.length).toBeGreaterThan(10);
    for (const link of rankingLinks) {
      expect(supportedPaths.has(link.getAttribute("href") || ""), `${link.textContent} points to an unsupported route`).toBe(true);
    }
  });
});
