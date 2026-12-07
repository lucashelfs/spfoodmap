// Map paths are drawn once in fixed W×H "world units"; the zoom transform maps them to the
// #map box in pixels. layout() recomputes the fit/fill scales whenever the box resizes.
const W = 960;
const MAX_ZOOM = 12; // relative to the "fill" scale
const SAO_PAULO = [-46.63, -23.55];
// Portrait phones: full-screen map + pull-up panel. Keep in sync with the media query in style.css.
const PHONE = matchMedia("(max-width: 700px) and (orientation: portrait)");
const SHEET_HALF = 0.5; // keep in sync with #panel[data-sheet="half"] height in style.css
const NO_CODE = "-99"; // Natural Earth's code for Northern Cyprus / Somaliland
const LANG_KEY = "spfoodmap-lang";
const SUPPORTED_LANGS = ["pt", "en", "es"];

const STRINGS = {
  en: {
    title: "World Food Map of São Paulo",
    titleShort: "World Food in SP",
    sheet: "Expand or shrink the list",
    hint: "Places in São Paulo I've eaten at, sorted by where their food comes from. Pick a blue country on the map or in the list above.",
    countries: "Countries with restaurants",
    reset: "Reset map",
    empty: "No restaurants curated for this country yet.",
    loadError: "Failed to load map data",
    openInMaps: "Open in maps",
    price: ["under R$60 per person", "R$60–120 per person", "R$120–250 per person", "over R$250 per person"],
  },
  pt: {
    title: "Mapa Mundi da Gastronomia em São Paulo",
    titleShort: "Gastronomia do Mundo em SP",
    sheet: "Expandir ou recolher a lista",
    hint: "Lugares em São Paulo onde já comi, organizados pelo país de origem da cozinha. Escolha um país azul no mapa ou na lista acima.",
    countries: "Países com restaurantes",
    reset: "Redefinir mapa",
    empty: "Nenhum restaurante cadastrado para este país ainda.",
    loadError: "Falha ao carregar os dados do mapa",
    openInMaps: "Abrir no mapa",
    price: ["até R$60 por pessoa", "R$60–120 por pessoa", "R$120–250 por pessoa", "acima de R$250 por pessoa"],
  },
  es: {
    title: "Mapa Mundial de la Gastronomía en São Paulo",
    titleShort: "Gastronomía del Mundo en SP",
    sheet: "Expandir o contraer la lista",
    hint: "Lugares en São Paulo donde ya comí, ordenados por el país de origen de su cocina. Elige un país azul en el mapa o en la lista de arriba.",
    countries: "Países con restaurantes",
    reset: "Restablecer mapa",
    empty: "Todavía no hay restaurantes para este país.",
    loadError: "Error al cargar los datos del mapa",
    openInMaps: "Abrir en el mapa",
    price: ["menos de R$60 por persona", "R$60–120 por persona", "R$120–250 por persona", "más de R$250 por persona"],
  },
};

function detectLang() {
  const saved = localStorage.getItem(LANG_KEY);
  if (SUPPORTED_LANGS.includes(saved)) return saved;
  const browserLang = (navigator.language || "en").slice(0, 2).toLowerCase();
  return SUPPORTED_LANGS.includes(browserLang) ? browserLang : "en";
}

let currentLang = detectLang();

function t(key) {
  return STRINGS[currentLang][key];
}

const panelEl = document.getElementById("panel");
const panel = document.getElementById("panel-body");
const sheetHandle = document.getElementById("sheet-handle");
const mapEl = document.getElementById("map");
const titleEl = document.getElementById("title");
const titleShortEl = document.getElementById("title-short");
const resetBtn = document.getElementById("reset-zoom");

let selectedCode = null;
let byCountry = {};
let featureByCode = {};
let svg, g, zoom, path, H;
let bw, bh, fit, fill, startCenter; // #map box size (px), whole-world-fits / box-covered scales
let atStart = true; // showing the start view, untouched by the user

// Natural Earth 110m lacks micro-states (e.g. SG, HK, MT): fall back to the browser's region names.
function countryName(code) {
  const p = featureByCode[code]?.properties;
  return (
    (p && ((currentLang === "pt" && p.name_pt) || (currentLang === "es" && p.name_es) || p.name)) ||
    new Intl.DisplayNames([currentLang], { type: "region" }).of(code)
  );
}

