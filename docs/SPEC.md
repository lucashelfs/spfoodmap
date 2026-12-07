# System spec — São Paulo Food Map (v1, as implemented)

## Purpose

Interactive world map. User clicks a country, side panel shows curated São Paulo restaurants serving that country's cuisine. Manual curation, static site, no backend.

## Architecture

Fully static, client-side only. No build step, no bundler, no framework, no npm.

```
spfoodmap/
  pyproject.toml          # uv-managed, zero deps, only for local dev server
  data/
    restaurants.json      # curated restaurant list
    countries-110m.geojson # world country polygons
  index.html
  style.css
  app.js
  src/
    index.html            # redirect stub: old /src/ links → / (keeps #hash)
  docs/
    DATA_SCHEMA.md
    COUNTRIES.md          # reference table of valid countryCode values
    SPEC.md              # this file
```

Runtime deps: D3.js v7 (`d3.min.js`), loaded from unpkg CDN with a Subresource Integrity hash pinned in `index.html`. No API keys, no server-side code, no database.

## Data layer

**`data/restaurants.json`** — JSON array. Each entry:
```json
{
  "id": "unique-slug",
  "name": "Display name",
  "countryCode": "JP",
  "cuisine": "Japanese",
  "neighborhood": "Liberdade",
  "address": "...",
  "price": 2,
  "notes": { "en": "...", "pt": "...", "es": "..." },
  "tags": ["optional"]
}
```
`countryCode` (ISO 3166-1 alpha-2) is the join key to the map — full valid list in `docs/COUNTRIES.md`. `notes` is the only per-language field (site UI has 3 languages, see below); `name`/`cuisine`/`neighborhood`/`address` stay in whatever language the curator wrote them. Full field reference: `docs/DATA_SCHEMA.md`. Currently 3 entries, 2 of them placeholders.

**`data/countries-110m.geojson`** — Natural Earth 110m admin-0 country polygons, sourced from nvkelso/natural-earth-vector (public domain), trimmed down to four properties per feature: `name` (English), `name_pt`, `name_es`, `iso_a2`. ~260KB. `iso_a2` is taken from Natural Earth's `ISO_A2_EH` field, not `ISO_A2` — the latter is `-99` for France, Norway, and a few others due to a disputed-territory data quirk in the source dataset.

Both files are fetched client-side at page load via `d3.json()`, in parallel (`Promise.all`), with relative paths (`data/...`) so it works under a GitHub Pages subpath.

## Rendering (`app.js`)

