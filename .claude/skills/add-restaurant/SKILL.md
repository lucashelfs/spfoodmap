---
name: add-restaurant
description: Turn one or several pasted São Paulo restaurant reviews (any format — prose, notes-app text, Google Maps reviews, spreadsheet rows) into properly-formatted entries appended to data/restaurants.json, after a single approval table. Use when the user describes or pastes one or more restaurants and wants them added to the food map.
---

Add one or many restaurant entries to `data/restaurants.json` from whatever the user pasted. Suggest batches of ~10 if they paste far more.

## Steps

1. Read `docs/DATA_SCHEMA.md` (field shape), `docs/COUNTRIES.md` (codes the map can draw), and the current `data/restaurants.json` (existing ids, formatting).
2. Split the input into one candidate per restaurant, whatever the format. Parse **all** of them before asking or writing anything.
3. For each candidate, extract:
   - `name` — required. Missing or hedged ("Arábia I think") is an open question.
   - `countryCode` — any valid ISO 3166-1 alpha-2 code, uppercase, inferred from the cuisine/country. `-99` is never valid. Codes not in `docs/COUNTRIES.md` (e.g. `SG`, `HK`, `MT`) are fine — the site lists them in the country list but can't draw them on the map; mark them "not on map" in the table. If the cuisine doesn't map to one country (e.g. "Middle Eastern", "Asian fusion"), it's an open question — don't guess.
   - `cuisine` — short label (e.g. "Japanese", "Peruvian").
   - `neighborhood` — São Paulo neighborhood, if mentioned.
   - `address` — only if given. Never invent or look up-and-guess a street address; missing address is an open question.
   - `price` — optional integer 1–4, BRL per person: `1` under R$60, `2` R$60–120, `3` R$120–250, `4` over R$250. Fill only when the text gives a price signal (a R$ amount, "caro demais", "cheap eats", `$$`); otherwise omit the key.
   - `notes` — optional. If the text has color worth keeping, write it in `en`, `pt`, `es` (translate from the source language). Omit the field if there's nothing to say.
   - `tags` — optional, short, lowercase, single-language (e.g. `izakaya`, `vegan-friendly`). Default `[]`.
4. Only places the curator has personally eaten at. If the text suggests otherwise ("want to try", "heard good things", "on my list"), flag the row as **not added** with the reason — don't write it unless the user confirms they've been.
5. Generate `id`: kebab-case slug of the name. On collision with an existing id **or another row in this batch**, disambiguate (append the neighborhood, then a number).
6. Show **one** approval table, one row per candidate: `id`, name, countryCode (+ "not on map" if applicable), cuisine, neighborhood, address, price, tags, short notes summary, status (`ready` / `question` / `flagged`). Below it, list all open questions together (missing/uncertain names or addresses, ambiguous cuisines, not-eaten flags), numbered by row — don't ask one at a time.
7. Wait for approval. Apply per-row corrections and answers; re-show the table if anything changed materially. Rows still unresolved are skipped (say so), not guessed.
8. Append the approved rows to the JSON array, matching the file's 2-space indentation and key order: `id`, `name`, `countryCode`, `cuisine`, `neighborhood`, `address`, `price`, `notes`, `tags` (omitted keys just drop out).
9. Validate: `python3 -m json.tool data/restaurants.json > /dev/null`. Fix and re-run if it fails.
10. Report what was added and what was skipped. Don't commit — leave that to the user (see `CLAUDE.md` for commit conventions if they ask).
