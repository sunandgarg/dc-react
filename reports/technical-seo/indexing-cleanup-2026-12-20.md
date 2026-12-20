# DekhoCampus indexing cleanup, 20 December 2026

## Scope and evidence dates

This is a separate technical investigation. Search Console's **All known pages** report was last updated **14 December 2026**. Public HTTP responses and initial HTML below were checked on **20 December 2026**. The former is a historical Google classification; the latter is a current site response. Neither is a count of future Google indexing.

The 14 December report listed 104,334 indexed and 268,314 not indexed URLs, including 109,201 “Crawled - currently not indexed”, 1,645 404, 683 soft 404, and 76 server error URLs. I sampled the first 100 displayed crawled examples. This is a convenience sample, **not** a representative estimate for all 109,201: 38 news articles, 15 news tags, 21 college roots, 12 college sections, 3 course roots, 2 course sections, 4 exam sections, 2 generated college-study-material pages, and 3 other paths.

URL Inspection shows why the snapshot must not be treated as today's verdict for each URL: `/news/ca-foundation-january-2027-admit-card-icai-download-link`, `/news/sastra-mba-law-admission-2027-january-30-deadline`, and `/news/tag/sports-careers` now inspect as indexed. `/college-study-material/seed-prog-mtech-4/seed-univ-238/semester-6` now inspects as an alternate to its parent canonical. The CMR University PhD article listed under server errors now inspects as indexed.

## Current public response samples

| URL path | 20 Dec HTTP | Initial HTML finding | Assessment |
| --- | ---: | --- | --- |
| `/news/cmr-university-phd-january-2027-deadline-entrance-test` | 200 | Article-specific title, self canonical | Old 5xx example recovered |
| `/colleges/kalyani-government-engineering-college-kgec-nadia-29913` | 200 | College-specific title, self canonical | Old 5xx example recovered |
| `/colleges/dekho-sample-iit-elite-10033/gallery` | 404 | Noindex, not-found title | Old 404 example currently a genuine missing record |
| `/colleges/top-mcom-colleges-in-gonda` | 404 | Noindex, not-found title | Missing curated route, not an indexable page |
| `/sitemap-files/a10d812d-9544-47cb-b344-417c94158ebc/sitemap-62.xml` | 404 | Old generation path | The current sitemap index does not link to this generation; do not restore obsolete generations solely to increase count |
| `/colleges/government-college-for-women-rohtak-37824/faq` | 200 | Parent college canonical | Deliberate canonical consolidation; content quality still needs review |
| `/courses/mba-telecom-management-21839/career` | 200 | Parent course canonical | Deliberate canonical consolidation; content quality still needs review |
| `/news/tag/sports-careers` | 200 | Self canonical, but first-response main heading is the homepage heading | Initial content mismatch remains live even though URL Inspection now says indexed |
| `/eligibility-checker/general-clat-above-90` | 200 | Homepage title, homepage canonical and homepage heading | Current initial HTML mismatch; plausible soft-404 risk, not proof that it caused Google's past classification |
| `/scholarships` and `/study-material` | 200 | Homepage title, canonical and heading | Current initial HTML mismatch |
| `/definitely-not-a-page-404-check` | 200 | Homepage title, canonical and index directive | Current generic unknown-route defect |
| Existing college, course and exam plus `/definitely-not-a-tab` | 200 | Index directive; exam tab self canonical | Current invalid-section defect |

The 20 December probes of `/news/tag/forensic-science` and `/news/tag/troubleshooting` also returned 200 with self canonicals and the homepage heading. The historical 404 and 5xx groups contain both resolved and genuinely missing examples. A single cause cannot be assigned to the full group from these samples.

The current `/sitemap.xml` index points to generation `87db441b-3e52-4b7a-a345-25660aeece95`. It does not contain the sampled old `a10d812d-9544-47cb-b344-417c94158ebc/sitemap-62.xml` path. Its 404 is a historical URL, not evidence that the current sitemap index is broken.

There is a separate confirmed tag-filter mismatch: the sitemap converts a stored tag such as `admissions calendar` to `/news/tag/admissions-calendar`, while the news page queried the JSON tags array for the literal URL slug. The public article API returned no matches for `admissions-calendar` and several matches for `admissions calendar`. Some tag archives could therefore display no matching articles even where tagged articles existed. A bounded set of common stored-tag variants now resolves this example in a read-only API check (HTTP 200 with matching articles). Arbitrary legacy punctuation and casing cannot be reconstructed from a slug in every case; a normalized stored tag key remains the complete fix.

