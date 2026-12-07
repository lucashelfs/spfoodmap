// Map is drawn once into a fixed W×H viewBox; the browser scales it to any screen size,
// so resizing/rotating never needs a re-fit and the zoom transform stays valid.
const W = 960;
const MAX_ZOOM = 12;
const NO_CODE = "-99"; // Natural Earth's code for Northern Cyprus / Somaliland
const LANG_KEY = "spfoodmap-lang";
const SUPPORTED_LANGS = ["pt", "en", "es"];

const STRINGS = {
  en: {
    title: "World Food Map of São Paulo",
    subtitle: "Click a country to see restaurants in São Paulo serving that cuisine.",
    hint: "Tap a highlighted country on the map, or pick one above.",
    countries: "Countries with restaurants",
    reset: "Whole world",
    empty: "No restaurants curated for this country yet.",
    loadError: "Failed to load map data",
    openInMaps: "Open in maps",
    price: ["under R$60 per person", "R$60–120 per person", "R$120–250 per person", "over R$250 per person"],
  },
  pt: {
    title: "Mapa Mundi da Gastronomia em São Paulo",
    subtitle: "Clique em um país para ver restaurantes em São Paulo com aquela culinária.",
    hint: "Toque em um país destacado no mapa ou escolha um acima.",
    countries: "Países com restaurantes",
    reset: "Mundo inteiro",
    empty: "Nenhum restaurante cadastrado para este país ainda.",
    loadError: "Falha ao carregar os dados do mapa",
    openInMaps: "Abrir no mapa",
    price: ["até R$60 por pessoa", "R$60–120 por pessoa", "R$120–250 por pessoa", "acima de R$250 por pessoa"],
  },
  es: {
    title: "Mapa Mundial de la Gastronomía en São Paulo",
    subtitle: "Haz clic en un país para ver restaurantes en São Paulo con esa cocina.",
    hint: "Toca un país destacado en el mapa o elige uno arriba.",
    countries: "Países con restaurantes",
    reset: "Mundo entero",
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

const panel = document.getElementById("panel");
const mapEl = document.getElementById("map");
const titleEl = document.getElementById("title");
const subtitleEl = document.getElementById("subtitle");
const resetBtn = document.getElementById("reset-zoom");

let selectedCode = null;
let byCountry = {};
let featureByCode = {};
let svg, g, zoom, path, H;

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
  const div = el("div", "restaurant-card");
  const notes = r.notes && (r.notes[currentLang] || r.notes.en);
  const meta = el("p", "meta", `${r.cuisine} — ${r.neighborhood}`);
  if (r.price >= 1 && r.price <= 4) {
    const price = el("span", "price", "$".repeat(r.price));
    price.title = t("price")[r.price - 1];
    price.setAttribute("role", "img");
    price.setAttribute("aria-label", price.title);
    meta.append(" · ", price);
  }
  div.append(el("h3", null, r.name), meta, el("p", "meta", r.address));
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

// Selecting the already-selected country (or null) deselects and zooms back to the whole world.
function select(code) {
  selectedCode = code === selectedCode ? null : code;
  // replaceState, not pushState: Back should leave the site, not step through countries.
  history.replaceState(null, "", selectedCode ? `#${selectedCode}` : location.pathname + location.search);
  g.selectAll("path").classed("selected", (d) => d.properties.iso_a2 === selectedCode);
  g.selectAll("path.selected").raise();

  let target = d3.zoomIdentity;
  const f = featureByCode[selectedCode];
  if (f) {
    // Zoom so small countries become big enough to see and tap.
    const [[x0, y0], [x1, y1]] = path.bounds(f);
    const k = Math.max(1, Math.min(MAX_ZOOM, 0.8 / Math.max((x1 - x0) / W, (y1 - y0) / H)));
    target = zoom.constrain()(
      d3.zoomIdentity.translate(W / 2, H / 2).scale(k).translate(-(x0 + x1) / 2, -(y0 + y1) / 2),
      [[0, 0], [W, H]],
      zoom.translateExtent()
    );
  }
  svg.transition().duration(750).call(zoom.transform, target);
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
  subtitleEl.textContent = t("subtitle");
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
  mapEl.style.setProperty("--map-ratio", `${W} / ${H}`);

  svg = d3.select("#map").append("svg").attr("viewBox", `0 0 ${W} ${H}`);
  g = svg.append("g");
  zoom = d3
    .zoom()
    .scaleExtent([1, MAX_ZOOM])
    .translateExtent([[0, 0], [W, H]])
    .on("zoom", (event) => {
      g.attr("transform", event.transform);
      resetBtn.hidden = event.transform.k === 1; // translateExtent forces x=y=0 at k=1
    });
  svg.call(zoom);
  resetBtn.addEventListener("click", () => select(null));

  g.selectAll("path")
    .data(countries.features)
    .join("path")
    .attr("d", path)
    .classed("has-data", (d) => d.properties.iso_a2 in byCountry)
    .on("click", (event, d) => {
      if (d.properties.iso_a2 !== NO_CODE) select(d.properties.iso_a2);
    });

  selectFromHash();
  window.addEventListener("hashchange", selectFromHash);
}

main().catch((err) => {
  panel.replaceChildren(el("p", "empty", `${t("loadError")}: ${err.message}`));
  console.error(err);
});
