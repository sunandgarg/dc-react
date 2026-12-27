# Temporary /lp pause

Status: tested locally; deployment verification pending.

Owner request: take `/lp` down for now and restore it later when requested.

## Change

- Pause `/lp`, `/lp/`, `/lp.html` and the `/lp/` namespace at the Cloudflare Worker before asset serving or API access. Return HTTP 503 with a one-hour Retry-After and no-store caching, including query-string and nested variants.
- Show a small temporary-unavailable page with a home link. No lead form, scripts, permanent redirect or noindex directive is added to the paused response.
- Reject the dedicated `/v1/functions/lp-enquiry` endpoint with 503 so previously opened campaign tabs cannot continue submitting while paused. Other lead endpoints are unchanged.
- Make SPA navigation reload into the server response, and apply the same pause to Vite development and preview servers.
- Temporarily omit admissions feeds from parent sitemap indexes and robots feed declarations. The admissions child returns a valid empty URL set. Other feeds and entries are unchanged.

## Preservation and restoration

All original `lp.html`, `lp/*.html`, campaign scripts, images, data and existing enquiries remain intact. `/ad`, `/landing`, `/lpu`, the main site and admin editing remain outside the pause.

The pre-pause release is `61d6702de0a2db6855058a60c93f2f461753c336`. To restore the campaigns, set `admissionsCampaignsPaused` to `false` in `public/lp-availability.js` and deploy. Tests cover preservation of standalone asset responses and restoration of sitemap references. There is no automatic resumption schedule.

## Validation

- Full frontend suite: 1,027 tests passed across 160 files. The final additional HEAD coverage is checked with the focused pause/resume suite.
- Lint: zero errors; one pre-existing `delegated` effect dependency warning in App.tsx.
- Prebuild and production Vite build passed.
- Local sitemap generation and metadata postprocessing passed: well-formed XML, paused campaign URLs omitted, original and built campaign documents still present.
- Before release, live `/lp` and an Amity campaign returned 200; the main site and `/ad/jee-main-2027` also returned 200.

Private validation output: `work/backups/lp-pause-2026-12-27/` relative to the workspace root.
