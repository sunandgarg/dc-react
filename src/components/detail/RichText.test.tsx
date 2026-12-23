import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { RichText } from "./RichText";

describe("RichText", () => {
  it("fills missing placement image alt text from captions or the page context", () => {
    const { container } = render(<RichText imageAltFallback="Example University placements" html={'<img src="/chart.png"><img src="/fair.png" title="Campus placement fair"><img src="/logos.png" alt="Recruiter logos">'} />);
    expect(Array.from(container.querySelectorAll("img")).map((img) => img.alt)).toEqual([
      "Example University placements", "Campus placement fair", "Recruiter logos",
    ]);
  });
  it("shows a plain note for retired CMS images while preserving working images and links", () => {
    const { container } = render(<RichText html={'<p><a href="/news/related"><img src="//cms.dekhocampus.com/assets/old.png" alt="Former notice"></a></p><p><img src="https://aws-origin.dekhocampus.com/storage/v1/object/public/admin-uploads/current.png" alt="Current notice"></p>'} />);
    expect(container.querySelector('img[src*="cms.dekhocampus.com/assets/"]')).toBeNull();
    expect(container.querySelector('a[href="/news/related"] [role="note"]')?.textContent).toBe("Image unavailable");
    expect(container.querySelector('img[alt="Current notice"]')).toHaveAttribute("src", "https://aws-origin.dekhocampus.com/storage/v1/object/public/admin-uploads/current.png");
  });
  it("removes spreadsheet widths while preserving scholarship table content", () => {
    const cols = "<col style='width:120px'>".repeat(16);
    const { container } = render(<RichText html={`<table style="width:1881px"><colgroup>${cols}</colgroup><tr><td colspan="4" style="width:700px;white-space:nowrap">Eligibility</td><td>90% and above</td></tr></table>`} />);
    const table = container.querySelector("table")!;
    expect(table.classList.contains("rt-imported-sheet")).toBe(true);
    expect(table.querySelector("colgroup")).toBeNull();
    expect(table.style.width).toBe("");
    expect(table.querySelector("td")?.style.whiteSpace).toBe("");
    expect(table.textContent).toContain("90% and above");
  });
  it("renders PDFs between content blocks with no native iframe dependency", () => {
    const { container } = render(<RichText html='<h2>Eligibility</h2><div class="doc-viewer" data-pdf="/paper.pdf" data-title="Official brochure"><a href="/paper.pdf">PDF</a></div><p>Next steps</p>' />);
    expect(screen.getByRole("heading", { name: "Eligibility" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "View PDF document" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Download PDF" })).toBeInTheDocument();
    expect(container.querySelector('a[href="/paper.pdf"]')).toBeNull();
    expect(screen.getByText("Next steps")).toBeInTheDocument();
    expect(container.querySelector("iframe")).toBeNull();
  });

  it("renders old image viewers and ignores unsafe document URLs", () => {
    render(<RichText html='<div class="doc-viewer" data-title="Paper"><img src="/page.jpg"></div><div class="doc-viewer" data-pdf="javascript:alert(1)"></div>' />);
    expect(screen.getByRole("img", { name: "Paper page 1" })).toHaveAttribute("src", "/page.jpg");
    expect(screen.queryByRole("button", { name: "View PDF document" })).toBeNull();
  });
  it("normalizes pasted font families including shorthand without changing other formatting", () => {
    const { container } = render(<RichText html={'<p style="font-family: Georgia !important; font-size: 20px; color: red; text-align: center">English</p><p style="font: italic 700 18px Georgia !important; line-height: 1.8">हिन्दी</p>'} />);
    const paragraphs = container.querySelectorAll("p");
    expect(paragraphs[0].style.fontFamily).toBe("");
    expect(paragraphs[0].style.fontSize).toBe("20px");
    expect(paragraphs[0].style.color).toBe("red");
    expect(paragraphs[0].style.textAlign).toBe("center");
    expect(paragraphs[1].style.fontFamily).toBe("");
    expect(paragraphs[1].getAttribute("style")).not.toContain("Georgia");
    expect(paragraphs[1].style.fontSize).toBe("18px");
    expect(paragraphs[1].style.fontWeight).toBe("700");
    expect(paragraphs[1].style.fontStyle).toBe("italic");
    expect(paragraphs[1].style.lineHeight).toBe("1.8");
  });

  it("decodes legacy encoded markup and wraps tables for mobile scrolling", () => {
    const encoded = "&amp;lt;p&amp;gt;Syllabus intro&amp;lt;/p&amp;gt;&amp;lt;table&amp;gt;&amp;lt;tbody&amp;gt;&amp;lt;tr&amp;gt;&amp;lt;td&amp;gt;Topic&amp;lt;/td&amp;gt;&amp;lt;/tr&amp;gt;&amp;lt;/tbody&amp;gt;&amp;lt;/table&amp;gt;";
    const { container } = render(<RichText html={encoded} />);

    expect(screen.getByText("Syllabus intro")).toBeInTheDocument();
    expect(screen.getByText("Topic")).toBeInTheDocument();
    expect(container.querySelector(".rt-table-wrap > table")).not.toBeNull();
    expect(container.querySelector(".rt-table-wrap")).toHaveAttribute("aria-label", "Scrollable article table");
    expect(container.querySelector(".rt-table-wrap .article-table-scroll-hint")).toHaveTextContent("Swipe to see all columns");
  });

  it("reuses an existing table wrapper instead of nesting scroll regions", () => {
    const { container } = render(<RichText html={'<div class="table-wrap"><table><tbody><tr><td>Eligibility</td></tr></tbody></table></div>'} />);
    expect(container.querySelectorAll(".table-wrap, .rt-table-wrap")).toHaveLength(1);
    expect(container.querySelector(".table-wrap")).toHaveAttribute("data-scrollable-table", "true");
    expect(container.querySelector(".table-wrap > table")).not.toBeNull();
  });

  it("renders non-HTML text as readable text instead of injecting markup", () => {
    render(<RichText html={"Eligibility varies by programme."} />);
    expect(screen.getByText("Eligibility varies by programme.")).toBeInTheDocument();
  });

  it("preserves article heading levels on the public page", () => {
    const { container } = render(<RichText html="<h2>Admissions overview</h2><p>Start here.</p><h3>Eligibility details</h3>" />);

    expect(container.querySelector("h2")?.textContent).toBe("Admissions overview");
    expect(container.querySelector("h3")?.textContent).toBe("Eligibility details");
  });

  it("preserves safe editor image size and alignment on public pages", () => {
    const { container } = render(
      <RichText html={'<img src="https://example.com/campus.webp" alt="Campus" data-width="60" data-align="right">'} />,
    );
    const image = container.querySelector("img") as HTMLImageElement;

    expect(image.dataset.width).toBe("60");
    expect(image.dataset.align).toBe("right");
    expect(image.style.width).toBe("60%");
    expect(image.style.marginLeft).toBe("auto");
    expect(image.style.marginRight).toBe("0px");
  });

  it("clamps unsafe image layout values", () => {
    const { container } = render(
      <RichText html={'<img src="https://example.com/campus.webp" data-width="500" data-align="sideways">'} />,
    );
    const image = container.querySelector("img") as HTMLImageElement;

    expect(image.dataset.width).toBe("100");
    expect(image.dataset.align).toBe("center");
    expect(image.style.marginLeft).toBe("auto");
    expect(image.style.marginRight).toBe("auto");
  });

  it("preserves safe hyperlinks and makes external links safe and visible", () => {
    const { container } = render(
      <RichText html={'<p>Read the <a href="https://example.com/guide"><strong style="color: black">admission guide</strong></a> or <a href="/colleges">browse colleges</a>.</p>'} />,
    );
    const links = container.querySelectorAll("a");

    expect(links).toHaveLength(2);
    expect(links[0]).toHaveAttribute("href", "https://example.com/guide");
    expect(links[0]).toHaveAttribute("target", "_blank");
    expect(links[0]).toHaveAttribute("rel", "noopener noreferrer");
    expect(links[0].querySelector("strong")).not.toHaveStyle({ color: "black" });
    expect(links[1]).toHaveAttribute("href", "/colleges");
    expect(links[1]).not.toHaveAttribute("target");
    expect(container.firstElementChild?.className).toContain("prose-a:underline");
  });

  it("removes unsafe hyperlink protocols", () => {
    const { container } = render(<RichText html={'<a href="javascript:alert(1)">Unsafe link</a>'} />);
    expect(container.querySelector("a")).not.toHaveAttribute("href");
  });

  it("unwraps links cloned across article blocks by an unclosed legacy anchor", () => {
    const { container } = render(
      <RichText
        html={'<p>Read the <a href="/news/valid">valid guide</a>.</p><p>He studied at <a href="/colleges/iit-delhi">IIT Delhi.</p><p>After graduating, he joined Microsoft.</p><h2>Career journey</h2><p>He later built his company.</p>'}
      />,
    );

    expect(container.querySelector('a[href="/news/valid"]')?.textContent).toBe("valid guide");
    const repairedLinks = container.querySelectorAll('a[href="/colleges/iit-delhi"]');
    expect(repairedLinks).toHaveLength(1);
    expect(repairedLinks[0].textContent).toBe("IIT Delhi.");
    expect(screen.getByText("Career journey").closest("a")).toBeNull();
    expect(screen.getByText("After graduating, he joined Microsoft.").closest("a")).toBeNull();
  });
});
