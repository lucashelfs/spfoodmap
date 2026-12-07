# System spec — São Paulo Food Map (v1, as implemented)

## Purpose

Interactive world map. User clicks a country, a panel (side panel on wide screens, pull-up panel over a full-screen map on portrait phones) shows curated São Paulo restaurants serving that country's cuisine. Manual curation, static site, no backend.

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
`countryCode` (any ISO 3166-1 alpha-2) is the join key to the map — `docs/COUNTRIES.md` lists the codes the map can draw; others (e.g. `SG`, `HK`) appear only in the country list. `notes` is the only per-language field (site UI has 3 languages, see below); `name`/`cuisine`/`neighborhood`/`address` stay in whatever language the curator wrote them. Full field reference: `docs/DATA_SCHEMA.md`. All entries are real curated places; new ones are added with the `add-restaurant` skill (batches, one approval table).

**`data/countries-110m.geojson`** — Natural Earth 110m admin-0 country polygons, sourced from nvkelso/natural-earth-vector (public domain), trimmed down to four properties per feature: `name` (English), `name_pt`, `name_es`, `iso_a2`. ~260KB. `iso_a2` is taken from Natural Earth's `ISO_A2_EH` field, not `ISO_A2` — the latter is `-99` for France, Norway, and a few others due to a disputed-territory data quirk in the source dataset.

Both files are fetched client-side at page load via `d3.json()`, in parallel (`Promise.all`), with relative paths (`data/...`) so it works under a GitHub Pages subpath.

## Rendering (`app.js`)

