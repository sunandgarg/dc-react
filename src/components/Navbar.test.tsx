import { act, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, expect, it, vi } from "vitest";
import { Navbar } from "./Navbar";

vi.mock("@/hooks/useAuth", () => ({ useAuth: () => ({ user: null, isAdmin: false, canAccess: () => false }) }));
vi.mock("@/hooks/useUserProfile", () => ({ useUserProfile: () => ({}) }));
vi.mock("./AnnouncementBar", () => ({ AnnouncementBar: () => <div data-testid="announcement-bar" /> }));
vi.mock("./GlobalSearchBar", () => ({ GlobalSearchBar: () => null }));
vi.mock("./MegaMenu", () => ({ MegaMenu: () => <span>Desktop categories</span>, MobileMegaMenu: ({ onNavigate }: { onNavigate: () => void }) => <button onClick={onNavigate}>Mobile categories</button> }));
afterEach(() => vi.restoreAllMocks());

it("keeps the top ad slot off the homepage", () => {
  render(<MemoryRouter initialEntries={["/"]}><Navbar /></MemoryRouter>);
  expect(document.getElementById("global-internal-ad-top-anchor")).toBeNull();
  expect(screen.queryByTestId("announcement-bar")).not.toBeInTheDocument();
});

it("keeps the shared header without reserving an ad space on the JEE landing page", () => {
  render(<MemoryRouter initialEntries={["/ad/jee-main-2027"]}><Navbar /></MemoryRouter>);
  expect(screen.getByRole("img", { name: "DekhoCampus" })).toHaveClass("grayscale");
  expect(screen.getByRole("button", { name: "Toggle menu" })).toBeInTheDocument();
  expect(document.getElementById("global-internal-ad-top-anchor")).toBeNull();
  expect(document.getElementById("site-header")).toHaveClass("relative");
  expect(document.getElementById("site-header")).not.toHaveClass("sticky");
});

it("loads mobile categories on opening and enables desktop categories after resizing", async () => {
  let resize: () => void = () => undefined;
  const media = { matches: false, addEventListener: (_: string, listener: () => void) => { resize = listener; }, removeEventListener: vi.fn() };
  vi.spyOn(window, "matchMedia").mockReturnValue(media as unknown as MediaQueryList);
  render(<MemoryRouter initialEntries={["/news/example"]}><Navbar /></MemoryRouter>);
  expect(screen.getByTestId("announcement-bar")).toBeInTheDocument();
  expect(screen.getByRole("img", { name: "DekhoCampus" })).not.toHaveClass("grayscale");
  expect(document.getElementById("site-header")).toHaveClass("sticky");
  expect(document.getElementById("global-internal-ad-top-anchor")).not.toHaveClass("min-h-[62px]");
  expect(document.getElementById("global-internal-ad-top-anchor")).toHaveClass("news-article-top-ad");
  expect(screen.queryByText("Mobile categories")).not.toBeInTheDocument();
  expect(screen.queryByText("Desktop categories")).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Toggle menu" }));
  fireEvent.click(await screen.findByText("Mobile categories"));
  expect(screen.queryByText("Mobile categories")).not.toBeInTheDocument();
  act(() => { media.matches = true; resize(); });
  expect(await screen.findByText("Desktop categories")).toBeVisible();
});

it("keeps news ads in the normal page flow", () => {
  render(<MemoryRouter initialEntries={["/news/example"]}><Navbar /></MemoryRouter>);
  expect(document.getElementById("global-internal-ad-top-anchor")).not.toHaveClass("sticky", "max-md:sticky", "fixed");
});
