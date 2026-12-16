import { cleanup, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { useSEO } from "./useSEO";

describe("useSEO structured data", () => {
  afterEach(() => {
    cleanup();
    document.querySelectorAll('script[type="application/ld+json"]').forEach((script) => script.remove());
  });

  it("replaces edge structured data with one client-owned page schema", () => {
    const edgeSchema = document.createElement("script");
    edgeSchema.type = "application/ld+json";
    edgeSchema.dataset.dcEdgeSchema = "";
    edgeSchema.text = JSON.stringify({ "@type": "NewsArticle", headline: "Edge headline" });
    document.head.appendChild(edgeSchema);

    renderHook(() => useSEO({
      title: "Client headline",
      canonical: "/news/client-headline",
      jsonLd: { "@context": "https://schema.org", "@type": "NewsArticle", headline: "Client headline" },
    }));

    expect(document.querySelector('script[data-dc-edge-schema]')).toBeNull();
    const schemas = document.querySelectorAll('script[type="application/ld+json"]');
    expect(schemas).toHaveLength(1);
    expect(schemas[0]).toHaveAttribute("id", "ld-json-page");
    expect(JSON.parse(schemas[0].textContent || "{}")).toMatchObject({
      "@type": "NewsArticle",
      headline: "Client headline",
    });
  });

  it("keeps an article's saved meta title exact after hydration", () => {
    renderHook(() => useSEO({ title: "JEE Main 2027 Registration Dates", description: "The saved article summary | DekhoCampus", exactTitle: true }));
    expect(document.title).toBe("JEE Main 2027 Registration Dates");
    expect(document.querySelector('meta[name="description"]')).toHaveAttribute("content", "The saved article summary | DekhoCampus");
  });

  it("keeps the social preview on the JPEG share route after hydration", () => {
    renderHook(() => useSEO({
      title: "Hammer Success Story",
      canonical: "/news/hammer-success-story",
      ogImage: "https://aws-origin.dekhocampus.com/storage/v1/object/public/admin-uploads/covers/hammer.webp",
    }));
    const expected = "https://dekhocampus.com/share-image/admin-uploads/covers/hammer.webp.jpg";
    expect(document.querySelector('meta[property="og:image"]')).toHaveAttribute("content", expected);
    expect(document.querySelector('meta[name="twitter:image"]')).toHaveAttribute("content", expected);
  });
});
