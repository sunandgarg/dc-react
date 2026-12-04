import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, useSearchParams } from "react-router-dom";
import { ScrollToTop } from "./ScrollToTop";

function SearchControls() {
  const [, setParams] = useSearchParams();
  return <>
    <button onClick={() => setParams({ record: "article-1" }, { replace: true, state: { preserveScroll: true } })}>Open article editor</button>
    <button onClick={() => setParams({ category: "news" })}>Change category</button>
  </>;
}

afterEach(() => { cleanup(); vi.restoreAllMocks(); });

it("keeps scroll position for editor navigation but resets it for normal filters", () => {
  const scrollTo = vi.spyOn(window, "scrollTo").mockImplementation(() => {});
  render(<MemoryRouter initialEntries={["/admin/articles"]}><ScrollToTop /><SearchControls /></MemoryRouter>);
  scrollTo.mockClear();
  fireEvent.click(screen.getByRole("button", { name: "Open article editor" }));
  expect(scrollTo).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "Change category" }));
  expect(scrollTo).toHaveBeenCalledWith({ top: 0, left: 0, behavior: "auto" });
});
