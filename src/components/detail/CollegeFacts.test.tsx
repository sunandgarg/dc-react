import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { CollegeTrustBento } from "./CollegeTrustBento";
import { CollegeAIInsight } from "./CollegeAIInsight";

const college = {
  name: "Sample College",
  short_name: "Sample College",
  rating: 0,
  placement: "",
  type: "",
  category: "",
  location: "",
};

describe("college fact displays", () => {
  it("marks an absent rating and placement as unpublished", () => {
    render(<CollegeTrustBento college={college} />);

    expect(screen.getAllByText("Not published").length).toBeGreaterThanOrEqual(2);
    expect(screen.queryByText("4.9/5")).not.toBeInTheDocument();
    expect(screen.queryByText("4.2/5")).not.toBeInTheDocument();
  });

  it("uses a neutral snapshot instead of unsupported fit and urgency claims", () => {
    render(<CollegeAIInsight college={college} />);

    expect(screen.getByText("College snapshot")).toBeInTheDocument();
    expect(screen.getByText(/Check the current programme, eligibility, fee and admission details/)).toBeInTheDocument();
    expect(screen.queryByText(/seats fill fast/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/strong fit/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/4\.9\/5/)).not.toBeInTheDocument();
  });

  it("still displays a recorded rating, package and admin summary", () => {
    const recorded = { ...college, rating: 4.3, placement: "₹5 LPA", type: "Public University", ai_summary: "Officially recorded summary." };
    const view = render(<CollegeTrustBento college={recorded} />);
    expect(screen.getByText("4.3/5")).toBeInTheDocument();
    expect(screen.getByText("₹5 LPA")).toBeInTheDocument();

    view.rerender(<CollegeAIInsight college={recorded} />);
    expect(screen.getByText("Officially recorded summary.")).toBeInTheDocument();
    expect(screen.getByText("DekhoCampus AI Insight")).toBeInTheDocument();
  });
});
