import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { ArticleContentLinksPanel } from "@/components/admin/ArticleContentLinksPanel";
import { applyArticleContentLinks, defaultArticleLinkLeadForm, listArticleContentLinks } from "./articleContentLinks";

const html = '<p>Read <a href="/exams"><strong>exam guide</strong></a> and <a href="https://example.org/apply" data-lead-capture="true">apply here</a>.</p>';

describe("article content links", () => {
  it("lists embedded links and changes their destinations and lead settings together", () => {
    const links = listArticleContentLinks(html);
    expect(links).toEqual([
      { index: 0, text: "exam guide", href: "/exams", mode: "default" },
      { index: 1, text: "apply here", href: "https://example.org/apply", mode: "require" },
    ]);
    const changed = applyArticleContentLinks(html, [
      { ...links[0], href: "/exams/jee-main", mode: "require" },
      { ...links[1], href: "https://example.org/new", mode: "direct" },
    ]);
    expect(changed).toContain('<a href="/exams/jee-main" data-lead-capture="true"><strong>exam guide</strong></a>');
    expect(changed).toContain('<a href="https://example.org/new" data-no-lead-gate="true">apply here</a>');
    expect(changed).toContain("Read ");
  });

  it("rejects malformed destinations before changing the article", () => {
    const links = listArticleContentLinks(html);
    expect(() => applyArticleContentLinks(html, [{ ...links[0], href: "javascript:alert(1)" }, links[1]])).toThrow("Enter a valid URL");
    expect(() => applyArticleContentLinks(html, [{ ...links[0], href: "https://" }, links[1]])).toThrow("Enter a valid URL");
    expect(() => applyArticleContentLinks(html, [links[0]])).toThrow("Article links changed");
  });

  it("shows whether the default rule requires a form", () => {
    expect(defaultArticleLinkLeadForm("/exams")).toBe(true);
    expect(defaultArticleLinkLeadForm("https://example.org/apply")).toBe(true);
    expect(defaultArticleLinkLeadForm("/files/paper.pdf")).toBe(true);
    expect(defaultArticleLinkLeadForm("https://youtube.com/watch?v=1")).toBe(true);
    expect(defaultArticleLinkLeadForm("mailto:admissions@example.org")).toBe(true);
    expect(defaultArticleLinkLeadForm("#dates")).toBe(false);
    expect(defaultArticleLinkLeadForm("/exams", "/news/amity-noida-bca-admissions-2027")).toBe(false);
  });

  it("shows the existing Amity exception as a direct link even when set to require", () => {
    render(<ArticleContentLinksPanel value={html} onChange={vi.fn()} articlePath="/news/amity-noida-bca-admissions-2027" directPage />);
    fireEvent.click(screen.getByRole("button", { name: "Manage links" }));
    expect(screen.getAllByText("Visitor sees: direct link")).toHaveLength(2);
  });

  it("applies multiple edited links to the article draft in one action", () => {
    const onChange = vi.fn();
    render(<ArticleContentLinksPanel value={html} onChange={onChange} />);
    fireEvent.click(screen.getByRole("button", { name: "Manage links" }));
    fireEvent.change(screen.getByRole("textbox", { name: "Destination URL for exam guide" }), { target: { value: "/exams/jee-main" } });
    fireEvent.change(screen.getByRole("combobox", { name: "Lead form for exam guide" }), { target: { value: "require" } });
    fireEvent.change(screen.getByRole("combobox", { name: "Lead form for apply here" }), { target: { value: "direct" } });
    fireEvent.click(screen.getByRole("button", { name: "Apply all link changes" }));
    expect(onChange).toHaveBeenCalledOnce();
    expect(onChange.mock.calls[0][0]).toContain('href="/exams/jee-main" data-lead-capture="true"');
    expect(onChange.mock.calls[0][0]).toContain('data-no-lead-gate="true"');
  });
});
