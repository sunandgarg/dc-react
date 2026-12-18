export interface ArticleAuthorOption { id: string; name: string }
export interface AdminArticleFilters {
  createdSince?: string;
  createdUntil?: string;
  author?: ArticleAuthorOption;
  excludedAuthors?: ArticleAuthorOption[];
  status?: string;
  category?: string;
}

export function sortArticleAuthors<T extends ArticleAuthorOption>(authors: T[]): T[] {
  return [...authors].sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: "base" }));
}

export function articleCreatedSince(days: string, now = Date.now()) {
  return ["1", "2", "7"].includes(days) ? new Date(now - Number(days) * 86_400_000).toISOString() : undefined;
}

export function articleAuthorFilter(author: ArticleAuthorOption) {
  // Match linked profiles as well as older articles using only the byline text.
  return `author_id.eq.${JSON.stringify(author.id)},author.eq.${JSON.stringify(author.name)}`;
}

export function excludedArticleAuthorsFilter(authors: ArticleAuthorOption[]) {
  // A linked author or an older text-only byline can identify the same writer.
  // Keep rows with NULL values in either column.
  return authors.flatMap((author) => [
    `author_id.is.null,author_id.neq.${JSON.stringify(author.id)}`,
    `author.is.null,author.neq.${JSON.stringify(author.name)}`,
  ]);
}
