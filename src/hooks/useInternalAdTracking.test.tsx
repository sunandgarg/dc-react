import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { useInternalAdTracking } from "./useInternalAdTracking";

const fetchMock = vi.fn().mockResolvedValue({ ok: true });
vi.stubGlobal("fetch", fetchMock);
vi.stubGlobal("matchMedia", () => ({ matches: false }));

let visible = true;
class TestObserver {
  constructor(private readonly callback: IntersectionObserverCallback) {}
  observe(target: Element) {
    this.callback([{ isIntersecting: visible, intersectionRatio: visible ? 0.5 : 0, target } as IntersectionObserverEntry], this as unknown as IntersectionObserver);
  }
  disconnect() {}
}
vi.stubGlobal("IntersectionObserver", TestObserver);

function Ad() {
  const { trackRef, trackClick } = useInternalAdTracking("11111111-1111-4111-8111-111111111111");
  return <a href="#ad" ref={trackRef} onClick={trackClick}>Test ad</a>;
}

afterEach(() => { fetchMock.mockClear(); visible = true; });

it("records one visible impression and a click with the ad ID", async () => {
  render(<Ad />);
  await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
  fireEvent.click(screen.getByRole("link", { name: "Test ad" }));
  await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
  const events = fetchMock.mock.calls.map(([, options]) => JSON.parse(options.body));
  expect(events.map((event) => event.event_type)).toEqual(["impression", "click"]);
  expect(events.every((event) => event.ad_id === "11111111-1111-4111-8111-111111111111")).toBe(true);
});

it("does not count an offscreen ad as an impression", () => {
  visible = false;
  render(<Ad />);
  expect(fetchMock).not.toHaveBeenCalled();
});
