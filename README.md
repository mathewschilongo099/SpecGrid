# SpecGrid

Gadget spec and comparison site built with Astro. Phones, laptops and tablets, compared side by side with scores for Overall, Gaming, Camera, Battery and Value. Each live device also gets a short AI-written analysis.

## Run the site

```bash
npm install
npm run dev
```

## Admin dashboard

The admin lives in `admin-app/` and is deployed as its own Cloudflare Worker (`specgrid-admin`), so the public website has no `/admin` page. In Cloudflare, create a Worker from this repository with **Root directory** `admin-app`, no build command, and deploy command `npx wrangler deploy`. For a second lock, enable Cloudflare Access on that Worker's address and allow only your email. Logging in also needs a GitHub access token.

New devices found by the pipeline are saved as drafts (`"draft": true`) without photos. Review, add photos and publish them in the admin. Devices deleted there are not added again.

The dashboard has: overview, devices (labels, featured, bulk actions, CSV export), brands, announcement bar, maintenance mode, settings, backup download, activity log and system health. It also manages categories, brand logos, recommended comparisons and the comparison limit, a media library and CSV import. It also has a homepage editor with draft and publish, simple pages, menus and footer links, accent colour, logo and favicon, per-page search text and an automatic sitemap and robots.txt. It also has an ads and affiliates overview with an editable disclosure, support contact details (footer link and per-device "Report an error" links), an access guide and a dashboard list of things that need attention. It also has Cloudflare Web Analytics connection, a security centre with real checks, and backup download with restore. It can also use an optional backend (a Cloudflare Worker with a D1 database in `api/`, set up with `docs/backend.md`) for a contact form and error reports with a Messages inbox, privacy-friendly page and buy-click counts, and team roles (owner, editor, support). There is one level of access: whoever holds a GitHub token with write access. Separate roles, visitor analytics, messages and user accounts need a server and database, which this static site does not have yet.

## Live data pipeline

`npm run refresh` runs everything, and the GitHub workflow runs the same command every day:

1. **Discover** (`scripts/discover.mjs`): Gemini with Google Search lists recently launched phones, laptops and tablets and saves the names to `scripts/watchlist.auto.txt`.
2. **Fetch specs** (`scripts/ingest.mjs`): looks up every name in `scripts/watchlist.txt` (your list) and `watchlist.auto.txt` across the sources below. Terms that already have live data are skipped to save API credits.
3. **Analyse** (`scripts/enrich.mjs`): writes a summary, strengths, trade-offs and best-for notes for new or changed devices.
4. **Validate** (`scripts/validate.mjs`): checks every device file.

### Sources

| Source | Covers | Key | Role |
| --- | --- | --- | --- |
| MobileAPI.dev | phones, tablets, laptops | `MOBILEAPI_KEY` | primary, its values win |
| phone-specs-api (community) | phones | none | fills gaps |
| gemini-web (Gemini + Google Search) | phones, tablets, laptops | `GEMINI_API_KEY` | fallback for terms no API knows |

`gemini-web` records are range-checked and the device name must match the search term, but they come from web search rather than a spec database. Records are labelled with their source on the device page.

To add a source, create `scripts/sources/<name>.mjs` that exports `fetchPhones(query, limit)` returning `[{ slug, device }]`, then register it in `ALL` and `ORDER` in `scripts/ingest.mjs`.

### Commands

```bash
npm run refresh                                   # whole pipeline
npm run ingest -- "Pixel 9" --dry                 # preview one lookup, writes nothing
npm run ingest -- "Galaxy S25" --source mobileapi # force one source
npm run discover -- --dry                         # see what discovery would add
npm run enrich -- --force                         # regenerate all analysis
npm run validate
```

### Keys (GitHub repository secrets)

`MOBILEAPI_KEY`, `GEMINI_API_KEY`, and optionally `ANTHROPIC_API_KEY`. Analysis uses Claude if its key is set, otherwise Gemini. Override with `AI_PROVIDER`, `ANTHROPIC_MODEL` or `GEMINI_MODEL`. On the Gemini free tier the scripts pause between calls to stay under the rate limit.

### Workflow

Copy `docs/refresh.workflow.yml` to `.github/workflows/refresh.yml`. It runs `node scripts/refresh.mjs` and commits changes, which triggers a new site build. Pipeline changes live in the scripts, so the workflow file rarely needs editing.

### Manual entries

Copy any file in `src/content/devices/`, edit it, and set `"source": "manual"`. Ingestion never overwrites manual entries.

## Scoring

`src/lib/metrics.ts` lists each metric, which direction is better, and the weights for each profile.

## Site settings

`src/site.config.ts` holds the site name, tagline and AdSense settings.
