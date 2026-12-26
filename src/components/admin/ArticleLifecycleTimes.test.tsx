import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { ArticleLifecycleTimes } from "./ArticleLifecycleTimes";

afterEach(cleanup);
const valueFor = (label: string) => within(screen.getByText(label).parentElement!).getByRole("definition");

describe("article lifecycle timestamps", () => {
  it("keeps creation, publication and edit dates distinct and formats all in IST", () => {
    render(<ArticleLifecycleTimes status="Published" created_at="2026-12-25T18:30:00Z" published_at="2026-12-26T04:35:00Z" updated_at="2026-12-26T12:26:00Z" />);
    expect(valueFor("Created:")).toHaveTextContent("26/12/2026, 12:00 AM IST");
    expect(valueFor("Published:")).toHaveTextContent("26/12/2026, 10:05 AM IST");
    expect(valueFor("Last updated:")).toHaveTextContent("26/12/2026, 05:56 PM IST");
    expect(valueFor("Published:").querySelector("time")).toHaveAttribute("datetime", "2026-12-26T04:35:00.000Z");
  });
  it("does not invent a publication date for legacy published articles", () => {
    render(<ArticleLifecycleTimes status="Published" created_at="2026-12-25T18:30:00Z" updated_at="2026-12-26T12:26:00Z" />);
    expect(valueFor("Published:")).toHaveTextContent("Not recorded");
    expect(valueFor("Published:").querySelector("time")).toBeNull();
  });
  it("shows a never-published draft clearly", () => {
    render(<ArticleLifecycleTimes status="Draft" published_at={null} />);
    expect(valueFor("Published:")).toHaveTextContent("Not published");
  });
  it("still shows the recorded publication after an article returns to draft", () => {
    render(<ArticleLifecycleTimes status="Draft" published_at="2026-12-26T04:35:00Z" />);
    expect(valueFor("Published:")).toHaveTextContent("26/12/2026, 10:05 AM IST");
  });
  it("handles missing or invalid saved dates without showing Invalid Date", () => {
    render(<ArticleLifecycleTimes status="Published" created_at="bad-date" updated_at={null} published_at="invalid" />);
    expect(screen.queryByText(/Invalid Date/)).not.toBeInTheDocument();
    expect(screen.getAllByText("Not recorded")).toHaveLength(3);
  });
});
