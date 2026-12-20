# Indexing pilot rollout, 20 December 2026

## Search Console baseline and sampling limit

The domain-wide Page indexing report was last updated on 14 December 2026. It listed 109,201 URLs under “Crawled - currently not indexed”, 1,645 under 404, 683 under soft 404, and 76 under 5xx. These are historical Google classifications, not live HTTP test results. The submitted `sitemap.xml` showed Success, last read 20 December, and 42,513 discovered pages in Search Console.

I classified the first 500 URLs displayed in the crawled-not-indexed examples table on 20 December. The table is a convenience sample, not a random draw from 109,201 URLs. Several entries already inspect as indexed today, so the sample cannot estimate current exclusion rates.

| Page type | Examples in 500 |
| --- | ---: |
| News articles | 186 |
| News tag archives | 39 |
| College roots | 165 |
| College sections | 80 |
| Course roots and sections | 13 |
| Exam roots and sections | 9 |
| College study material nested pages | 4 |
| Other | 4 |

Representative live checks showed different problems by template. A news article about the CA Foundation January 2027 admit card served a self canonical and 444 words of initial article HTML; URL Inspection already says it is indexed. A GITAM college root served a self canonical and 329 words. A BTech Computer Science course root served a self canonical but only 97 words in its initial article HTML. A generated college study material semester page served the homepage canonical and no page-specific initial content. A troubleshooting tag archive had one linked article and only 21 words. These examples do not prove that word count alone caused any Google classification.

One excluded example contained `/college-study-material/btech/gtu/semester-NaN/engineering-mathematics-1`. The live response was HTTP 200 with homepage metadata. The current study material sitemap did not contain `semester-NaN`; the `LinkedSyllabus` component generated `/sem-1/` links while the subject page parsed `/semester-1/` and emitted `semester-NaN` after hydration. The source link was corrected and invalid semester values now return the visitor to the parent university page in the app. The broader first-response handling for malformed study material URLs remains a separate route fix.

## Released fixes and live checks

The first cleanup release (`eca1b5f`) was deployed through the manual Cloudflare production workflow. `/scholarships`, `/study-material`, and `/college-study-material` now return one self canonical and route-specific titles and headings in the initial HTML. `/news/tag/admissions-calendar` returns its own title, heading, self canonical and matching article links. Invalid nested college and course tabs return HTTP 404 with `noindex`. The public `/version.json` build ID matched `eca1b5f986e728f1b00ef858920de628bc2a5a31` after that deployment.

Search Console URL Inspection still classified `/college-study-material` as an alternate page based on its 29 November crawl, when it declared the homepage canonical. The live test on 20 December at 14:35 IST said the changed page can be indexed. One Request indexing action succeeded and showed “Indexing requested”. It was not repeated. `/scholarships`, `/study-material`, `/news/tag/admissions-calendar`, and `/news/tag/sports-careers` already inspected as indexed and were not sent as duplicate requests.

The follow-up source commit (`3160753`) adds a six-programme navigation section to the initial college study material HTML, aligns its hydrated metadata, fixes the malformed semester link, and records a fixed `2026-12-20` `<lastmod>` for the three changed directory roots. The production-style static build passed and rendered 10,593 audited/article/exam HTML pages. The local seed contains the three expected dates. Focused sitemap tests, TypeScript and the backend sitemap-publish test suite passed. A manual sitemap-only workflow was added to publish this seed without redeploying the backend.

The follow-up Cloudflare production workflow completed successfully with build ID `3160753fe4db1b102e38982167a395c834d7b8d4`, which also appeared in the public `/version.json`. The live first response for `/college-study-material` is HTTP 200 with one self canonical, its own title and 84 words of page-specific main content. It links to six active programmes and the school study material directory. A browser check after hydration found the same title, H1 and one self canonical, with 616 words of rendered main content. The hydrated list also contains numerous generated `seed-prog-*` tracks, which require separate quality control.

The initial sitemap-only workflow failed before upload because its temporary SSH connection omitted the Lightsail certificate file. No sitemap generation was published from that attempt, and the temporary SSH access was closed. Commit `19e370e` supplied the certificate, and the corrected workflow completed successfully. It published generation `f4c87014-4a88-4565-8baa-82fbd82abf31` with 38,869 unique preferred URLs in 17 category chunks. The sitemap index now exposes 19 child files and 42,536 total `<loc>` entries, including the separate news sitemap's overlapping entries. The previous index had 42,516 total `<loc>` entries. The three changed directory roots have `<lastmod>2026-12-20</lastmod>` in the live XML. The publisher's temporary SSH access was closed after completion. Search Console's earlier 42,513 discovered-page figure is expected to lag this publication and is not an indexed-page count.

## Remaining risks and follow-up measurements

- The 2,734 tag archive URLs in the current sitemap are covered by the tag template, but some archives may still have too few matching articles. The tag matching fix does not make every archive worth indexing.
- College and course section URLs deliberately consolidate to their parent canonical. They should not all be made self canonical merely to increase the count.
- The six real college study programmes are active, but nested college study material pages still commonly inherit the homepage initial HTML. Generated seed tracks need a content-quality review before broader sitemap promotion.
- Generic unknown routes still have a 200 homepage fallback. A safe 404 design must preserve valid SPA deep links and the Cloudflare free request budget.
- The historical 404/5xx groups include recovered URLs and genuinely missing URLs. Check current logs and exact URLs before changing redirects or sitemap inclusion.
- Compare the pilot URL's current URL Inspection state and the Page indexing trend after Google recrawls. Compare indexed pages, impressions and clicks by page type over the following weeks. A successful request and sitemap entry do not guarantee indexing or rankings.

Sources: Search Console `sc-domain:dekhocampus.com` (private); public HTTP and HTML checks on 20 December; [Google recrawl guidance](https://developers.google.com/search/docs/crawling-indexing/ask-google-to-recrawl); [Google sitemap guidance](https://developers.google.com/search/docs/crawling-indexing/sitemaps/build-sitemap).
