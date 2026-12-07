# CLAUDE.md — São Paulo Food Map

Project: interactive world map, click a country → see curated São Paulo restaurants serving that cuisine.

## Stack (deliberate, keep it this way until there's a real reason not to)

- Plain HTML/CSS/JS at the repo root (`index.html`, `app.js`, `style.css`), no framework, no bundler, no npm. Deployed on GitHub Pages at https://lucashelfs.github.io/spfoodmap/ (also https://helfs.me/spfoodmap/) — separate repo from the `lucashelfs.github.io` user-site repo, see `docs/SPEC.md` for the deploy setup.
- D3.js (v7, `d3-geo` + `d3-selection`) loaded from CDN with SRI hash (`index.html`) — draws the world map as SVG paths from the GeoJSON, no basemap tiles. Chosen over Leaflet: no tile server/API-key dependency, pure SVG fits a static GH Pages deploy.
- Data loaded client-side via `d3.json()` (also plain `fetch()` under the hood) from static files in `data/`, using relative paths (`data/...`) so it works under the GH Pages subpath.
- Run locally with `uv run python -m http.server` from the repo root — `file://` won't work because loading local JSON is blocked. `pyproject.toml` has zero dependencies (stdlib `http.server` is enough); don't add deps unless the project actually needs a Python package.

Don't introduce React/Vite/webpack/etc. for this project unless the scope genuinely outgrows plain JS (e.g. real component state complexity). Don't add a backend/database until curation volume or multi-user editing actually requires it. Don't add basemap tiles back without checking the provider's usage policy allows unauthenticated hotlinking (OSM's own tile server blocks it, CARTO's free tier isn't guaranteed either) — SVG-only has worked fine so far.

## Files

- `data/restaurants.json` — the curated restaurant list. Schema in `docs/DATA_SCHEMA.md`. Use the `add-restaurant` skill (`.claude/skills/add-restaurant/`) to add an entry from a prose description instead of hand-editing the JSON.
- `data/countries-110m.geojson` — world country borders, trimmed to four properties per feature: `name` (English), `name_pt`, `name_es`, `iso_a2` (ISO 3166-1 alpha-2, from Natural Earth's `ISO_A2_EH` field — see Conventions). Source: Natural Earth 110m via nvkelso/natural-earth-vector, public domain.
- `docs/COUNTRIES.md` — generated reference table of the country codes the map can draw (any ISO alpha-2 is a valid `countryCode`, see Conventions). Regenerate from `countries-110m.geojson` if that file changes.
- `app.js` — loads both JSON files, renders the D3 SVG map, highlights countries present in `restaurants.json`, `select()` (map click or panel country-list button) highlights + zooms to the country and renders the side panel, handles PT/EN/ES language switching (`STRINGS`, `setLang()`). Paths are in fixed world units; `layout()` (on load + `ResizeObserver`) sets fit/fill zoom limits from the `#map` box and re-applies the view — don't re-fit the projection. Portrait phones (`PHONE` query, mirrored in `style.css`) get a fill start view centered on São Paulo and a tap-to-toggle pull-up panel (`#panel[data-sheet]`); wide screens fit the whole world with a side panel. Map colors/hover live in `style.css`, not JS.
- `index.html` / `style.css` — page shell + styling. `index.html` loads `style.css?v=…` and `app.js?v=…`: **bump the `v` date whenever either file changes**, otherwise phones that cached the old file (GitHub Pages caches 10 min) mix new HTML with old JS/CSS and break.
- `src/index.html` — redirect stub only, keeps old `…/src/…#XX` links working (forwards the hash). Don't put app code back in `src/`.

## Conventions

- Commits: no "Co-Authored-By: Claude" line, no Claude signing.
- Commits follow [Conventional Commits](https://www.conventionalcommits.org/): `<type>[optional scope]: <description>`. Types: `feat`, `fix`, `docs`, `style`, `refactor`, `test`, `chore`. Breaking change: `!` after type/scope (`feat!: ...`) or a `BREAKING CHANGE:` footer.
- `restaurants.json` entries' `countryCode` must be any valid ISO 3166-1 alpha-2 code (uppercase, never `-99`). Codes missing from the 110m map (micro-states like `SG`, `HK`, `MT`) appear only in the country list, not on the map. If a country that is on the map isn't highlighting, check the code matches its `iso_a2` exactly (case-sensitive). See `docs/COUNTRIES.md` for the codes the map can draw.
- Site supports 3 languages (`pt`/`en`/`es`, see `STRINGS` in `app.js`). Only `restaurants.json`'s `notes` field is per-language (object with `en`/`pt`/`es` keys, falls back to `en`); `name`/`cuisine`/`neighborhood`/`address` stay single-language as curated. If you add a new UI string, add it to `STRINGS` for all 3 languages, don't hardcode English.
- Keep `countries-110m.geojson` trimmed — only `name`, `name_pt`, `name_es`, `iso_a2` properties. If you regenerate/replace this file, use `ISO_A2_EH` (not `ISO_A2`) for `iso_a2` — Natural Earth's plain `ISO_A2` is `-99` for France, Norway, and a couple others, `ISO_A2_EH` fixes that.
- No secrets, no API keys — this project has none yet, keep it that way for as long as possible (v1 is fully static/local).

## Roadmap / next steps (update this as work progresses)

Goal: share the site on a food subreddit once curated (~20–25 places, ~12–15 countries). Only the owner curates; only places they've eaten at. Reddit suggestions → GitHub issues labelled `needs-triage`.

- [x] Replace placeholder restaurant entries with real curated picks.
- [x] #1 Serve the page from the repo root (clean share URL).
- [x] #2 Shareable country links (`#JP`), maps links, tags and price on cards. Blocked by #1.
- [ ] #3 Link preview tags + screenshot. Screenshot once the map is well filled.
- [x] #4 Batch support in the `add-restaurant` skill.
- [x] #5 Bigger phone map: start view fills the box (zoom out to whole world), full-screen map + tap-to-toggle pull-up panel on portrait phones.
- Deferred: search/filter until ~60+ entries; neighborhood grouping at ~15+ places per country; database only if someone else starts curating.

## Agent skills

### Issue tracker

GitHub Issues on `lucashelfs/spfoodmap`, via the `gh` CLI. See `docs/agents/issue-tracker.md`.

### Triage labels

Default vocabulary: `needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`. See `docs/agents/triage-labels.md`.

### Domain docs

Single-context: one `GLOSSARY.md` + `docs/adr/` at the repo root (created lazily). See `docs/agents/domain.md`.
