# Restore earlier detail layouts and compact desktop display

Requested: undo the college, course and exam conversion redesigns and set the website desktop display to 85%. The owner explicitly confirmed this is the website display for all desktop visitors.

Layout baseline: `24297339371f3c903c79f121d789e72a67ae5c2a`, immediately before PR #132 and PR #133.

## Changes

- Restored the previous image-first college/course presentation, exam hero/actions, content order, overview summaries, section behaviour and shared sidebar arrangement.
- Removed the conversion-only hero, decision paths, form-priority option, separate exam enquiry component and their feature-specific tests.
- Retained the functional Amity Noida periodic-popup exemption and its regression tests, accessible labels for the mobile dialog/dismiss control, plus neutral copy that does not manufacture open intakes or visitor counts. Missing syllabus files are described as enquiries rather than available downloads.
- Added `zoom: 0.85` on the document only for screen viewports at least 1024px wide. Mobile and print retain their sizing. The desktop root compensates its width for the 0.85 scale and overrides the later `100vw` caps on html/body/root, so it fills the viewport without a right-hand gap. The mobile overflow guard remains in place. Browser zoom controls remain available. CSS zoom recalculates layout rather than leaving transformed blank space: [MDN](https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/Properties/zoom).
- No content records, URLs, canonical rules, sitemap settings, article timestamp functionality, CRM integration or access permissions were changed.

## Validation before preview

997 tests across 158 files passed. ESLint has 0 errors and the pre-existing `App.tsx` hook dependency warning (`delegated`). Prebuild checks and the Vite production bundle passed. Repository exam-refresh diagnostics retain historical artifact warnings with zero current-policy failures.

Byte-for-byte checks confirm the college detail page, college hero, exam detail page, shared sidebar and exam rail match the pre-redesign baseline. The course page differs from that baseline only in truthful unavailable-syllabus enquiry wording; the prior structure is restored.

## Backup and release

The redesigns remain in Git history. A verified archive of 24 affected production source files is also saved at `work/backups/detail-layout-rollback-2026-12-27/before-rollback.tar.gz`, with baseline, file list and checksum beside it. Earlier backups remain available.

Preview and live checks will be recorded in the local release receipt. To undo this rollback later, revert only its final squash commit on a new branch, resolve later-change conflicts, test and deploy. No database reversal is needed.
