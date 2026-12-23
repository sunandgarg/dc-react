import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { CollegeDecisionRail } from "./CollegeDecisionRail";

vi.mock("@/components/ApplyButton", () => ({
  ApplyButton: ({ label }: { label: string }) => <button>{label}</button>,
}));
vi.mock("@/components/IITAlumniBadge", () => ({ IITAlumniBadge: () => null }));
vi.mock("@/components/YouTubeVideoButton", () => ({ YouTubeVideoButton: () => null }));

const college = { slug: "sample-college", name: "Sample College", rating: 0 };

describe("CollegeDecisionRail", () => {
  it("does not invent a deadline, weekly views or rating", () => {
    render(<CollegeDecisionRail college={college} />);

    expect(screen.getByText("Check current admission dates")).toBeInTheDocument();
    expect(screen.getByText("Explore Admission Options")).toBeInTheDocument();
    expect(screen.queryByText(/students viewed this college this week/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Closing in/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/4\.9 \/ 5\.0/)).not.toBeInTheDocument();
  });

  it("shows a recorded future deadline and rating", () => {
    const admission_deadline = new Date(Date.now() + 2 * 24 * 60 * 60 * 1000).toISOString();
    render(<CollegeDecisionRail college={{ ...college, rating: 4.3, admission_deadline }} />);

    expect(screen.getByText(/Published deadline in/)).toBeInTheDocument();
    expect(screen.getByText("Apply for Admission")).toBeInTheDocument();
    expect(screen.getByText(/DekhoCampus Rating: 4\.3 \/ 5\.0/)).toBeInTheDocument();
  });
});