function el(tag, className, text) {
  const e = document.createElement(tag);
  if (className) e.className = className;
  if (text != null) e.textContent = text;
  return e;
}

function restaurantCard(r) {
  const div = el("article", "restaurant-card");
  const notes = r.notes && (r.notes[currentLang] || r.notes.en);
  // Name as a São Paulo street plate: district line on top, name below.
  const plate = el("div", "plate");
  plate.append(el("span", "plate-area", r.neighborhood), el("h3", null, r.name));
  const meta = el("p", "meta");
  meta.append(el("span", null, r.cuisine));
  if (r.price >= 1 && r.price <= 4) {
    const price = el("span", "price", "$".repeat(r.price));
    price.title = t("price")[r.price - 1];
    price.setAttribute("role", "img");
    price.setAttribute("aria-label", price.title);
    meta.append(price);
  }
  div.append(plate, meta, el("p", "address", r.address.split(" - ")[0]));
  if (notes) div.append(el("p", "notes", notes));
  if (r.tags?.length) {
    const tags = el("ul", "tags");
    tags.append(...r.tags.map((tag) => el("li", null, tag)));
    div.append(tags);
  }
  const link = el("a", "maps-link", t("openInMaps"));
  link.href = "https://www.google.com/maps/search/?api=1&query=" + encodeURIComponent(`${r.name}, ${r.address}`);
  link.target = "_blank";
  link.rel = "noopener";
  div.append(link);
  return div;
}

function countryList() {
  const nav = el("nav", "country-list");
  nav.setAttribute("aria-label", t("countries"));
  Object.keys(byCountry)
    .sort((a, b) => countryName(a).localeCompare(countryName(b), currentLang))
    .forEach((code) => {
      const btn = el("button", null, `${countryName(code)} (${byCountry[code].length})`);
      btn.type = "button";
      btn.setAttribute("aria-pressed", code === selectedCode);
      btn.addEventListener("click", () => select(code));
      nav.append(btn);
    });
  return nav;
}

function renderPanel() {
  panel.replaceChildren(countryList());
  if (!selectedCode) {
    panel.append(el("p", "hint", t("hint")));
    return;
  }
  panel.append(el("h2", null, countryName(selectedCode)));
  const restaurants = byCountry[selectedCode] || [];
  if (!restaurants.length) {
    panel.append(el("p", "empty", t("empty")));
    return;
  }
  panel.append(
    ...[...restaurants].sort((a, b) => a.name.localeCompare(b.name, currentLang)).map(restaurantCard)
  );
}

// Transform that puts world point `center` in the middle of the visible box area.
function view(center, k, visibleH = bh) {
  const t = d3.zoomIdentity.translate(bw / 2, visibleH / 2).scale(k).translate(-center[0], -center[1]);
  return zoom.constrain()(t, [[0, 0], [bw, bh]], zoom.translateExtent());
}

// Phones open filled and centered on São Paulo; wide screens fit the whole world
// (filling a desktop box would crop ~40% of the world, e.g. Japan).
function startView() {
  return PHONE.matches ? view(startCenter, fill) : view([W / 2, H / 2], fit);
}

// Zoom so small countries become big enough to see and tap, centered above the half-open sheet.
function countryView(f) {
  const [[x0, y0], [x1, y1]] = path.bounds(f);
  const visibleH = PHONE.matches ? bh * (1 - SHEET_HALF) : bh;
  const k = Math.max(fit, Math.min(fill * MAX_ZOOM, 0.8 * Math.min(bw / (x1 - x0), visibleH / (y1 - y0))));
  return view([(x0 + x1) / 2, (y0 + y1) / 2], k, visibleH);
}

const REDUCED_MOTION = matchMedia("(prefers-reduced-motion: reduce)");

function moveTo(t, animate) {
  (animate && !REDUCED_MOTION.matches ? svg.transition().duration(750) : svg).call(zoom.transform, t);
}

function updateResetBtn() {
  resetBtn.hidden = atStart && !selectedCode;
}