1. Loads both JSON files, indexes restaurants by `countryCode` into an object (`byCountry`) and features by `iso_a2` (`featureByCode`, skipping the `-99` features Northern Cyprus/Somaliland, which aren't selectable). Antarctica (`AQ`) is dropped before drawing.
2. Builds a D3 geo projection (`d3.geoNaturalEarth1().fitWidth(960, …)`) and a `d3.geoPath`. Paths are drawn **once** in fixed 960×H "world units" (H computed from the bounds); the SVG is `width/height: 100%` of `#map`, and the d3-zoom transform maps world units to box pixels. `layout()` runs on load and from a `ResizeObserver` on `#map`: it measures the box and sets `fit` (whole world fits, with bands) and `fill` (box covered, sides cropped) scales, `zoom.extent` = the box, `scaleExtent` = `[fit, fill × 12]`. It then re-applies the view: the selected country if any, else the start view if the user hasn't moved the map, else it keeps the user's current center and zoom.
3. Draws one SVG `<path>` per GeoJSON feature inside a `<g>`.
4. **No basemap tiles.** Ocean/background is a flat CSS color (`#cfe8f3`) on `#map`; only country shapes are drawn. This is deliberate — raster tile providers (tried: OSM direct, CARTO) either blocked hotlinking or required auth; SVG-only avoids that whole class of dependency.
5. Fills, strokes and hover are pure CSS (`style.css`): land is concrete grey, paths with data get class `has-data` (plate blue, pointer cursor), the selected country is MASP red; hover darkening only applies under `@media (hover: hover)` so taps don't leave it stuck on touch screens. `vector-effect: non-scaling-stroke` keeps borders the same thickness at any zoom.
6. `select(code)` — called from a map click or a country-list button — toggles: selecting the already-selected country (or `select(null)`) clears the selection and goes back to the start view. Otherwise it stores `selectedCode`, toggles the `selected` class (dark 2px border, `raise()`d), **zooms to the country's bounds** (animated, clamped by `zoom.constrain()`; on portrait phones centered in the area above the half-open panel), opens the phone panel to half, and calls `renderPanel()` (which fills `#panel-body`). The panel always starts with a list of countries that have restaurants (`.country-list`, buttons with `aria-pressed`), which also covers keyboard users and countries too small to tap; then the localized country name, one `.restaurant-card` per restaurant (sorted by name with `localeCompare` in the current language), or an empty state. Each card shows name, cuisine — neighborhood (plus `$`–`$$$$` if `price` is set, with the BRL-per-person range from `STRINGS.price` as `title`/`aria-label`), the street part of the address (text before the first " - "; the maps link uses the full address), localized `notes`, `tags` as chips, and an "Open in maps" link (Google Maps search URL for `name, address`, new tab). Countries missing from the 110m data (e.g. `SG`, `HK`, `MT`) still work from the list, named via `Intl.DisplayNames`. The panel is built with `textContent`, never `innerHTML`.
7. URL hash: `select()` writes the selected code to the hash (`#JP`) or removes it on deselect, via `history.replaceState` so no history entries are added (Back leaves the site). On load and on `hashchange`, `selectFromHash()` selects a valid code (in `byCountry` or `featureByCode`, case-insensitive) — only when it differs from the current selection, so it never toggles one off; an empty hash clears the selection. Unknown codes are ignored.
8. Zoom/pan: `d3.zoom()` on the `<svg>`, `translateExtent` = the world so it can't be panned off-screen (no wrap-around). **Start view**: on portrait phones (`PHONE` media query) the map **fills** the box, centered on São Paulo; on wide screens it **fits** the whole world (filling a desktop box would crop ~40% of the width, e.g. Japan). Zooming out always reaches the whole world (`fit`). A "Reset map" button (`#reset-zoom`, top-left of the map, localized) appears whenever the view isn't the untouched start view or a country is selected; it calls `select(null)`, clearing the selection (highlight + panel) and animating back to the start view.
9. Phone pull-up panel: `#panel[data-sheet]` is `collapsed` (handle + country row) at start and when nothing is selected, `half` when a country is selected, `full` via the handle (`#sheet-handle`, toggles half ↔ full). Tap only, no drag. `SHEET_HALF` in `app.js` must match the `half` height in `style.css`. Back still leaves the site (no history entries).

## Internationalization

Three languages: `pt`, `en`, `es`. `STRINGS` object in `app.js` holds UI chrome text (title, short phone title, panel intro text (`hint`), country-list label, reset-zoom button, panel-handle label, empty state, load error, maps link, price ranges). Language resolution order: `localStorage["spfoodmap-lang"]` override → `navigator.language` prefix if it's one of the 3 → `en` fallback. Toggle buttons in the header (`#lang-switcher`) call `setLang()`, which persists the choice and re-renders both the static chrome and the panel.

Country names are localized via `name`/`name_pt`/`name_es` on each GeoJSON feature (sourced from Natural Earth's multilingual name fields). Restaurant `notes` is a per-language object, falling back to `en` if the current language is missing. Other restaurant fields (`name`, `cuisine`, `neighborhood`, `address`) are not translated — single value as curated.

## Styling (`style.css`)

Visual direction "Placa de rua": São Paulo's blue enamel street-name plates. Restaurant names render as plates (district line + name in capitals, white on blue with an inset white rule), country buttons are small plates, and red (`--masp`) is used only for the selected country/button. Colours are CSS variables in `:root` (`--placa`, `--masp`, `--concrete`, `--haze`, `--asphalt`, `--muted`). Type is Barlow Regular for text and Barlow Condensed SemiBold for the title, headings and plates, self-hosted in `fonts/` (OFL licence in `fonts/OFL.txt`, preloaded in `index.html`); scale 2 / 1.25 / 1 / 0.85rem. No card borders or shadows.

Flex layout: header bar (title left, language switcher right), then a row of `#map` (flex: 1, `min-width: 0` so it can shrink below the sidebar's width instead of forcing horizontal scroll) + `#panel` (fixed 340px side panel, scrollable). In portrait below 700px width (same query as `PHONE` in `app.js`): one thin header bar (short title `#title-short`, language buttons), the map fills the rest of the screen, and `#panel` becomes a pull-up panel over it (absolute, rounded top, `height` 5.25rem / 50% / 90% by `data-sheet`, animated unless the visitor prefers reduced motion). The country row is one sideways-scrolling line there; on wide screens it wraps. On short screens (`max-height: 500px`, i.e. phone landscape) the header is compacted and the panel narrows to 280px. Uses `100dvh` (dynamic viewport height, mobile-safe) with a `100vh` fallback for older browsers. Visible `:focus-visible` outline, language buttons at least 40px on touch screens, and the map zoom/panel animations are skipped under `prefers-reduced-motion`. No CSS framework.

## Local dev

`uv run python -m http.server` from the repo root (uv only manages the Python version/venv; zero project dependencies — stdlib `http.server` is the whole "backend"). Must run from repo root so relative data paths resolve. Open `http://localhost:<port>/`.

## Deploy target

Live on GitHub Pages: `https://lucashelfs.github.io/spfoodmap/` (page served from the repo root; old `src/` links redirect there, keeping the `#hash`), also reachable at `https://helfs.me/spfoodmap/` since that custom domain auto-extends to project sites. Separate repo from the `lucashelfs.github.io` user-site repo, deployed via GitHub's "Deploy from a branch" (branch `main`, folder `/ root`). `.nojekyll` at repo root disables Jekyll processing (it was auto-rendering `README.md` as the homepage before this was added).

## Known gaps / not built

- No search/filter in the panel.
- No automated tests.
- Restaurant list is still small (growing toward ~20–25 places before sharing).
- Restaurant `name`/`cuisine`/`neighborhood`/`address` aren't translatable, only `notes` is.
