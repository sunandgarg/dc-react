import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { EntityConversionHero } from "./EntityConversionHero";
import { DetailDecisionPath } from "./DetailDecisionPath";

afterEach(cleanup);
const base = { id: "course-title", title: "B.Tech", eyebrow: "Your course. Your next step.", description: "Explore eligibility and college choices.", badges: <span>Engineering</span>, help: "Get help choosing your next step." };

describe("course and exam conversion hero", () => {
  it("keeps the enquiry action usable and the entity heading before optional imagery", () => {
    const enquire = vi.fn();
    const { container } = render(<EntityConversionHero {...base} fullName="Bachelor of Technology" imageUrl="/course.webp" actions={<button onClick={enquire}>Get guidance</button>} resources={<a href="#syllabus">Explore syllabus</a>} />);
    fireEvent.click(screen.getByRole("button", { name: "Get guidance" }));
    expect(enquire).toHaveBeenCalledOnce();
    expect(screen.getByRole("region", { name: "B.Tech" })).toBeInTheDocument();
    const heading = screen.getByRole("heading", { level: 1, name: "B.Tech" });
    const image = screen.getByRole("img", { name: "B.Tech" });
    expect(heading.compareDocumentPosition(image) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(container.querySelectorAll("h1")).toHaveLength(1);
    expect(screen.getByRole("link", { name: "Explore syllabus" })).toHaveAttribute("href", "#syllabus");
  });
  it("handles missing imagery and avoids duplicating the full name", () => {
    render(<EntityConversionHero {...base} fullName="B.Tech" actions={<button>Get guidance</button>} />);
    expect(screen.queryByRole("img")).not.toBeInTheDocument();
    expect(screen.getAllByText("B.Tech")).toHaveLength(1);
  });
  it("leaves the strategy page as the only H1", () => {
    const { container } = render(<><h1>Exam preparation strategy</h1><EntityConversionHero {...base} title="JEE Main" headingLevel={2} actions={<button>Get exam guidance</button>} /></>);
    expect(container.querySelectorAll("h1")).toHaveLength(1);
    expect(screen.getByRole("heading", { level: 2, name: "JEE Main" })).toBeInTheDocument();
  });
  it("provides native links to the actual decision sections", () => {
    render(<DetailDecisionPath label="Plan your choice" items={[{ id: "eligibility", title: "Check eligibility", description: "Qualifications you need" }, { id: "fees", title: "Compare fees", description: "Plan your budget" }]} />);
    expect(screen.getByRole("navigation", { name: "Plan your choice" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Check eligibility/ })).toHaveAttribute("href", "#eligibility");
    expect(screen.getByRole("link", { name: /Compare fees/ })).toHaveAttribute("href", "#fees");
  });
});