// Measure the box, update zoom limits, re-apply the view. Runs on load and on every resize/rotation.
function layout() {
  const prev = bw && d3.zoomTransform(svg.node());
  const prevCenter = prev && prev.invert([bw / 2, bh / 2]);
  bw = mapEl.clientWidth;
  bh = mapEl.clientHeight;
  if (!bw || !bh) return;
  fit = Math.min(bw / W, bh / H);
  fill = Math.max(bw / W, bh / H);
  zoom.extent([[0, 0], [bw, bh]]).scaleExtent([fit, fill * MAX_ZOOM]);
  const f = featureByCode[selectedCode];
  if (f) moveTo(countryView(f));
  else if (atStart || !prev) moveTo(startView());
  else moveTo(view(prevCenter, Math.max(fit, Math.min(fill * MAX_ZOOM, prev.k)))); // keep the user's view
}

// Selecting the already-selected country (or null) deselects and goes back to the start view.
function select(code) {
  selectedCode = code === selectedCode ? null : code;
  // replaceState, not pushState: Back should leave the site, not step through countries.
  history.replaceState(null, "", selectedCode ? `#${selectedCode}` : location.pathname + location.search);
  g.selectAll("path").classed("selected", (d) => d.properties.iso_a2 === selectedCode);
  g.selectAll("path.selected").raise();

  const f = featureByCode[selectedCode];
  atStart = !f;
  moveTo(f ? countryView(f) : startView(), true);
  panelEl.dataset.sheet = selectedCode ? "half" : "collapsed";
  updateResetBtn();
  renderPanel();
}

// Shareable links: #JP selects Japan. Only acts when the hash differs, so it never toggles a country off.
function selectFromHash() {
  const code = location.hash.slice(1).toUpperCase();
  if (!code) {
    if (selectedCode) select(null);
  } else if (code !== selectedCode && /^[A-Z]{2}$/.test(code) && (code in byCountry || code in featureByCode)) {
    select(code);
  }
}

function applyStaticText() {
  document.documentElement.lang = currentLang;
  titleEl.textContent = t("title");
  titleShortEl.textContent = t("titleShort");
  sheetHandle.setAttribute("aria-label", t("sheet"));
  resetBtn.textContent = t("reset");
  document.querySelectorAll("#lang-switcher button").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.lang === currentLang);
  });
}

function setLang(lang) {
  currentLang = lang;
  localStorage.setItem(LANG_KEY, lang);
  applyStaticText();
  renderPanel();
}

document.querySelectorAll("#lang-switcher button").forEach((btn) => {
  btn.addEventListener("click", () => setLang(btn.dataset.lang));
});

async function main() {
  const [countries, restaurants] = await Promise.all([
    d3.json("data/countries-110m.geojson"),
    d3.json("data/restaurants.json"),
  ]);

  // No Antarctica: it eats ~15% of the height and nobody serves Antarctic food.
  countries.features = countries.features.filter((f) => f.properties.iso_a2 !== "AQ");
  featureByCode = Object.fromEntries(
    countries.features.filter((f) => f.properties.iso_a2 !== NO_CODE).map((f) => [f.properties.iso_a2, f])
  );
  byCountry = restaurants.reduce((acc, r) => {
    (acc[r.countryCode] ??= []).push(r);
    return acc;
  }, {});

  applyStaticText();
  renderPanel();

  const projection = d3.geoNaturalEarth1().fitWidth(W, countries);
  path = d3.geoPath(projection);
  H = Math.ceil(path.bounds(countries)[1][1]);
  startCenter = [projection(SAO_PAULO)[0], H / 2];

  svg = d3.select("#map").append("svg");
  g = svg.append("g");
  zoom = d3
    .zoom()
    .translateExtent([[0, 0], [W, H]])
    .on("zoom", (event) => {
      g.attr("transform", event.transform);
      if (event.sourceEvent) atStart = false; // user pan/zoom, not a programmatic move
      updateResetBtn();
    });
  svg.call(zoom);
  resetBtn.addEventListener("click", () => select(null));
  sheetHandle.addEventListener("click", () => {
    panelEl.dataset.sheet = panelEl.dataset.sheet === "half" ? "full" : "half";
  });

  g.selectAll("path")
    .data(countries.features)
    .join("path")
    .attr("d", path)
    .classed("has-data", (d) => d.properties.iso_a2 in byCountry)
    .on("click", (event, d) => {
      if (d.properties.iso_a2 !== NO_CODE) select(d.properties.iso_a2);
    });

  layout();
  new ResizeObserver(layout).observe(mapEl);
  selectFromHash();
  window.addEventListener("hashchange", selectFromHash);
}

main().catch((err) => {
  panel.replaceChildren(el("p", "empty", `${t("loadError")}: ${err.message}`));
  console.error(err);
});
