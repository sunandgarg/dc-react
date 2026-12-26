# Course and exam conversion layout

## Scope and baseline

User requested the new college conversion approach for all individual course and exam pages, with a reversible backup. This is a shared React template change, including existing nested detail routes. No database content, ranking URL, canonical rule, metadata generator, sitemap or CRM integration is changed.

Baseline production commit: `0e5d0752fd284c2ea282985e0a6a14736a49f906` (college conversion layout, PR #132). This baseline also preserves article lifecycle timestamp work.

## Evidence and changes

- Both detail templates put advertisement/share modules before their desktop enquiry forms. They now opt into the existing form-first sticky sidebar, with a 370px maximum form column.
- Course hero was image-first and hid its title during entrance animation. Text and the main enquiry now come first, with optional responsive imagery after the decision on mobile.
- Course decision rail advertised an unconditional current-year admission opening and derived a student-interest count from a slug hash. Both unsupported claims are removed. Guidance is framed around course choices, eligibility and fees.
- Mobile preview exposed chat/WhatsApp launchers overlapping the action bar. A course/exam-only body marker now reserves contact-launcher clearance and hides the duplicate generic mobile navigation while the detail action bar is mounted. Cleanup restores the normal state on navigation. The college layout remains unchanged.
- Hero course badges omit repeated generic labels and ambiguous durations without units; stored records remain unchanged.
- Hero enquiry actions are visually primary. Three native section links help course visitors inspect eligibility, fees and colleges, and exam visitors inspect dates, syllabus and pattern. These decision sections start expanded so an anchor does not land on hidden details.
- Exam guidance and application intent are separate. Guidance stays on the page; only the application enquiry continues to a saved HTTP(S) portal after success. Missing portals do not produce fabricated application routes. Existing application lead source IDs remain unchanged.
- Available syllabus PDFs use the existing lead form before continuation. If no file exists, the CTA links to the syllabus section rather than promising a missing download. Existing exam paper download gates remain intact.
- Existing detailed sections, primary evidence, FAQs, bylines, logos, video resources and exam tab indexability rules remain in place. Summary facts are grouped into the overview; duplicate top fact cards are removed. News and secondary enquiry rails move below the core decision content.
- Primary course/exam enquiry forms use the existing simple mode to show the supplied guidance copy without generic urgency. Mobile course/exam actions say guidance rather than suggesting an official application. Their source and entity contexts remain unchanged. Amity college direct-link exceptions remain covered by regression tests.

## Validation before preview

- Frontend suite: 1,022 tests across 164 files passed.
- ESLint: 0 errors, 1 pre-existing `App.tsx` hook dependency warning (`delegated`).
- Vite production bundle passed.
- Prebuild typography and current exam content policy checks passed. The repository exam-refresh diagnostic still labels legacy content artifacts `not_production_ready`, with **0 current-policy failures**. This release does not publish those artifacts.
- Added tests cover optional imagery, heading order/strategy H1, native section links, course enquiry context, unavailable syllabus actions, mobile entity context, and application versus guidance continuation.

Preview and live validation will be recorded in the local release receipt after deployment. No conversion lift or ranking outcome is claimed by these checks.

## Backup and rollback

A local source archive is saved at `work/backups/course-exam-conversion-2026-12-26/before-layout.tar.gz`, with restoration instructions beside it. The baseline is committed in Git. Revert only the new course/exam release commit on a new branch, test and deploy. This retains the college conversion layout and admin article timestamp changes. No database migration requires reversal.
