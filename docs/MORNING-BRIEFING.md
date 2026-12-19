# Morning Briefing — Antora Supplemental Hybrid Wiki

**Built, tested, verified in a live browser, and deployed overnight on 2026-12-19.**

## Live Production URLs

- **Primary URL (custom domain, TLS live):** https://wiki.antora-supplemental.org
- **Workers.dev fallback:** https://antora-wiki.rj-amdphreak.workers.dev
- **Health check:** https://wiki.antora-supplemental.org/healthz (`38` pages, `29` templates, `10` categories, `3` indexed Antora 3 pages, `0` drifted refs)
- **OpenAPI 3.1 schema:** https://wiki.antora-supplemental.org/api/v1/openapi.json
- **MediaWiki Action API:** https://wiki.antora-supplemental.org/w/api.php?action=query&meta=siteinfo&format=json
- **Sitemap / Robots:** https://wiki.antora-supplemental.org/sitemap.xml · https://wiki.antora-supplemental.org/robots.txt

## Key Pages to Try First

1. **Main Page:** https://wiki.antora-supplemental.org/wiki/Main_Page
2. **45-row Sortable Sticky Header Matrix:** https://wiki.antora-supplemental.org/wiki/Reference:Antora_3_Extensions_Matrix
3. **Full Wikitext Formatting Guide:** https://wiki.antora-supplemental.org/wiki/Reference:Wikitext_Formatting_Guide
4. **Live Antora 3 Fragment Transclusion:** https://wiki.antora-supplemental.org/wiki/Project:Antora_Hybrid_Architecture
5. **Markdown API & CLI Guide:** https://wiki.antora-supplemental.org/wiki/Guide:API_and_Agent_Automation
6. **AsciiDoc Content-Model Demo:** https://wiki.antora-supplemental.org/wiki/Reference:AsciiDoc_in_Wiki
7. **Antora Bridge & Drift Queue:** https://wiki.antora-supplemental.org/wiki/Special:AntoraBridge
8. **Settings & Git Backup Schedule:** https://wiki.antora-supplemental.org/wiki/Special:Settings
9. **Upstream MediaWiki Patch Page:** https://wiki.antora-supplemental.org/wiki/Project:MediaWiki_Sticky_Headers_Patch

## Verification Summary

- **Unit & Integration Tests:** 100% green (`wikitext` 10/10, `wiki-app` 4/4, `wiki-bridge` 3/3, `wiki-cli` 1/1, `demo-antora` 1/1).
- **Live Browser Verification (1400×875):** 8/8 checks passed with **0 console errors** and **0 failed network requests**.
  - Single-row sortable sticky `<thead>` pins flush at `y=52px` right below `.hybrid-topbar` (including after sorting by `Layer`).
  - Multi-row `colspan`/`rowspan` sticky `<thead>` stacks flush (`y=52px` + `y=81.44px`) with crisp inset borders.
  - Split-pane live editor preview, unified Search dropdown (`Live Wiki` + `Antora 3 Docs`), live Antora 3 fragment transclusion, collapsible nested lists, self-service password reset on `Special:Login`, and `Special:AntoraBridge` (0 drifted refs) all verified live.
- **Upstream MediaWiki Patches:** Both patches in `upstream-mediawiki-patch/` pass `git apply --check` against fresh `wikimedia/mediawiki` and `wikimedia/mediawiki-skins-Vector` `master`.

## Recommended Quick Setup (Optional Human Steps)

1. **Create your Admin Account:** Open https://wiki.antora-supplemental.org/wiki/Special:Login — the first signup automatically becomes Admin (includes self-service password reset right on the sign-in surface).
2. **Enable Automated Daily/Weekly Git Backups:**
   - Create a fine-grained GitHub PAT (`contents: write`) scoped to a backup repo (e.g., `antora-supplemental/wiki-backups`).
   - Run `cd packages/wiki-app && npx wrangler secret put GITHUB_BACKUP_TOKEN`.
   - Set `owner/repo` and choose **Daily** or **Weekly** in https://wiki.antora-supplemental.org/wiki/Special:Settings (an hourly Cloudflare Cron Trigger `0 * * * *` checks when backups are due).
   - You can also download full JSON backup archives immediately anytime without a GitHub token.
3. **Optional Backblaze B2 Media Storage:** Set `S3_ENDPOINT`, `S3_BUCKET`, `S3_REGION`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY` via `wrangler secret put` (built-in D1 media store works up to 2 MB out of the box).
4. **Optional Outbound Email for Password Reset Links:** Set `MAIL_API_KEY` + `MAIL_FROM` (until set, the reset flow honestly notes outbound email is unconfigured).
5. **Submit Sticky Table Headers to Upstream MediaWiki:** Follow `upstream-mediawiki-patch/GERRIT-SUBMISSION-GUIDE.md` using your Wikimedia Developer SSH key (and build a custom Docker image anytime with `upstream-mediawiki-patch/custom-build/build-patched-mediawiki.ps1`).
6. **Wire into `dev-centr/docs` & `antora-supplemental/docs`:** Add `@antora-supplemental/wiki-bridge` to `antora-playbook.yml` (snippet in `README.adoc`) and set `ANTORA_WIKI_TOKEN` as a CI secret (your local copy of the bootstrap token lives strictly in gitignored `packages/wiki-app/.dev.vars`).
