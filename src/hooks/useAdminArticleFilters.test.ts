import { expect, it, vi } from "vitest";
import { useAdminArticles } from "./useArticlesData";

const chain = vi.hoisted(() => ({ select: vi.fn(), eq: vi.fn(), order: vi.fn(), or: vi.fn(), gte: vi.fn(), lt: vi.fn(), range: vi.fn(), abortSignal: vi.fn() }));
vi.mock("@/integrations/backend/client", () => ({ backendClient: { from: () => chain } }));
vi.mock("@tanstack/react-query", () => ({ useQuery: (options: unknown) => options, useMutation: vi.fn(), useQueryClient: vi.fn() }));

it("combines search and all filters on the server before counting and paginating", async () => {
  for (const method of [chain.select, chain.eq, chain.order, chain.or, chain.gte, chain.lt]) method.mockReturnValue(chain);
  chain.range.mockReturnValue(chain);
  chain.abortSignal.mockResolvedValue({ data: [{ id: "one" }], count: 45, error: null });
  const filters = { createdSince: "2026-12-26T18:30:00.000Z", createdUntil: "2026-12-27T18:30:00.000Z", author: { id: "neha-id", name: "Neha" },
    excludedAuthors: [{ id: "writer-one", name: "Writer One" }, { id: "writer-two", name: "Writer Two" }], status: "Draft", category: "Exams" };
  const result = useAdminArticles("admission", 2, 20, "dekhocampus", filters) as unknown as { queryFn: (context: { signal: AbortSignal }) => Promise<unknown>; queryKey: unknown[] };
  expect(await result.queryFn({ signal: new AbortController().signal })).toEqual({ rows: [{ id: "one" }], total: 45 });
  expect(chain.select).toHaveBeenCalledWith("id,title,slug,featured_image,category,status,author,created_by,views,created_at,published_at,updated_at", { count: "exact" });
  expect(chain.eq).toHaveBeenCalledWith("site_scope", "dekhocampus");
  expect(chain.eq).toHaveBeenCalledWith("status", "Draft");
  expect(chain.eq).toHaveBeenCalledWith("category", "Exams");
  expect(chain.gte).toHaveBeenCalledWith("created_at", filters.createdSince);
  expect(chain.lt).toHaveBeenCalledWith("created_at", filters.createdUntil);
  expect(chain.or.mock.calls.map(([expression]) => expression)).toEqual([
    'title.ilike.%admission%,slug.ilike.%admission%',
    'author_id.eq."neha-id",author.eq."Neha"',
    'author_id.is.null,author_id.neq."writer-one"', 'author.is.null,author.neq."Writer One"',
    'author_id.is.null,author_id.neq."writer-two"', 'author.is.null,author.neq."Writer Two"',
  ]);
  expect(chain.range).toHaveBeenCalledWith(20, 39);
  expect(result.queryKey).toContain(filters);
});
