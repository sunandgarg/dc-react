import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import AdminArticles from "./AdminArticles";

const mocks = vi.hoisted(() => ({ role: "content_writer", writes: [] as unknown[], articles: [] as unknown[], faqData: [] as unknown[], faqError: null as Error | null,
  toastError: vi.fn(), from: vi.fn(), articleQueries: [] as unknown[][], articleTotal: null as number | null,
  todayTotal: 4 as number | null, todayRequests: [] as [string, string, string][][],
  filterAuthors: [] as { id: string; name: string }[], refetchArticles: vi.fn() }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: mocks.toastError } }));
vi.mock("@/hooks/useAuth", () => ({ useAuth: () => ({ user: { id: "writer-1" }, isAdmin: mocks.role === "admin", roles: [mocks.role], can: (resource: string, action: string) =>
  mocks.role === "admin" || action === "create" || (mocks.role !== "content_writer" && ["view", "edit"].includes(action)) || (mocks.role === "content_head" && (action === "publish" || (resource === "faqs" && action === "delete"))) }) }));
vi.mock("@/integrations/backend/client", () => ({ backendClient: { from: mocks.from } }));
vi.mock("@/hooks/useArticlesData", async (importOriginal) => ({ ...await importOriginal<typeof import("@/hooks/useArticlesData")>(),
  useAdminArticles: (...args: unknown[]) => {
    mocks.articleQueries.push(args);
    return { data: { rows: mocks.articles, total: mocks.articleTotal ?? mocks.articles.length }, isLoading: false, isFetching: false, isError: false, refetch: mocks.refetchArticles };
  } }));
