type ArticleLifecycleTimesProps = {
  created_at?: string | null;
  published_at?: string | null;
  updated_at?: string | null;
  status: string;
};

const dateTimeFormat = new Intl.DateTimeFormat("en-IN", {
  timeZone: "Asia/Kolkata",
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hour12: true,
});

function Timestamp({ value, fallback = "Not recorded" }: { value?: string | null; fallback?: string }) {
  const date = value ? new Date(value) : null;
  if (!date || Number.isNaN(date.getTime())) return <span>{fallback}</span>;
  return <time dateTime={date.toISOString()} className="tabular-nums">{dateTimeFormat.format(date).toUpperCase()} IST</time>;
}

export function ArticleLifecycleTimes(article: ArticleLifecycleTimesProps) {
  return <dl className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
    <div className="flex flex-wrap gap-x-1"><dt className="font-medium">Created:</dt><dd><Timestamp value={article.created_at} /></dd></div>
    <div className="flex flex-wrap gap-x-1" title="First recorded publication time. Older articles may not have a saved publication timestamp.">
      <dt className="font-medium">Published:</dt><dd><Timestamp value={article.published_at} fallback={article.status === "Published" ? "Not recorded" : "Not published"} /></dd>
    </div>
    <div className="flex flex-wrap gap-x-1"><dt className="font-medium">Last updated:</dt><dd><Timestamp value={article.updated_at} /></dd></div>
  </dl>;
}