## Code changes prepared locally

1. A shared allowed-tab definition now keeps the Pages Worker and origin renderer in agreement. An unknown college, course or exam tab returns a real noindex HTTP 404 before an entity lookup. Valid tabs keep their existing canonical behavior. This stops new invalid-tab pages being presented as indexable.
2. The build now writes dedicated static first-response HTML for `/scholarships`, `/study-material` and `/college-study-material`, with relevant titles, absolute self canonicals and page-specific headings. This avoids adding those three high-level routes to the free Pages Function quota. This change addresses three directory roots, not every nested URL in those families.
3. News tag archives now match common stored text variants before pagination. Initial HTML shows the topic heading and matching article links, article tag chips use the preferred slug URL, and filtered tag views keep a consistent canonical. No published article or sitemap URL was changed.
4. Existing published articles, bylines, dates, sitemaps and canonical consolidation of genuine college/course section aliases were not changed.

These changes are **not deployed**. They were isolated in a clean branch based on current `origin/main` because the original working tree contains unrelated uncommitted access, article-editor, and social-image changes. The production responses in the table remain the before state until this scoped release is deployed and verified.

Release branch: `seo-indexing-cleanup-2026-12-20` (commit `7313ea1`). The branch was pushed. GitHub's PR connector returned HTTP 403 (integration cannot access PR creation), and the available Chrome GitHub page is signed out; no PR or production deployment was made.

## Verification

- Edge serving and tag test files: 126/126 passed, including invalid and valid tabs plus a tag archive with matching initial-HTML links.
- Origin entity-page tests: 9/9 passed.
- Metadata tests: 4/4 passed, including three directory root canonicals.
- TypeScript check passed on the clean branch.
- The production-style Cloudflare Pages build completed with public read-only data access and no private API source. It rendered 53 audited pages; all three new root files contain a single absolute self canonical and a page-specific heading. Its offline 4,370-URL build sitemap is not a live production sitemap count.
- `git diff --check`: passed.
- A broad backend test command was also attempted and had unrelated failures in JEE paper-bundle tests, a local Redis socket restriction, and a missing `authorizeRest` export in a writer-access test. It is not a passing full-suite gate.

## Remaining work and release gate

1. Isolate and deploy the prepared changes, then verify the six changed sample routes on the live domain and compare raw HTML with hydrated output. Cloudflare is signed out in the available browser, so current Pages Function usage could not be confirmed.
2. Fix generic unknown routes and unrendered nested public routes with a capacity-safe serving plan. The current Pages configuration deliberately falls back to `index.html` with 200; its deployment workflow even asserts this result. A root `404.html` alone would break legitimate SPA deep links. A scoped rewrite/404 design must be tested against all public route families before changing it. Cloudflare's Free Pages Functions share a 100,000 daily requests limit with Workers, and the November follow-up recorded prior quota pressure.
3. Add an indexed normalized tag key for complete archive matching, then review `/news/tag/` pages and generated study/eligibility routes for actual matching content. Render useful first-response content for qualified pages; consolidate or remove genuinely empty/duplicate pages from the sitemap. Do not self-canonicalize thin variants just to increase sitemap size.
4. Review redirects for changed public slugs, and use origin/edge logs to investigate any current 5xx responses rather than attributing all 76 historical errors to one layer. The sampled old sitemap-generation 404 is absent from the current index.
5. Recompare Search Console after a new completed indexing snapshot and recrawl. A sitemap submission aids discovery but does not guarantee indexing or rankings.

Sources: Search Console `sc-domain:dekhocampus.com` Page indexing and URL Inspection (private); current public HTTP/HTML samples; [Cloudflare Pages serving behavior](https://developers.cloudflare.com/pages/configuration/serving-pages/); [Cloudflare Pages routing](https://developers.cloudflare.com/pages/functions/routing/); [Cloudflare Pages Functions pricing](https://developers.cloudflare.com/pages/functions/pricing/); [Google's sitemap guidance](https://developers.google.com/search/docs/crawling-indexing/sitemaps/overview).
