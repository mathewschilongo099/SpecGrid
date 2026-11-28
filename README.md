# SpecGrid

Gadget spec and comparison site built with Astro. Phones, laptops and tablets, compared side by side with scores for Overall, Gaming, Camera, Battery and Value.

## Run

```bash
npm install
npm run dev
```

## Add data

Devices are JSON files in `src/content/devices/`.

**Phones from the free API** (no key needed):

```bash
npm run ingest -- "Galaxy S24" "Pixel 9" --limit 3
npm run ingest -- "iPhone 16" --dry   # preview only
```

The API is community-hosted. If it moves, set `PHONE_SPECS_API_URL`.
Existing files are merged, not overwritten: new values win, other fields are kept.

**Laptops and tablets** have no free API, so add a JSON file by hand. Copy any file in `src/content/devices/` and change the values. `category` must be `smartphones`, `laptops` or `tablets`.

**Check everything:**

```bash
npm run validate
```

## How scoring works

`src/lib/metrics.ts` lists each metric, which direction is better, and the weights for each profile. Edit the weights there to change how devices are judged.
