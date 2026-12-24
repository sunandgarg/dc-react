import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { JSDOM, VirtualConsole } from "jsdom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const html = readFileSync("lp.html", "utf8");
const script = readFileSync("public/lp/campaign.js", "utf8");

describe("admissions campaign contact form", () => {
  let page: JSDOM;
  let form: HTMLFormElement;
  const post = vi.fn();
  function input(name: string) {
    return form.elements.namedItem(name) as HTMLInputElement;
  }
  function submit() {
    form.dispatchEvent(new page.window.Event("submit", { bubbles: true, cancelable: true }));
  }

  beforeEach(() => {
    page = new JSDOM(html, { url: "https://dekhocampus.com/lp", runScripts: "outside-only", virtualConsole: new VirtualConsole() });
    const win = page.window;
    win.crypto.randomUUID = randomUUID;
    win.AbortSignal.timeout = () => new win.AbortController().signal;
    win.matchMedia = () => ({ matches: false, addEventListener() {} });
    win.HTMLElement.prototype.scrollIntoView = () => {};
    post.mockReset().mockResolvedValue({ ok: true, json: async () => ({ success: true, id: "same-lead" }) });
    win.fetch = post;
    win.eval(script);
    form = win.document.querySelector("form[data-enquiry]");
    input("name").value = "अदिति शर्मा";
    input("email").value = "admissions@example.invalid";
    input("contactConsent").checked = true;
  });
  afterEach(() => page.window.close());

  it.each(["9876500001", "+91 98765-00001", "919876500001", "0091 9876500001", "09876500001"])(
    "sends the complete national number for %s and accepts an Indian-script name", async value => {
      input("phone").value = value;
      submit();
      expect(post).toHaveBeenCalledTimes(1);
      expect(JSON.parse(post.mock.calls[0][1].body)).toMatchObject({ name: "अदिति शर्मा", phone: "9876500001" });
      await vi.waitFor(() => expect(form.elements.namedItem("state")).toBeTruthy());
    }
  );
  it.each(["98765000019", "+91 98765000019", "98765", "98765abc00001"])(
    "keeps invalid input available for correction and sends no lead for %s", value => {
      input("phone").value = value;
      submit();
      expect(input("phone").value).toBe(value);
      expect(input("phone").getAttribute("aria-invalid")).toBe("true");
      expect(post).not.toHaveBeenCalled();
    }
  );
  it("lets the visitor retry an unsuccessful edit on the same lead", async () => {
    const conversions: unknown[] = [];
    page.window.document.addEventListener("dc:admissions-lead-saved", event => conversions.push((event as CustomEvent).detail));
    input("phone").value = "9876500001";
    submit();
    await vi.waitFor(() => expect(form.querySelector(".local-back")).toBeTruthy());
    (form.querySelector(".local-back") as HTMLButtonElement).click();
    post.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    input("name").value = "Aditi Sharma";
    submit();
    await vi.waitFor(() => expect(form.querySelector(".enquiry-feedback")?.textContent).toContain("could not confirm your contact changes"));
    submit();
    const changes = post.mock.calls.slice(1).map(call => JSON.parse(call[1].body));
    expect(changes.map(change => [change.action, change.id])).toEqual([["contact", "same-lead"], ["contact", "same-lead"]]);
    await vi.waitFor(() => expect((form.elements.namedItem("state") as HTMLSelectElement).closest<HTMLElement>(".step-panel")?.hidden).toBe(false));
    expect(conversions).toEqual([{ id: "same-lead" }]);
  });
});
