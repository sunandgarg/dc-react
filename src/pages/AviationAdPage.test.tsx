import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import AviationAdPage from "./AviationAdPage";
import { applyEdgeSeo, edgeSeoFor } from "../../public/edge-seo.js";

const seo = vi.fn();
vi.mock("@/hooks/useSEO", () => ({ useSEO: (value: unknown) => seo(value) }));
vi.mock("@/components/Navbar", () => ({ Navbar: () => <header /> }));
vi.mock("@/components/Footer", () => ({ Footer: () => <footer /> }));
vi.mock("@/components/LeadCaptureForm", () => ({ LeadCaptureForm: (props: Record<string, unknown>) => <div data-testid="aviation-lead-form" data-source={props.source} data-course={props.fixedCourse} data-location={String(props.requireLocation)} /> }));
vi.mock("@/lib/analytics", () => ({ trackEvent: vi.fn() }));

describe("aviation ad page", () => {
  beforeEach(() => seo.mockClear());

  it("shows the supplied creative, course guidance and an attributed two-step lead form", () => {
    render(<MemoryRouter><AviationAdPage /></MemoryRouter>);
    expect(screen.getByRole("heading", { name: "Aviation careers after Class 12" })).toBeInTheDocument();
    expect(screen.getByRole("img", { name: /DekhoCampus aviation careers creative/ })).toHaveAttribute("src", "/assets/aviation-careers-after-12.webp");
    expect(screen.getAllByTestId("aviation-lead-form")).toHaveLength(2);
    screen.getAllByTestId("aviation-lead-form").forEach((form) => {
      expect(form).toHaveAttribute("data-source", "aviation_paid");
      expect(form).toHaveAttribute("data-course", "Aviation");
      expect(form).toHaveAttribute("data-location", "true");
    });
    expect(screen.getByRole("link", { name: /Browse aviation courses/ })).toHaveAttribute("href", "/courses?stream=Aviation");
    expect(seo).toHaveBeenCalledWith(expect.objectContaining({ canonical: "/ad/aviation-after-12", robots: "noindex, follow, noarchive" }));
  });

  it("serves an explicit noindex aviation page instead of an unknown-route 404", () => {
    const metadata = edgeSeoFor(new URL("https://dekhocampus.com/ad/aviation-after-12"));
    expect(metadata).toMatchObject({
      title: "Aviation Careers After Class 12 | Explore Courses | DekhoCampus",
      canonical: "https://dekhocampus.com/ad/aviation-after-12",
      indexable: false,
      notFound: false,
      image: "https://dekhocampus.com/assets/aviation-careers-after-12.webp",
    });
    const html = applyEdgeSeo('<html lang="en"><head><title>Default</title></head><body><div id="root"></div></body></html>', metadata);
    expect(html).toContain('<meta name="robots" content="noindex, follow, noarchive">');
    expect(html).toContain('<link rel="canonical" href="https://dekhocampus.com/ad/aviation-after-12">');
    expect(html).toContain('<meta property="og:image" content="https://dekhocampus.com/assets/aviation-careers-after-12.webp">');
  });
});
