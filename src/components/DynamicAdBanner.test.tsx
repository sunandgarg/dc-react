import { render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { DynamicAdBanner } from "./DynamicAdBanner";

vi.mock("@/hooks/useAds", () => ({
  useAds: () => ({ data: {
    title: "Amity University Noida",
    subtitle: "Courses and campus life",
    cta_text: "Explore",
    link_url: "/colleges/amity-university-noida",
    bg_gradient: "from-blue-500 to-indigo-500",
    image_url: "legacy-public-assets/campus.jpg",
    variant: "horizontal",
  } }),
}));

it("makes the full Amity banner a direct official admissions link", () => {
  render(<DynamicAdBanner position="leaderboard" />);
  const ad = screen.getByRole("link", { name: /Amity Noida admissions/ });
  expect(ad).toHaveAttribute("href", "https://noida.amity.edu/admission-open/?utm_source=dekhocampus&utm_medium=website&utm_campaign=top_bar1");
  expect(ad).toHaveAttribute("data-ad-position", "leaderboard");
  expect(ad).toContainElement(screen.getByText("Apply now ↗"));
});
