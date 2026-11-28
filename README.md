# SpecGrid

Gadget spec and comparison site built with Astro. Phones, laptops and tablets, compared side by side with scores for Overall, Gaming, Camera, Battery and Value. Each live device also gets a short AI-written analysis.

## Run the site

```bash
npm install
npm run dev
```

## Live data

Devices are JSON files in `src/content/devices/`. They are filled by `npm run ingest`, which reads the search terms in `scripts/watchlist.txt`.

| Source | Covers | Key |
| --- | --- | --- |
| MobileAPI.dev (primary) | phones, tablets, laptops | `MOBILEAPI_KEY` |
| phone-specs-api (community, free) | phones | none |

When both know a device, the two records are merged and MobileAPI values win.

```bash
MOBILEAPI_KEY=... npm run ingest -- --file scripts/watchlist.txt --limit 2 --prune-samples
npm run ingest -- "Pixel 9" --dry          # preview, writes nothing
npm run ingest -- "Galaxy S25" --source mobileapi
```

`--prune-samples` removes the original demo files once a category has live devices.

### AI analysis

`npm run enrich` writes a summary, strengths, trade-offs and best-for notes into each live device. The model only sees the stored specs and is told not to add facts. It re-runs only when a device's specs change.

Set one of `ANTHROPIC_API_KEY` (Claude, default model `claude-haiku-5-5`) or `GEMINI_API_KEY` (default `gemini-2.5-flash`). Override with `AI_PROVIDER`, `ANTHROPIC_MODEL` or `GEMINI_MODEL`.

### Weekly refresh

Copy `docs/refresh.workflow.yml` to `.github/workflows/refresh.yml`. Add repository secrets `MOBILEAPI_KEY` and one of `ANTHROPIC_API_KEY` / `GEMINI_API_KEY`. It runs every Monday and can be started by hand from the Actions tab. Changes are committed back, which triggers a new site build.

### Manual entries

Copy any file in `src/content/devices/`, edit it, and set `"source": "manual"`. Ingestion never overwrites manual entries.

```bash
npm run validate   # checks every device file
```

## Scoring

`src/lib/metrics.ts` lists each metric, which direction is better, and the weights for each profile.

## Site settings

`src/site.config.ts` holds the site name, tagline and AdSense settings.