1. Loads both JSON files, indexes restaurants by `countryCode` into an object (`byCountry`) and features by `iso_a2` (`featureByCode`, skipping the `-99` features Northern Cyprus/Somaliland, which aren't selectable). Antarctica (`AQ`) is dropped before drawing.
2. Builds a D3 geo projection (`d3.geoNaturalEarth1().fitWidth(960, …)`) and a `d3.geoPath`. The map is drawn **once** into a fixed `viewBox` (`0 0 960 H`, H computed from the bounds); the SVG is `width/height: 100%` and the browser scales it. Resizing/rotating needs no JS, and the zoom transform stays valid because it's in viewBox units. The viewBox aspect ratio is also exposed as the `--map-ratio` CSS variable on `#map`.
3. Draws one SVG `<path>` per GeoJSON feature inside a `<g>`.
4. **No basemap tiles.** Ocean/background is a flat CSS color (`#cfe8f3`) on `#map`; only country shapes are drawn. This is deliberate — raster tile providers (tried: OSM direct, CARTO) either blocked hotlinking or required auth; SVG-only avoids that whole class of dependency.
5. Fills, strokes and hover are pure CSS (`style.css`): paths with data get class `has-data` (green `#5cb87a`, pointer cursor); hover darkening (`#3f9c62`) only applies under `@media (hover: hover)` so taps don't leave it stuck on touch screens. `vector-effect: non-scaling-stroke` keeps borders the same thickness at any zoom.
6. `select(code)` — called from a map click or a country-list button — toggles: selecting the already-selected country (or `select(null)`) clears the selection and zooms back to the whole world. Otherwise it stores `selectedCode`, toggles the `selected` class (dark 2px border, `raise()`d), **zooms to the country's bounds** (animated, max 12×, clamped by `zoom.constrain()`), and calls `renderPanel()`. The panel always starts with a list of countries that have restaurants (`.country-list`, buttons with `aria-pressed`), which also covers keyboard users and countries too small to tap; then the localized country name, one `.restaurant-card` per restaurant (sorted by name with `localeCompare` in the current language), or an empty state. Each card shows name, cuisine — neighborhood (plus `$`–`$$$$` if `price` is set, with the BRL-per-person range from `STRINGS.price` as `title`/`aria-label`), address, localized `notes`, `tags` as chips, and an "Open in maps" link (Google Maps search URL for `name, address`, new tab). Countries missing from the 110m data (e.g. `SG`, `HK`, `MT`) still work from the list, named via `Intl.DisplayNames`. The panel is built with `textContent`, never `innerHTML`.
7. URL hash: `select()` writes the selected code to the hash (`#JP`) or removes it on deselect, via `history.replaceState` so no history entries are added (Back leaves the site). On load and on `hashchange`, `selectFromHash()` selects a valid code (in `byCountry` or `featureByCode`, case-insensitive) — only when it differs from the current selection, so it never toggles one off; an empty hash clears the selection. Unknown codes are ignored.
8. Zoom/pan: `d3.zoom()` on the `<svg>`, scale 1–12, `translateExtent` = the viewBox so the world can't be panned off-screen. A "Whole world" button (`#reset-zoom`, top-left of the map, localized) appears whenever zoomed in; it calls `select(null)`, clearing the selection (highlight + panel) and animating back to the full world.

## Internationalization

Three languages: `pt`, `en`, `es`. `STRINGS` object in `app.js` holds UI chrome text (title, subtitle, hint, country-list label, reset-zoom button, empty state, load error, maps link, price ranges). Language resolution order: `localStorage["spfoodmap-lang"]` override → `navigator.language` prefix if it's one of the 3 → `en` fallback. Toggle buttons in the header (`#lang-switcher`) call `setLang()`, which persists the choice and re-renders both the static chrome and the panel.

Country names are localized via `name`/`name_pt`/`name_es` on each GeoJSON feature (sourced from Natural Earth's multilingual name fields). Restaurant `notes` is a per-language object, falling back to `en` if the current language is missing. Other restaurant fields (`name`, `cuisine`, `neighborhood`, `address`) are not translated — single value as curated.

## Styling (`style.css`)

Flex layout: header bar (with the language switcher absolutely positioned top-right), then a row of `#map` (flex: 1, `min-width: 0` so it can shrink below the sidebar's width instead of forcing horizontal scroll) + `#panel` (fixed 320px side panel, scrollable). In portrait below 700px width, `#layout` switches to a column: map on top sized by `aspect-ratio: var(--map-ratio)` (exactly as tall as the drawing, no empty ocean), panel fills the rest. On short screens (`max-height: 500px`, i.e. phone landscape) the header is compacted (subtitle hidden) and the panel narrows to 260px. Uses `100dvh` (dynamic viewport height, mobile-safe) with a `100vh` fallback for older browsers. No CSS framework.

## Local dev

`uv run python -m http.server` from the repo root (uv only manages the Python version/venv; zero project dependencies — stdlib `http.server` is the whole "backend"). Must run from repo root so relative data paths resolve. Open `http://localhost:<port>/`.

## Deploy target

Live on GitHub Pages: `https://lucashelfs.github.io/spfoodmap/` (page served from the repo root; old `src/` links redirect there, keeping the `#hash`), also reachable at `https://helfs.me/spfoodmap/` since that custom domain auto-extends to project sites. Separate repo from the `lucashelfs.github.io` user-site repo, deployed via GitHub's "Deploy from a branch" (branch `main`, folder `/ root`). `.nojekyll` at repo root disables Jekyll processing (it was auto-rendering `README.md` as the homepage before this was added).

## Known gaps / not built

- No search/filter in the panel.
- No automated tests.
- Restaurant list is almost entirely placeholder data.
- Restaurant `name`/`cuisine`/`neighborhood`/`address` aren't translatable, only `notes` is.
