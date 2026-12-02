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

it("makes the entire campus photo ad one link", () => {
  render(<DynamicAdBanner position="leaderboard" />);
  const ad = screen.getByRole("link", { name: /Amity University Noida/ });
  expect(ad).toHaveAttribute("href", "/colleges/amity-university-noida");
  expect(ad).toHaveAttribute("data-ad-position", "leaderboard");
  expect(ad).toContainElement(screen.getByText("Explore"));
  expect((ad as HTMLElement).style.backgroundImage).toContain("/storage/v1/object/public/legacy-public-assets/campus.jpg");
});
