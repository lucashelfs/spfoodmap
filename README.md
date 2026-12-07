# São Paulo Food Map

Interactive world map: click a country, see curated São Paulo restaurants that serve that country's cuisine. Available in Portuguese, English, and Spanish.

## Status: v1, live on GitHub Pages

https://lucashelfs.github.io/spfoodmap/ (also reachable at https://helfs.me/spfoodmap/)

No backend, no build step, no framework. Data is hand-curated in a JSON file.

## Run it locally

`fetch()` of local files doesn't work when opening `index.html` directly (`file://`), so serve it:

```bash
uv run python -m http.server 8000
```

Run from the repo root, then open http://localhost:8000/.

## Stack

- D3.js (via CDN) — renders the world map as SVG paths, no basemap tiles. Clicking a country highlights and zooms to it and shows its restaurants: side panel on wide screens, pull-up panel over a full-screen map on portrait phones. Country links like `…/spfoodmap/#JP` are shareable.
- `data/countries-110m.geojson` — world country borders (Natural Earth 110m, trimmed to `name`, `name_pt`, `name_es`, `iso_a2` properties)
- `data/restaurants.json` — the curated restaurant list, loaded client-side with `fetch()`
- PT/EN/ES language toggle in the header — auto-detects browser language, remembers your choice

## Add a restaurant

Use the `add-restaurant` Claude Code skill (paste one or several reviews, approve one table), or edit `data/restaurants.json` by hand. See `docs/DATA_SCHEMA.md` for the field reference (`countryCode` is any ISO alpha-2 code; `docs/COUNTRIES.md` lists the ones the map can draw).

## Roadmap ideas (not built yet)

- Search / filter restaurants by cuisine or neighborhood (planned once there are ~60+ entries)
- Photos per restaurant
- Support more cities beyond São Paulo
- Move data to a real database + admin UI for curation (only if someone besides the owner starts curating)

See `CLAUDE.md` for conventions to follow when picking up any of these, and `docs/SPEC.md` for the full implementation spec.