vi.mock("@/components/AdminLayout", () => ({ AdminLayout: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));
vi.mock("@/components/PermGate", () => ({ PermGate: () => null }));
vi.mock("@/components/RichTextEditor", () => ({ RichTextEditor: ({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) =>
  <label>{label}<textarea aria-label={label} value={value} onChange={(e) => onChange(e.target.value)} /></label> }));
vi.mock("@/components/admin/AuthorPicker", () => ({ AuthorPicker: () => null }));
vi.mock("@/components/admin/ImageUploadField", () => ({ ImageUploadField: () => null }));
vi.mock("@/components/admin/ArticleCoverGenerator", () => ({ ArticleCoverGenerator: () => null }));
vi.mock("@/components/admin/ArticleScorePanel", () => ({ ArticleScorePanel: () => null }));
vi.mock("@/components/admin/FeaturedRankPicker", () => ({ FeaturedRankPicker: () => null }));
vi.mock("@/components/admin/FeaturedRankPanel", () => ({ FeaturedRankPanel: () => null }));
vi.mock("@/components/admin/EntityMultiPicker", () => ({ EntityMultiPicker: ({ draftLinks, onDraftLinksChange }: { draftLinks?: { entity_type: string; entity_slug: string }[]; onDraftLinksChange?: (links: { entity_type: string; entity_slug: string }[]) => void }) =>
  onDraftLinksChange ? <button type="button" onClick={() => onDraftLinksChange([...(draftLinks || []), { entity_type: "exam", entity_slug: "jee-main" }])}>Tag JEE Main</button> : null }));
vi.mock("@/components/admin/StudyMaterialQuickTagger", () => ({ StudyMaterialQuickTagger: () => null }));
vi.mock("@/components/admin/CollegeStudyTagger", () => ({ CollegeStudyTagger: () => null }));
vi.mock("@/components/admin/ArticleLinksEditor", () => ({ ArticleLinksEditor: () => null }));
vi.mock("@/components/admin/LinksSummary", () => ({ LinksSummary: () => null }));

const draftKey = "admin.articles.editing.v2.dekhocampus";
const draft = { title: "Admission guide", slug: "admission-guide", description: "An informative admission description.",
  content: "An article containing useful admission information.", status: "Draft", author: "Neha", is_active: false, faqs: [] };
const clientList: QueryClient[] = [];
function mount() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  clientList.push(client);
  return render(<QueryClientProvider client={client}><MemoryRouter><AdminArticles /></MemoryRouter></QueryClientProvider>);
}
function expandFaqs() { if (!screen.queryByRole("button", { name: "Add FAQ" })) fireEvent.click(screen.getByRole("button", { name: "FAQs (shown on article page)" })); }
function addFaq() {
  fireEvent.click(screen.getByRole("button", { name: "Add FAQ" }));
  fireEvent.change(screen.getByRole("textbox", { name: "FAQ 1 question" }), { target: { value: "When do admissions open?" } });
  fireEvent.change(screen.getByRole("textbox", { name: "FAQ 1 answer" }), { target: { value: "Check the official admission schedule." } });
}
beforeEach(() => {
  sessionStorage.clear(); localStorage.clear(); mocks.role = "content_writer"; mocks.writes.length = 0;
  mocks.articles = []; mocks.articleQueries.length = 0; mocks.articleTotal = null; mocks.filterAuthors = []; mocks.refetchArticles.mockClear();
  mocks.todayTotal = 4; mocks.todayRequests.length = 0;
  mocks.faqData = []; mocks.faqError = null; mocks.toastError.mockClear();
  mocks.from.mockImplementation((table: string) => {
    let write = false;
    const countFilters: [string, string, string][] = [];
    const countQuery = {
      eq(field: string, value: string) { countFilters.push(["eq", field, value]); return this; },
      gte(field: string, value: string) { countFilters.push(["gte", field, value]); return this; },
      lt(field: string, value: string) { countFilters.push(["lt", field, value]); return this; },
      async abortSignal() {
        mocks.todayRequests.push(countFilters);
        return { data: null, count: mocks.todayTotal, error: null };
      },
    };
    const response = () => Promise.resolve(write ? { data: { id: "new-article", slug: draft.slug }, error: null, status: mocks.role === "content_head" ? 201 : 202 }
      : { count: 13, data: table === "faqs" ? mocks.faqData : table === "authors" ? mocks.filterAuthors : [], error: table === "faqs" ? mocks.faqError : null });
    const chain = { gte: () => chain, lt: () => chain, single: () => Promise.resolve({ data: mocks.articles[0], error: null }), abortSignal: () => chain,
      select: (_columns?: string, options?: { head?: boolean; count?: string }) => table === "articles" && options?.head && options.count === "exact" ? countQuery : chain,
      eq: () => chain, or: () => chain, order: () => chain, limit: () => chain,
      insert: (payload: unknown) => { write = true; mocks.writes.push(payload); return chain; },
      update: (payload: unknown) => { write = true; mocks.writes.push(payload); return chain; },
      maybeSingle: response, then: (resolve: (data: unknown) => unknown, reject: (error: unknown) => unknown) => response().then(resolve, reject) };
    return chain;
  });
});
afterEach(() => { cleanup(); clientList.splice(0).forEach((client) => client.clear()); vi.useRealTimers(); });

describe("article FAQ workflow", () => {
  it("shows distinct created, published and last updated timestamps on each article card", () => {
    mocks.articles = [{ ...draft, id: "published", status: "Published", created_at: "2026-12-26T04:00:00Z", published_at: "2026-12-26T05:00:00Z", updated_at: "2026-12-26T06:00:00Z" }];
    mount();
    expect(screen.getByText("Created:")).toBeInTheDocument();
    expect(screen.getByText("Published:")).toBeInTheDocument();
    expect(screen.getByText("Last updated:")).toBeInTheDocument();
    expect(screen.getByText("26/12/2026, 09:30 AM IST")).toBeInTheDocument();
    expect(screen.getByText("26/12/2026, 10:30 AM IST")).toBeInTheDocument();
    expect(screen.getByText("26/12/2026, 11:30 AM IST")).toBeInTheDocument();
  });
  it("keeps inclusive custom date ranges available alongside the single-day calendar", () => {
    mount();
    fireEvent.change(screen.getByRole("combobox", { name: "Article date filter" }), { target: { value: "custom" } });
    fireEvent.change(screen.getByLabelText("Article from date"), { target: { value: "2026-11-30" } });
    expect(mocks.articleQueries.at(-1)?.[4]).toMatchObject({ createdSince: "2026-11-29T18:30:00.000Z", createdUntil: undefined });
    fireEvent.change(screen.getByLabelText("Article to date"), { target: { value: "2026-12-02" } });
    expect(mocks.articleQueries.at(-1)?.[4]).toMatchObject({ createdSince: "2026-11-29T18:30:00.000Z", createdUntil: "2026-12-02T18:30:00.000Z" });
    expect(screen.getByRole("button", { name: "Choose article date (IST)" })).toBeVisible();
  });
  it("applies a picked calendar day to the list while the counter stays on today", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-11-30T20:00:00Z"));
    mount();
    fireEvent.change(screen.getByRole("combobox", { name: "Article status filter" }), { target: { value: "Published" } });
    fireEvent.click(screen.getByRole("button", { name: "Choose article date (IST)" }));
    const calendar = within(screen.getByRole("dialog", { name: "Article date calendar (IST)" }));
    expect(calendar.getByRole("grid", { name: "December 2026" })).toBeVisible();
    fireEvent.click(calendar.getByRole("button", { name: "Go to previous month" }));
    mocks.articleTotal = 12;
    mocks.articles = [{ ...draft, id: "picked-row", title: "Calendar day article", status: "Published" }];
    fireEvent.click(calendar.getByRole("gridcell", { name: "12", exact: true }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.getByRole("option", { selected: true, name: "12 Nov 2026 (IST)" })).toBeInTheDocument();
    expect(screen.getByText("Articles created today (IST)")).toBeInTheDocument();
    expect(await screen.findByText("4", { selector: "strong" })).toBeInTheDocument();
    expect(screen.getByText("1-10 of 12")).toBeInTheDocument();
    expect(screen.getByText("Calendar day article")).toBeInTheDocument();
    expect(mocks.articleQueries.at(-1)?.[4]).toMatchObject({
      createdSince: "2026-11-11T18:30:00.000Z", createdUntil: "2026-11-12T18:30:00.000Z", status: "Published",
    });
    fireEvent.click(screen.getByRole("button", { name: "Choose article date (IST)" }));
    expect(screen.getByRole("gridcell", { name: "12", selected: true })).toBeInTheDocument();
  });
  it.each([
    { period: "today", from: "2026-12-30T18:30:00.000Z", until: "2026-12-31T18:30:00.000Z", nextFrom: "2026-12-31T18:30:00.000Z", nextUntil: "2027-01-01T18:30:00.000Z" },
    { period: "yesterday", from: "2026-12-29T18:30:00.000Z", until: "2026-12-30T18:30:00.000Z", nextFrom: "2026-12-30T18:30:00.000Z", nextUntil: "2026-12-31T18:30:00.000Z" },
  ])("filters $period by IST midnight bounds and rolls forward across New Year", ({ period, from, until, nextFrom, nextUntil }) => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-31T18:29:59Z"));
    mount();
    const dateFilter = screen.getByRole("combobox", { name: "Article date filter" });
    fireEvent.change(dateFilter, { target: { value: period } });
    fireEvent.change(screen.getByRole("combobox", { name: "Article status filter" }), { target: { value: "Published" } });
    expect(mocks.articleQueries.at(-1)?.[4]).toMatchObject({
      createdSince: from, createdUntil: until, status: "Published",
    });
    act(() => { vi.advanceTimersByTime(60_000); });
    expect(mocks.articleQueries.at(-1)?.[4]).toMatchObject({
      createdSince: nextFrom, createdUntil: nextUntil, status: "Published",
    });
    expect(screen.getByRole("option", { name: "Last day", exact: true })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Clear filters", exact: true }));
    expect(dateFilter).toHaveValue("");
    expect(mocks.articleQueries.at(-1)?.[4]).toMatchObject({ createdSince: undefined, createdUntil: undefined, status: "" });
  });
  it("opens a complete duplicate as a new editable draft", async () => {
    mocks.role = "admin";
    mocks.articles = [{ ...draft, id: "original", status: "Published", is_active: true, created_by: "another-writer", published_at: "2026-12-26T04:00:00Z" }];
    mocks.faqData = [{ question: "Original FAQ?", answer: "Original answer.", display_order: 0, is_active: true }];
    mount();
    fireEvent.click(screen.getByRole("button", { name: "Duplicate Admission guide" }));
    await waitFor(() => expect(screen.getByRole("dialog")).toBeInTheDocument());
    expect(screen.getByRole("textbox", { name: /title/i })).toHaveValue("Admission guide");
    expect(screen.getByRole("textbox", { name: /content/i })).toHaveValue(draft.content);
    expandFaqs();
    expect(screen.getByRole("textbox", { name: "FAQ 1 question" })).toHaveValue("Original FAQ?");
    fireEvent.click(screen.getByRole("button", { name: "Save Draft" }));
    await waitFor(() => expect(mocks.writes[0]).toMatchObject({ title: draft.title, content: draft.content, status: "Draft", is_active: false }));
    expect(mocks.writes[0]).not.toHaveProperty("id");
    expect(mocks.writes[0]).not.toHaveProperty("created_by");
    expect(mocks.writes[0]).not.toHaveProperty("published_at");
  });
  it("lets a writer save an incomplete private draft before submitting it", async () => {
    mount();
    fireEvent.click(screen.getByRole("button", { name: "Add Article" }));
    fireEvent.change(screen.getByRole("textbox", { name: /title/i }), { target: { value: "Working admission draft" } });
    fireEvent.click(screen.getByRole("button", { name: "Save Draft" }));
    await waitFor(() => expect(mocks.writes[0]).toMatchObject({ title: "Working admission draft", status: "Draft", is_active: false }));
  });
  it("keeps a manually entered slug when the title changes and saves its full value", async () => {
    mount();
    fireEvent.click(screen.getByRole("button", { name: "Add Article" }));
    const title = screen.getByRole("textbox", { name: /title/i });
    const slug = screen.getByPlaceholderText("my-article-slug");
    fireEvent.change(title, { target: { value: "Initial title" } });
    const chosenSlug = `custom-${"admissions-".repeat(6)}guide`;
    fireEvent.change(slug, { target: { value: chosenSlug } });
    fireEvent.change(title, { target: { value: "Updated title" } });
    expect(slug).toHaveValue(chosenSlug);
    fireEvent.click(screen.getByRole("button", { name: "Save Draft" }));
    await waitFor(() => expect(mocks.writes[0]).toMatchObject({ title: "Updated title", slug: chosenSlug }));
    expect(mocks.writes[0]).not.toHaveProperty("slugManuallyEdited");
  });
  it("opens on all articles and counts only articles created during the current IST day", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-27T20:00:00Z"));
    mocks.articles = [{ ...draft, id: "older", title: "Older article", created_at: "2026-11-01T10:00:00Z" }];
    mocks.articleTotal = 7069;
    mount();
    expect(screen.getByRole("option", { name: "All dates", selected: true })).toBeInTheDocument();
    expect(screen.getByText("Articles created today (IST)")).toBeInTheDocument();
    expect(await screen.findByText("4", { selector: "strong" })).toBeInTheDocument();
    expect(screen.getByText("Older article")).toBeInTheDocument();
    expect(screen.getByText("1-10 of 7069")).toBeInTheDocument();
    expect(mocks.articleQueries[0]?.[4]).toMatchObject({ createdSince: undefined, createdUntil: undefined });
    expect(mocks.todayRequests).toEqual([[
      ["eq", "site_scope", "dekhocampus"], ["gte", "created_at", "2026-12-27T18:30:00.000Z"], ["lt", "created_at", "2026-12-28T18:30:00.000Z"],
    ]]);
  });
  it("filters the list by date, writers and status while Refresh count updates only today's number", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-28T03:00:00Z"));
    mocks.filterAuthors = [{ id: "writer-one", name: "Writer One" }, { id: "writer-two", name: "Writer Two" }];
    mocks.articleTotal = 34;
    mount();
    await screen.findByRole("option", { name: "Writer One", exact: true });
    expect(screen.getByText("Articles created today (IST)")).toBeInTheDocument();
    expect(await screen.findByText("4", { selector: "strong" })).toBeInTheDocument();
    fireEvent.click(screen.getByText("None excluded", { exact: true }));
    mocks.articleTotal = 24;
    fireEvent.click(screen.getByRole("checkbox", { name: "Writer One", exact: true }));
    expect(screen.getByText("1-10 of 24")).toBeInTheDocument();
    mocks.articleTotal = 17;
    fireEvent.click(screen.getByRole("checkbox", { name: "Writer Two", exact: true }));
    expect(screen.getByText("1-10 of 17")).toBeInTheDocument();
    mocks.articleTotal = 12;
    fireEvent.change(screen.getByRole("combobox", { name: "Article date filter" }), { target: { value: "yesterday" } });
    expect(screen.getByText("1-10 of 12")).toBeInTheDocument();
    expect(mocks.articleQueries.at(-1)?.[4]).toMatchObject({
      createdSince: "2026-12-26T18:30:00.000Z", createdUntil: "2026-12-27T18:30:00.000Z", excludedAuthors: mocks.filterAuthors,
    });
    mocks.articleTotal = 9;
    fireEvent.change(screen.getByRole("combobox", { name: "Article status filter" }), { target: { value: "Published" } });
    expect(screen.getByText("1-9 of 9")).toBeInTheDocument();
    expect(screen.getByText("4", { selector: "strong" })).toBeInTheDocument();
    expect(mocks.todayRequests).toHaveLength(1);
    mocks.todayTotal = 5;
    fireEvent.click(screen.getByRole("button", { name: "Refresh count", exact: true }));
    expect(await screen.findByText("5", { selector: "strong" })).toBeInTheDocument();
    expect(mocks.refetchArticles).not.toHaveBeenCalled();
    expect(mocks.todayRequests).toHaveLength(2);
    mocks.articleTotal = 34;
    fireEvent.click(screen.getByRole("button", { name: "Clear filters", exact: true }));
    expect(screen.getByText("Articles created today (IST)")).toBeInTheDocument();
    expect(screen.getByText("5", { selector: "strong" })).toBeInTheDocument();
    expect(screen.getByText("1-10 of 34")).toBeInTheDocument();
    expect(mocks.articleQueries.at(-1)?.[4]).toMatchObject({ createdSince: undefined, createdUntil: undefined, excludedAuthors: [], status: "" });
  });
  it("shows zero articles today even when earlier articles exist", async () => {
    mocks.todayTotal = 0;
    mocks.articles = [{ ...draft, id: "historical" }];
    mount();
    expect(await screen.findByText("0", { selector: "strong" })).toBeInTheDocument();
    expect(screen.getByText("1-1 of 1")).toBeInTheDocument();
  });
  it("keeps the list available when today's count cannot be retrieved", async () => {
    mocks.todayTotal = null;
    mocks.articles = [{ ...draft, id: "historical" }];
    mount();
    expect(await screen.findByText("Unavailable", { selector: "strong" })).toBeInTheDocument();
    expect(screen.getByText(draft.title)).toBeInTheDocument();
  });
  it("rolls the daily counter forward at midnight in India with the list still on All dates", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-31T18:29:59Z"));
    mount();
    expect(mocks.todayRequests.at(-1)).toContainEqual(["gte", "created_at", "2026-12-30T18:30:00.000Z"]);
    await act(async () => { await vi.advanceTimersByTimeAsync(60_000); });
    expect(mocks.todayRequests.at(-1)).toEqual([
      ["eq", "site_scope", "dekhocampus"], ["gte", "created_at", "2026-12-31T18:30:00.000Z"], ["lt", "created_at", "2027-01-01T18:30:00.000Z"],
    ]);
    expect(screen.getByRole("option", { name: "All dates", selected: true })).toBeInTheDocument();
    expect(mocks.articleQueries.at(-1)?.[4]).toMatchObject({ createdSince: undefined, createdUntil: undefined });
  });
  it("keeps a rolling cutoff stable during filter rerenders and refreshes it on the minute tick", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-28T03:00:00Z"));
    mount();
    fireEvent.change(screen.getByRole("combobox", { name: "Article date filter" }), { target: { value: "1" } });
    expect(mocks.articleQueries.at(-1)?.[4]).toMatchObject({ createdSince: "2026-12-27T03:00:00.000Z" });
    vi.setSystemTime(new Date("2026-12-28T03:00:01Z"));
    fireEvent.change(screen.getByRole("combobox", { name: "Article status filter" }), { target: { value: "Published" } });
    expect(mocks.articleQueries.at(-1)?.[4]).toMatchObject({ createdSince: "2026-12-27T03:00:00.000Z" });
    act(() => { vi.advanceTimersByTime(60_000); });
    expect(mocks.articleQueries.at(-1)?.[4]).toMatchObject({ createdSince: "2026-12-27T03:01:01.000Z" });
  });

  for (const role of ["content_writer", "content"]) {
    it(`${role} can choose an exam tag on a new article and submit it for review`, async () => {
      mocks.role = role;
      sessionStorage.setItem(draftKey, JSON.stringify(draft));
      mount();
      fireEvent.click(screen.getByRole("button", { name: "Tag JEE Main" }));
      fireEvent.click(screen.getByRole("button", { name: "Submit for approval" }));
      await waitFor(() => expect(mocks.writes[0]).toMatchObject({ entity_links: [{ entity_type: "exam", entity_slug: "jee-main" }] }));
    });
  }

  for (const role of ["content_writer", "content", "content_head"]) {
    it(`${role} can add FAQs before saving and submit them with the article`, async () => {
      mocks.role = role;
      mount();
      fireEvent.click(screen.getByRole("button", { name: "Add Article" }));
      expandFaqs();
      expect(screen.getByRole("button", { name: "Add FAQ" })).toBeEnabled();
      expect(screen.queryByText(/Save draft to add FAQs/)).not.toBeInTheDocument();
      addFaq();
      // A draft survives leaving the editor or switching admin pages.
      await waitFor(() => expect(JSON.parse(sessionStorage.getItem(draftKey)!).faqs).toHaveLength(1));
      const entered = JSON.parse(sessionStorage.getItem(draftKey)!);
      cleanup();
      sessionStorage.setItem(draftKey, JSON.stringify({ ...draft, faqs: entered.faqs }));
      mount(); expandFaqs();
      expect(screen.getByRole("textbox", { name: "FAQ 1 question" })).toHaveValue("When do admissions open?");
      // Collapsing and reopening FAQs must not discard the answer.
      expandFaqs(); expandFaqs();
      expect(screen.getByRole("textbox", { name: "FAQ 1 answer" })).toHaveValue("Check the official admission schedule.");
      fireEvent.click(screen.getByRole("button", { name: role === "content_head" ? "Save Draft" : "Submit for approval" }));
      await waitFor(() => expect(mocks.writes).toHaveLength(1));
      expect(mocks.writes[0]).toMatchObject({ status: role === "content_writer" ? "Published" : "Draft", is_active: role === "content_writer", faqs: entered.faqs });
      await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    }, 15_000);
  }

  it("incomplete FAQs prevent submitting and leave the draft open", async () => {
    sessionStorage.setItem(draftKey, JSON.stringify(draft)); mount(); expandFaqs();
    fireEvent.click(screen.getByRole("button", { name: "Add FAQ" }));
    fireEvent.click(screen.getByRole("button", { name: "Submit for approval" }));
    expect(mocks.toastError).toHaveBeenCalledWith("FAQ 1 needs both a question and an answer.");
    expect(mocks.writes).toHaveLength(0);
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });

  it("managers can edit loaded FAQs and add more without deleting saved FAQs", async () => {
    mocks.role = "content";
    mocks.faqData = [{ id: "saved-faq", question: "Existing question?", answer: "Existing answer", is_active: 1 }];
    sessionStorage.setItem(draftKey, JSON.stringify({ ...draft, id: "existing-article", faqs: undefined }));
    mount(); expandFaqs();
    await waitFor(() => expect(screen.getByRole("textbox", { name: "FAQ 1 question" })).toHaveValue("Existing question?"));
    expect(screen.queryByRole("button", { name: "Remove FAQ 1" })).not.toBeInTheDocument();
    fireEvent.change(screen.getByRole("textbox", { name: "FAQ 1 answer" }), { target: { value: "Updated answer" } });
    fireEvent.click(screen.getByRole("button", { name: "Add FAQ" }));
    expect(screen.getByRole("button", { name: "Remove FAQ 2" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Remove FAQ 2" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Submit for approval" })).toBeEnabled());
    fireEvent.click(screen.getByRole("button", { name: "Submit for approval" }));
    await waitFor(() => expect(mocks.writes[0]).toMatchObject({ faqs: [{ id: "saved-faq", answer: "Updated answer", is_active: true }] }));
  });

  it("Content Head can remove a saved FAQ and save the remaining bundle", async () => {
    mocks.role = "content_head";
    mocks.faqData = [{ id: "saved-faq", question: "Existing question?", answer: "Existing answer", is_active: 1 }];
    sessionStorage.setItem(draftKey, JSON.stringify({ ...draft, id: "existing-article", faqs: undefined }));
    mount(); expandFaqs();
    fireEvent.click(await screen.findByRole("button", { name: "Remove FAQ 1" }));
    expect(screen.queryByRole("textbox", { name: "FAQ 1 question" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Save Draft" }));
    await waitFor(() => expect(mocks.writes[0]).toMatchObject({ faqs: [] }));
  });

  it("publish-capable editors can submit the complete proposed article for human review", async () => {
    mocks.role = "content_head";
    sessionStorage.setItem(draftKey, JSON.stringify({ ...draft, id: "existing-article", entity_links: [], faqs: [{ question: "Who confirms the programme rule?", answer: "Ask the responsible admission office.", is_active: true }] }));
    mount();
    fireEvent.click(screen.getByRole("button", { name: "Submit for human review" }));
    await waitFor(() => expect(mocks.writes[0]).toMatchObject({
      _request_human_review: true, status: "Published", is_active: true,
      content: draft.content, faqs: [{ question: "Who confirms the programme rule?" }], entity_links: [],
    }));
  });

  it("normalizes an old saved draft with numeric FAQ flags before editing or saving", async () => {
    mocks.role = "content";
    sessionStorage.setItem(draftKey, JSON.stringify({ ...draft, id: "existing-article", faqs: [
      { id: "saved-faq", question: "Existing question?", answer: "Existing answer", is_active: 0 },
    ] }));
    mount(); expandFaqs();
    expect(screen.getByRole("checkbox", { name: "Show this FAQ" })).not.toBeChecked();
    await waitFor(() => expect(screen.getByRole("button", { name: "Submit for approval" })).toBeEnabled());
    fireEvent.click(screen.getByRole("button", { name: "Submit for approval" }));
    await waitFor(() => expect(mocks.writes[0]).toMatchObject({ faqs: [{ id: "saved-faq", is_active: false }] }));
  });

  for (const role of ["admin", "content"]) {
    it(`${role} can reopen another author's article and save its existing FAQs`, async () => {
      mocks.role = role;
      const { faqs: _omitted, ...listedArticle } = draft;
      mocks.articles = [{ ...listedArticle, id: "existing-article", author: "Another Author", created_at: "2026-09-28T10:00:00Z" }];
      mocks.faqData = [{ id: "saved-faq", question: "Existing question?", answer: "Existing answer", is_active: 1 }];
      mount();
      fireEvent.click(screen.getByRole("button", { name: "Edit Admission guide" }));
      await screen.findByRole("dialog");
      expandFaqs();
      await waitFor(() => expect(screen.getByRole("textbox", { name: "FAQ 1 question" })).toHaveValue("Existing question?"));
      fireEvent.click(screen.getByRole("button", { name: role === "admin" ? "Save Draft" : "Submit for approval" }));
      await waitFor(() => expect(mocks.writes[0]).toMatchObject({ author: "Another Author", faqs: [{ id: "saved-faq", is_active: true }] }));
    });
  }

  it("failed FAQ loading cannot overwrite saved FAQs and can be retried", async () => {
    mocks.role = "content"; mocks.faqError = new Error("Temporary outage");
    sessionStorage.setItem(draftKey, JSON.stringify({ ...draft, id: "existing-article", faqs: undefined }));
    mount(); expandFaqs();
    await screen.findByRole("button", { name: "Retry loading FAQs" });
    expect(screen.getByRole("button", { name: "Add FAQ" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Submit for approval" })).toBeDisabled();
    mocks.faqError = null;
    fireEvent.click(screen.getByRole("button", { name: "Retry loading FAQs" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Add FAQ" })).toBeEnabled());
    expect(mocks.writes).toHaveLength(0);
  });

  it("saves FAQs and entity tags together without an intermediate draft", async () => {
    mocks.role = "content_head";
    sessionStorage.setItem(draftKey, JSON.stringify({ ...draft, faqs: [{ question: "When?", answer: "Next month", is_active: true }] }));
    mount(); expandFaqs();
    fireEvent.click(screen.getByRole("button", { name: "Tag JEE Main" }));
    fireEvent.click(screen.getByRole("button", { name: "Save Draft" }));
    await waitFor(() => expect(mocks.writes).toHaveLength(1));
    expect(mocks.writes[0]).toMatchObject({ faqs: [{ question: "When?" }], entity_links: [{ entity_type: "exam", entity_slug: "jee-main" }] });
  });

  it("content manager can tag an existing article and submit the change", async () => {
    mocks.role = "content";
    mocks.articles = [{ ...draft, id: "existing-article", entity_links: undefined }];
    mount();
    fireEvent.click(screen.getByRole("button", { name: "Edit Admission guide" }));
    await screen.findByRole("button", { name: "Tag JEE Main" });
    fireEvent.click(screen.getByRole("button", { name: "Tag JEE Main" }));
    fireEvent.click(screen.getByRole("button", { name: "Submit for approval" }));
    await waitFor(() => expect(mocks.writes[0]).toMatchObject({ entity_links: [{ entity_type: "exam", entity_slug: "jee-main" }] }));
  });
});
