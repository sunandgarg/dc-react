# Sitemap count audit, 30 November 2026

## Observed in Search Console

The submitted `https://dekhocampus.com/sitemap.xml` was last read on 28 November and reports 41,225 discovered URL records across 18 child sitemaps. Every listed child has Success status. The live root now references a newer generation, so this Search Console total is a lagging snapshot.

| Child category | Reported records |
| --- | ---: |
| Colleges | 16,192 |
| Courses | 988 |
| Exams | 8,131 |
| News | 8,575 |
| Scholarships | 120 |
| Study material | 2,674 |
| Other | 961 |
| Recent article sitemap | 3,575 |
| Google News sitemap | 9 |
| **Search Console total** | **41,225** |

The category children contain 37,641 preferred URLs. The recent article and Google News children repeat URLs already in the news category, so the 41,225 total is not a count of distinct indexable pages.

The Page indexing report was last updated on 23 November, before the recent sitemap changes. It reports about 115,000 indexed URLs and 256,000 not indexed among all known URLs. Among the latter, 115,345 are alternative pages with a proper canonical tag. These historical known-URL totals cannot be compared directly to the current sitemap total.

In that same old snapshot, the “All submitted pages” filter shows about 9,210 indexed and 3,570 not indexed. These figures predate the 28 November sitemap generation, so they do not measure its indexing performance.

## Why the sitemap contracted

The earlier publisher submitted 16 nested paths for each of 13,021 active colleges, or 208,336 college section aliases. `CollegeDetail.tsx` and `entityEdgeSeo` canonicalize those paths to the parent college URL. A live `/placements` example for VIT Vellore declares the parent canonical and displays the same full college page, including other sections. Those paths were removed from the sitemap in commit `64bf3bc` to stop submitting nonpreferred duplicates. Generated exam strategy aliases and paper pages without linked papers were removed in commit `539ba78`.

The current publisher includes active database records and live generated filter pages. It rebuilds the college, course, exam, news and other dynamic categories daily, then atomically replaces the sitemap index after child files are written. The 3,000 URL chunk size is below Google's 50,000 URL per file limit and does not truncate the total.

## Requested restoration and remaining work

The user explicitly requested the earlier maximum sitemap coverage. The 16 college section paths per active college were restored in both the static generator and database-backed publisher. At the 13,021-college baseline this adds 208,336 URL records, for roughly 249,561 records before any newer database changes or overlap. The live total must be checked after the publisher runs and Search Console rereads the new index.

These section URLs still canonicalize to the parent college page and show overlapping main content. Re-listing them restores the historical sitemap count, but does not make them independently indexable or guarantee extra traffic. Count growth that can improve indexing requires section-specific initial HTML and content, self canonicals only for qualified sections, real 404s for missing records, and a capacity-safe serving path. Check search traffic to historical section URLs before changing their canonical behavior. Search Console may continue to label these records as alternatives.
