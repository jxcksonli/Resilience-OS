'use strict';
/* Resilience OS — frontend. Live data from /api/data (serverless aggregator).
   Everything shown is derived from that snapshot; failed feeds stay empty
   and are labelled in Feed Health. */

const ENTITIES = [
  // name, type, state, lat, lon
  ['Sydney', 'city', 'NSW', -33.87, 151.21], ['Melbourne', 'city', 'VIC', -37.81, 144.96],
  ['Brisbane', 'city', 'QLD', -27.47, 153.03], ['Perth', 'city', 'WA', -31.95, 115.86],
  ['Adelaide', 'city', 'SA', -34.93, 138.6], ['Hobart', 'city', 'TAS', -42.88, 147.33],
  ['Darwin', 'city', 'NT', -12.46, 130.84], ['Canberra', 'city', 'ACT', -35.28, 149.13],
  ['Newcastle', 'city', 'NSW', -32.93, 151.77], ['Cairns', 'city', 'QLD', -16.92, 145.77],
  ['Townsville', 'city', 'QLD', -19.26, 146.77], ['Alice Springs', 'city', 'NT', -23.8, 133.87],
  ['Broome', 'city', 'WA', -17.96, 122.24], ['Launceston', 'city', 'TAS', -41.44, 147.14],
  ['Port of Melbourne', 'port', 'VIC', -37.84, 144.92], ['Port Botany', 'port', 'NSW', -33.97, 151.22],
  ['Port of Brisbane', 'port', 'QLD', -27.38, 153.17], ['Fremantle Port', 'port', 'WA', -32.05, 115.75],
  ['Port Hedland', 'port', 'WA', -20.31, 118.58], ['Port of Adelaide', 'port', 'SA', -34.77, 138.5],
  ['Port of Darwin', 'port', 'NT', -12.47, 130.82], ['Port of Hobart', 'port', 'TAS', -42.88, 147.34],
  ['Sydney Airport', 'airport', 'NSW', -33.95, 151.18], ['Melbourne Airport', 'airport', 'VIC', -37.67, 144.84],
  ['Brisbane Airport', 'airport', 'QLD', -27.38, 153.12], ['Perth Airport', 'airport', 'WA', -31.94, 115.97],
  ['Adelaide Airport', 'airport', 'SA', -34.94, 138.53], ['Darwin Airport', 'airport', 'NT', -12.41, 130.88],
  ['Cairns Airport', 'airport', 'QLD', -16.89, 145.75], ['Hobart Airport', 'airport', 'TAS', -42.84, 147.51],
  ['Royal Prince Alfred Hospital', 'hospital', 'NSW', -33.89, 151.18],
  ['Royal Melbourne Hospital', 'hospital', 'VIC', -37.8, 144.96],
  ['Royal Brisbane Hospital', 'hospital', 'QLD', -27.45, 153.03],
  ['Fiona Stanley Hospital', 'hospital', 'WA', -32.06, 115.84],
  ['Royal Adelaide Hospital', 'hospital', 'SA', -34.92, 138.59],
  ['Royal Hobart Hospital', 'hospital', 'TAS', -42.88, 147.33],
  ['Royal Darwin Hospital', 'hospital', 'NT', -12.42, 130.88],
  ['Canberra Hospital', 'hospital', 'ACT', -35.35, 149.1],
  ['NSW RFS HQ', 'agency', 'NSW', -33.74, 150.99], ['EMV Victoria', 'agency', 'VIC', -37.81, 144.97],
  ['Geoscience Australia', 'agency', 'ACT', -35.34, 149.16], ['Bureau of Meteorology', 'agency', 'VIC', -37.82, 144.95],
].map(([name, type, state, lat, lon]) => ({ name, type, state, lat, lon }));

const LINK_PAIRS = [
  ['Sydney', 'Melbourne'], ['Sydney', 'Brisbane'], ['Sydney', 'Canberra'], ['Melbourne', 'Adelaide'],
  ['Adelaide', 'Perth'], ['Brisbane', 'Townsville'], ['Townsville', 'Cairns'], ['Perth', 'Broome'],
  ['Darwin', 'Alice Springs'], ['Alice Springs', 'Adelaide'], ['Melbourne', 'Hobart'], ['Hobart', 'Launceston'],
  ['Sydney', 'Newcastle'], ['Sydney', 'Port Botany'], ['Sydney', 'Sydney Airport'],
  ['Melbourne', 'Port of Melbourne'], ['Melbourne', 'Melbourne Airport'], ['Brisbane', 'Port of Brisbane'],
  ['Brisbane', 'Brisbane Airport'], ['Perth', 'Fremantle Port'], ['Perth', 'Perth Airport'],
  ['Perth', 'Port Hedland'], ['Adelaide', 'Port of Adelaide'], ['Darwin', 'Port of Darwin'],
  ['Sydney', 'Royal Prince Alfred Hospital'], ['Melbourne', 'Royal Melbourne Hospital'],
  ['Brisbane', 'Royal Brisbane Hospital'], ['Perth', 'Fiona Stanley Hospital'],
  ['Adelaide', 'Royal Adelaide Hospital'], ['Canberra', 'Geoscience Australia'],
  ['Melbourne', 'Bureau of Meteorology'], ['Sydney', 'NSW RFS HQ'], ['Melbourne', 'EMV Victoria'],
  ['Canberra', 'Canberra Hospital'], ['Darwin', 'Royal Darwin Hospital'], ['Hobart', 'Port of Hobart'],
];

const TYPE_COLOR = { city: '#e6edf3', port: '#58a6ff', airport: '#39c5cf', hospital: '#3fb950', agency: '#bc8cff' };
const SEV_COLOR = { emergency: '#f85149', warning: '#d29922', advice: '#58a6ff', info: '#8b98a9' };
const STATES = ['NSW', 'VIC', 'QLD', 'WA', 'SA', 'TAS', 'NT', 'ACT'];

let DATA = null;
/* Snapshot load state for the command search, so a tab that has not loaded
   yet reads as not loaded, never as empty or all clear. */
const snapshotState = { overview: 'idle', external: 'idle', cyber: 'idle', more: 'idle' };
let view = 'hybrid';
const layerOn = { incidents: true, extents: true, hotspots: true, quakes: true, entities: true, links: true, weather: false };
const LAYER_LABEL = { incidents: 'incidents', extents: 'fire extents', hotspots: 'hotspots', quakes: 'quakes', entities: 'entities', links: 'links', weather: 'weather' };
let map, layerGroups = {};
let feedTab = 'incidents';

const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = (n) => (n == null ? '—' : Number(n).toLocaleString('en-AU'));
function ago(iso) {
  const t = Date.parse(iso); if (isNaN(t)) return '';
  const m = Math.round((Date.now() - t) / 6e4);
  if (m < 60) return `${m}m ago`; if (m < 1440) return `${Math.round(m / 60)}h ago`;
  return `${Math.round(m / 1440)}d ago`;
}
function distKm(a, b) {
  const R = 6371, dLat = (b.lat - a.lat) * Math.PI / 180, dLon = (b.lon - a.lon) * Math.PI / 180;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * Math.PI / 180) * Math.cos(b.lat * Math.PI / 180) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}
const byName = Object.fromEntries(ENTITIES.map((e) => [e.name, e]));
function neighbours(name) {
  const out = [];
  for (const [a, b] of LINK_PAIRS) { if (a === name) out.push(b); if (b === name) out.push(a); }
  return out;
}

/* ---------- scoring ---------- */
function stateSignals() {
  const sig = Object.fromEntries(STATES.map((s) => [s, { incidents: 0, emergency: 0, hotspots: 0, warnings: 0, extents: 0, extentHa: 0, heat: 0, wind: 0, aqi: 0 }]));
  for (const i of DATA.incidents) if (sig[i.state]) { sig[i.state].incidents++; if (i.severity === 'emergency' || i.severity === 'warning') sig[i.state].emergency++; }
  for (const h of DATA.hotspots.points) if (sig[h.state]) sig[h.state].hotspots++;
  for (const w of DATA.warnings || []) if (sig[w.state]) sig[w.state].warnings++;
  for (const x of DATA.extents || []) if (sig[x.state]) { sig[x.state].extents++; sig[x.state].extentHa += x.sizeHa || 0; }
  for (const w of DATA.weather) {
    const s = sig[w.state]; if (!s) continue;
    if (w.tempC >= 38) s.heat++; if (w.gustKmh >= 70) s.wind++; if (w.aqi >= 100) s.aqi++;
  }
  for (const s of STATES) {
    const x = sig[s];
    x.score = Math.max(5, Math.min(98, 100 - Math.min(45, x.incidents * 0.35) - x.emergency * 4
      - Math.min(25, x.hotspots * 0.12) - Math.min(10, x.warnings * 1.2) - x.heat * 3 - x.wind * 3 - x.aqi * 4));
  }
  return sig;
}

/* ---------- map ---------- */
function initMap() {
  map = L.map('map', { zoomControl: true, attributionControl: true }).setView([-27.5, 134], 4);
  // Keyless dark basemap (Esri World Dark Gray Canvas + reference labels).
  const tiles = L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}', {
    attribution: 'Tiles &copy; Esri — Esri, DeLorme, NAVTEQ', maxZoom: 12,
  });
  const labels = L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Reference/MapServer/tile/{z}/{y}/{x}', {
    maxZoom: 12,
  });
  let tileErrors = 0;
  tiles.on('tileerror', () => { if (++tileErrors > 6) { map.removeLayer(tiles); map.removeLayer(labels); $('#map-foot').textContent += ' · Basemap tiles unavailable — bundled boundary outline shown.'; } });
  tiles.addTo(map);
  labels.addTo(map);
  // Bundled state-boundary outline: renders immediately and as fallback.
  fetch('assets/aus-states.json').then((r) => r.json()).then((gj) => {
    L.geoJSON(gj, { style: { color: '#31435c', weight: 1, fillColor: '#101826', fillOpacity: 0.35 } }).addTo(map);
    drawLayers();
  }).catch(() => drawLayers());
  for (const k of Object.keys(layerOn)) layerGroups[k] = L.layerGroup().addTo(map);
}

function drawLayers() {
  if (!map || !DATA) return;
  for (const g of Object.values(layerGroups)) g.clearLayers();
  const showEntities = view !== 'map' && layerOn.entities;
  const showLinks = view === 'hybrid' && layerOn.links;

  if (showLinks) for (const [a, b] of LINK_PAIRS) {
    L.polyline([[byName[a].lat, byName[a].lon], [byName[b].lat, byName[b].lon]],
      { color: '#3d5a80', weight: 1, opacity: 0.55 }).addTo(layerGroups.links);
  }
  if (layerOn.hotspots) for (const h of DATA.hotspots.points) {
    L.circleMarker([h.lat, h.lon], { radius: Math.min(7, 2 + Math.log10((h.power || 1) + 1) * 2),
      color: '#f0883e', weight: 0, fillColor: '#f0883e', fillOpacity: 0.55 })
      .on('click', () => showHotspot(h)).addTo(layerGroups.hotspots);
  }
  if (layerOn.extents) for (const x of DATA.extents || []) {
    if (x.lat == null || x.lon == null) continue;
    const ha = x.sizeHa || 0;
    const color = ha >= 10000 ? '#f85149' : ha >= 1000 ? '#f0883e' : ha >= 100 ? '#d29922' : '#e3b341';
    L.circleMarker([x.lat, x.lon], { radius: Math.min(16, 4 + Math.log10(ha + 1) * 3),
      color, weight: 1.5, fillColor: color, fillOpacity: 0.32 })
      .bindTooltip(`${x.title} · ${fmt(Math.round(ha))} ha`, { direction: 'top', opacity: 0.9 })
      .on('click', () => showExtent(x)).addTo(layerGroups.extents);
  }
  if (layerOn.incidents) for (const i of DATA.incidents) {
    L.circleMarker([i.lat, i.lon], { radius: i.severity === 'emergency' ? 7 : 5,
      color: SEV_COLOR[i.severity], weight: 1.5, fillColor: SEV_COLOR[i.severity], fillOpacity: 0.75 })
      .on('click', () => showIncident(i)).addTo(layerGroups.incidents);
  }
  if (layerOn.quakes) for (const q of DATA.quakes) {
    L.circleMarker([q.lat, q.lon], { radius: 3 + (q.mag || 0), color: '#bc8cff', weight: 1.5, fillOpacity: 0.25 })
      .on('click', () => showQuake(q)).addTo(layerGroups.quakes);
  }
  if (layerOn.weather) for (const w of DATA.weather) {
    L.circleMarker([w.lat, w.lon], { radius: 5, color: w.tempC >= 38 ? '#f85149' : '#39c5cf', weight: 1.5, fillOpacity: 0.5 })
      .on('click', () => showWeather(w)).addTo(layerGroups.weather);
  }
  if (showEntities) for (const e of ENTITIES) {
    L.circleMarker([e.lat, e.lon], { radius: e.type === 'city' ? 5 : 4,
      color: TYPE_COLOR[e.type], weight: 1.5, fillColor: '#0d1117', fillOpacity: 0.9 })
      .bindTooltip(e.name, { direction: 'top', opacity: 0.9 })
      .on('click', () => showEntity(e)).addTo(layerGroups.entities);
  }
  $('#graph-svg').hidden = view !== 'graph';
  $('#map').style.visibility = view === 'graph' ? 'hidden' : 'visible';
  if (view === 'graph') drawGraph();
  renderLayerBar(); renderLegend();
}

function drawGraph() {
  const svg = $('#graph-svg');
  const W = svg.clientWidth || 900, H = svg.clientHeight || 560;
  const X = (lon) => (lon - 112) / (154 - 112) * (W - 60) + 30;
  const Y = (lat) => (-10 - lat) / (-10 + 44) * (H - 60) + 30;
  let s = '';
  for (const [a, b] of LINK_PAIRS) s += `<line x1="${X(byName[a].lon)}" y1="${Y(byName[a].lat)}" x2="${X(byName[b].lon)}" y2="${Y(byName[b].lat)}" stroke="#3d5a80" opacity=".6"/>`;
  if (layerOn.extents) for (const x of DATA.extents || [])
    if (x.lat != null) s += `<circle cx="${X(x.lon)}" cy="${Y(x.lat)}" r="${Math.min(10, 3 + Math.log10((x.sizeHa || 0) + 1) * 2)}" fill="none" stroke="#f0883e" stroke-width="1.4" opacity=".85"/>`;
  if (layerOn.incidents) for (const i of DATA.incidents.slice(0, 200))
    s += `<circle cx="${X(i.lon)}" cy="${Y(i.lat)}" r="3" fill="${SEV_COLOR[i.severity]}" opacity=".8"/>`;
  for (const e of ENTITIES) {
    s += `<g class="gnode" data-name="${esc(e.name)}" style="cursor:pointer"><circle cx="${X(e.lon)}" cy="${Y(e.lat)}" r="${e.type === 'city' ? 6 : 4.5}" fill="#0d1117" stroke="${TYPE_COLOR[e.type]}" stroke-width="1.6"/>`
      + (e.type === 'city' ? `<text x="${X(e.lon) + 8}" y="${Y(e.lat) + 3}" fill="#c9d4e0" font-size="11">${esc(e.name)}</text>` : '') + '</g>';
  }
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`); svg.innerHTML = s;
  svg.querySelectorAll('.gnode').forEach((g) => g.addEventListener('click', () => showEntity(byName[g.dataset.name])));
}

function renderLayerBar() {
  const counts = { incidents: DATA.incidents.length, extents: (DATA.extents || []).length, hotspots: DATA.hotspots.total24h,
    quakes: DATA.quakes.length, entities: ENTITIES.length, links: LINK_PAIRS.length, weather: DATA.weather.length };
  $('#layers').innerHTML = Object.keys(layerOn).map((k) =>
    `<button class="layer ${layerOn[k] ? '' : 'off'}" data-layer="${k}">${LAYER_LABEL[k] || k} <span class="n">${fmt(counts[k])}</span></button>`).join('');
  document.querySelectorAll('[data-layer]').forEach((b) => b.addEventListener('click', () => {
    layerOn[b.dataset.layer] = !layerOn[b.dataset.layer]; drawLayers();
  }));
}
function renderLegend() {
  $('#legend').innerHTML =
    `<span><i class="dot" style="background:#f85149"></i>emergency</span>`
    + `<span><i class="dot" style="background:#d29922"></i>warning</span>`
    + `<span><i class="dot" style="background:#f0883e"></i>hotspot</span>`
    + `<span><i class="dot" style="background:transparent;border:2px solid #f0883e"></i>fire extent (size = ha)</span>`
    + `<span><i class="dot" style="background:#bc8cff"></i>quake</span>`
    + Object.entries(TYPE_COLOR).map(([t, c]) => `<span><i class="dot" style="background:${c}"></i>${t}</span>`).join('');
}

/* ---------- dossier ---------- */
function dossier(html) { $('#dossier-body').innerHTML = html; $('#dossier').hidden = false; }
function kv(k, v) { return `<div class="kv"><span class="muted">${esc(k)}</span><span>${esc(v ?? '—')}</span></div>`; }
function showEntity(e) {
  const near = DATA.incidents.map((i) => ({ i, d: distKm(e, i) })).filter((x) => x.d < 300).sort((a, b) => a.d - b.d).slice(0, 6);
  const wx = DATA.weather.find((w) => w.name === e.name);
  dossier(`<h3>${esc(e.name)}</h3><div class="muted">${esc(e.type)} · ${esc(e.state)}</div>`
    + kv('Coordinates', `${e.lat.toFixed(2)}, ${e.lon.toFixed(2)}`)
    + kv('Linked nodes', neighbours(e.name).join(', ') || '—')
    + (wx ? kv('Weather now', `${wx.tempC}°C · wind ${wx.windKmh} km/h · AQI ${wx.aqi ?? '—'}`) : '')
    + `<h4>Incidents within 300 km (${near.length})</h4>`
    + (near.map(({ i, d }) => `<div class="row"><span>${esc(i.title)}</span><span class="muted">${Math.round(d)} km</span></div>`).join('') || '<p class="muted">None in current feeds.</p>'));
}
function showIncident(i) {
  dossier(`<h3>${esc(i.title)}</h3><div class="muted">${esc(i.source)} · ${esc(i.state)}</div>`
    + kv('Category', i.category) + kv('Alert level', i.alert) + kv('Size', i.sizeHa ? `${fmt(i.sizeHa)} ha` : '—')
    + kv('Updated', i.updated) + `<p class="small">${esc(i.detail)}</p>`
    + (i.url ? `<p><a href="${esc(i.url)}" target="_blank" rel="noopener">Official source ↗</a></p>` : ''));
}
function showHotspot(h) {
  dossier(`<h3>Satellite hotspot</h3><div class="muted">DEA Hotspots · ${esc(h.state)}</div>`
    + kv('Fire power', h.power) + kv('Confidence', h.confidence) + kv('Satellite', h.satellite)
    + kv('Detected', h.time) + '<p class="small muted">A hotspot is a heat detection, not a confirmed fire.</p>');
}
function showQuake(q) {
  dossier(`<h3>${esc(q.title)}</h3><div class="muted">USGS</div>`
    + kv('Magnitude', q.mag) + kv('Depth', `${q.depthKm} km`) + kv('Time', q.time)
    + kv('Tsunami flag', q.tsunami ? 'yes' : 'no')
    + `<p><a href="${esc(q.url)}" target="_blank" rel="noopener">USGS event page ↗</a></p>`);
}
function showExtent(x) {
  dossier(`<h3>${esc(x.title)}</h3><div class="muted">${esc(x.source)} · ${esc(x.state)}</div>`
    + kv('Mapped area', x.sizeHa ? `${fmt(Math.round(x.sizeHa))} ha` : '—')
    + kv('Category', x.category) + kv('Captured / updated', x.updated)
    + kv('Centroid', x.lat != null ? `${x.lat.toFixed(3)}, ${x.lon.toFixed(3)}` : '—')
    + `<p class="small">${esc(x.detail)}</p>`
    + '<p class="small muted">Agency-mapped fire extent (centroid shown; marker size scales with area). Extents ≥5 ha captured in the last 14 days.</p>'
    + (x.url ? `<p><a href="${esc(x.url)}" target="_blank" rel="noopener">Digital Atlas ↗</a></p>` : ''));
}
function showWarning(w) {
  dossier(`<h3>${esc(w.title)}</h3><div class="muted">${esc(w.source)} · ${esc(w.state)}</div>`
    + kv('Category', w.category) + kv('Issued / updated', w.updated)
    + '<p class="small muted">BOM warning feeds publish no map coordinates, so this warning is listed by state and never plotted at a made-up location.</p>'
    + (w.url ? `<p><a href="${esc(w.url)}" target="_blank" rel="noopener">Official BOM warning ↗</a></p>` : ''));
}
function showWeather(w) {
  dossier(`<h3>${esc(w.name)}</h3><div class="muted">Open-Meteo · ${esc(w.state)}</div>`
    + kv('Temperature', `${w.tempC}°C`) + kv('Humidity', `${w.humidity}%`)
    + kv('Wind / gusts', `${w.windKmh} / ${w.gustKmh} km/h`) + kv('Precipitation', `${w.precipMm} mm`)
    + kv('US AQI / PM2.5', `${w.aqi ?? '—'} / ${w.pm25 ?? '—'}`));
}

/* ---------- panels ---------- */
function renderKpis(sig) {
  const emerg = DATA.incidents.filter((i) => i.severity === 'emergency' || i.severity === 'warning').length;
  const hottest = [...DATA.weather].sort((a, b) => b.tempC - a.tempC)[0];
  const national = Math.round(STATES.reduce((a, s) => a + sig[s].score, 0) / STATES.length);
  const risk = national < 55 ? ['HIGH', 'high'] : national < 75 ? ['ELEVATED', 'elevated'] : ['GUARDED', 'guarded'];
  const pill = $('#risk-pill'); pill.textContent = `NATIONAL RISK ${risk[0]} · INDEX ${national}`; pill.className = `risk ${risk[1]}`;
  const kpis = [
    [fmt(DATA.incidents.length), 'active incidents'], [fmt(emerg), 'warning+ alerts'],
    [fmt((DATA.warnings || []).length), 'BOM warnings'], [fmt((DATA.extents || []).length), 'fire extents 14d'],
    [fmt(DATA.hotspots.total24h), 'hotspots 24h'], [fmt(DATA.quakes.length), 'quakes 30d'],
    [hottest ? `${hottest.tempC}°C` : '—', hottest ? `hottest · ${hottest.name}` : 'hottest'],
    [fmt(DATA.news.length), 'news items'], [national, 'resilience index'],
    [`${DATA.health.filter((h) => h.status === 'live').length}/${DATA.health.length}`, 'feeds live'],
  ];
  $('#kpis').innerHTML = kpis.map(([v, l]) => `<div class="kpi"><div class="v">${v}</div><div class="l">${l}</div></div>`).join('');
  const bits = DATA.incidents.slice(0, 8).map((i) => `<b>${esc(i.state)}</b> ${esc(i.title)}`);
  bits.push(`<b>BOM</b> ${fmt((DATA.warnings || []).length)} warnings in force`);
  bits.push(`<b>EXTENTS</b> ${fmt((DATA.extents || []).length)} mapped fire extents · ${fmt(Math.round((DATA.extents || []).reduce((a, x) => a + (x.sizeHa || 0), 0)))} ha`);
  bits.push(`<b>HOTSPOTS</b> ${fmt(DATA.hotspots.total24h)} detections/24h`);
  if (hottest) bits.push(`<b>HEAT</b> ${esc(hottest.name)} ${hottest.tempC}°C`);
  $('#ticker').innerHTML = `<span>${bits.join(' &nbsp;·&nbsp; ')}</span>`;
}

function renderIndex(sig) {
  $('#index').innerHTML = [...STATES].sort((a, b) => sig[a].score - sig[b].score).map((s) => {
    const x = sig[s]; const c = x.score < 55 ? '#f85149' : x.score < 75 ? '#d29922' : '#3fb950';
    return `<div class="row"><b style="width:34px">${s}</b><div class="bar"><i style="width:${x.score}%;background:${c}"></i></div>`
      + `<span>${Math.round(x.score)}</span><span class="muted small">${x.incidents} inc · ${x.hotspots} hot${x.warnings ? ` · ${x.warnings} BOM warn` : ''}${x.extents ? ` · ${x.extents} ext` : ''}</span></div>`;
  }).join('') + '<p class="muted small">100 = calm. Penalises incidents, warning-level alerts, BOM warnings, satellite hotspots, extreme heat/wind/AQI. States without a connected incident feed score on hotspots + weather only — see Feed Health.</p>';
}

function correlations(sig) {
  const out = [];
  const byStateHot = [...STATES].sort((a, b) => sig[b].hotspots - sig[a].hotspots)[0];
  if (sig[byStateHot].hotspots > 40) out.push(['red', `Satellite heat concentrating in ${byStateHot}`,
    `${sig[byStateHot].hotspots} of the strongest 800 hotspot detections (24h) are in ${byStateHot}; ${fmt(DATA.hotspots.total24h)} detections nationally.`]);
  const warn = DATA.incidents.filter((i) => i.severity === 'emergency' || i.severity === 'warning');
  if (warn.length) out.push(['red', `${warn.length} warning-level alerts active`,
    warn.slice(0, 3).map((i) => `${i.state}: ${i.title}`).join(' · ')]);
  const hot = DATA.weather.filter((w) => w.tempC >= 38);
  if (hot.length) out.push(['', `Extreme heat at ${hot.length} monitored places`,
    hot.map((w) => `${w.name} ${w.tempC}°C`).join(' · ') + ' — fire-weather amplifier where hotspots overlap.']);
  const gusty = DATA.weather.filter((w) => w.gustKmh >= 70);
  if (gusty.length) out.push(['', 'Damaging-gust signal', gusty.map((w) => `${w.name} gusts ${w.gustKmh} km/h`).join(' · ')]);
  const bigQ = DATA.quakes.filter((q) => q.mag >= 4.5);
  if (bigQ.length) out.push(['', `${bigQ.length} M4.5+ quakes in region (30d)`, bigQ.slice(0, 3).map((q) => q.title).join(' · ')]);
  const smoky = DATA.weather.filter((w) => (w.aqi ?? 0) >= 100);
  if (smoky.length) out.push(['red', 'Unhealthy air quality', smoky.map((w) => `${w.name} AQI ${w.aqi}`).join(' · ')]);
  const bom = DATA.warnings || [];
  if (bom.length) {
    const per = STATES.map((s) => [s, bom.filter((w) => w.state === s).length]).filter(([, n]) => n)
      .sort((a, b) => b[1] - a[1]);
    out.push(['', `${bom.length} BOM warnings in force`, per.map(([s, n]) => `${s} ${n}`).join(' · ') + ' — listed by state; BOM feeds publish no coordinates.']);
  }
  const bigExt = [...(DATA.extents || [])].sort((a, b) => (b.sizeHa || 0) - (a.sizeHa || 0)).filter((x) => (x.sizeHa || 0) >= 1000);
  if (bigExt.length) out.push(['red', `${bigExt.length} mapped fire extents ≥1,000 ha`,
    bigExt.slice(0, 3).map((x) => `${x.state}: ${x.title} ${fmt(Math.round(x.sizeHa))} ha`).join(' · ')]);
  if (!out.length) out.push(['green', 'No convergence signals', 'No rule thresholds crossed in the current snapshot.']);
  return out;
}
function renderAlerts(sig) {
  $('#alerts').innerHTML = correlations(sig).map(([cls, t, ev]) =>
    `<div class="alert ${cls}"><b>${esc(t)}</b><div class="ev">${esc(ev)}</div></div>`).join('');
}
function renderBrief(sig) {
  const worst = [...STATES].sort((a, b) => sig[a].score - sig[b].score).slice(0, 2);
  const warn = DATA.incidents.filter((i) => i.severity !== 'info' && i.severity !== 'advice').length;
  $('#brief').innerHTML =
    `<p><b>${fmt(DATA.incidents.length)} incidents</b> across connected state feeds, ${warn} at warning level or above, <b>${fmt((DATA.warnings || []).length)} BOM warnings</b> in force and <b>${fmt((DATA.extents || []).length)} mapped fire extents</b> (${fmt(Math.round((DATA.extents || []).reduce((a, x) => a + (x.sizeHa || 0), 0)))} ha, 14d), with <b>${fmt(DATA.hotspots.total24h)} satellite hotspot detections</b> nationally in 24h.</p>`
    + `<p>Lowest resilience scores: ${worst.map((s) => `<b>${s} ${Math.round(sig[s].score)}</b>`).join(', ')}. `
    + `${DATA.quakes.length} earthquakes (30d) in the Australia region${DATA.quakes[0] ? `, latest ${esc(DATA.quakes[0].title)}` : ''}.</p>`
    + `<p class="muted small">Rule-generated from the live snapshot at ${new Date(DATA.generatedAt).toLocaleTimeString('en-AU')}. WA/TAS/NT incident feeds require accounts or permission and are not connected — absence there is a data gap, not an all-clear.</p>`;
}

function renderWarnings() {
  const bom = DATA.warnings || [];
  if (!bom.length) { $('#warnings').innerHTML = '<p class="muted">No BOM warnings in the current snapshot.</p>'; return; }
  $('#warnings').innerHTML = STATES.map((s) => {
    const rows = bom.filter((w) => w.state === s);
    if (!rows.length) return '';
    return `<div class="warn-state"><div class="warn-state-head"><b>${s}</b><span class="warn-count">${rows.length} warning${rows.length === 1 ? '' : 's'}</span></div>`
      + rows.map((w) => `<div class="warn-item" data-warn="${esc(w.id)}">${esc(w.title)}<div class="meta">Bureau of Meteorology · ${ago(w.updated)}</div></div>`).join('')
      + '</div>';
  }).join('') + '<p class="muted small">Grouped by state — BOM warning feeds publish no map coordinates, so warnings are never plotted at invented locations.</p>';
  document.querySelectorAll('[data-warn]').forEach((el) => el.addEventListener('click', () => {
    const w = bom.find((x) => x.id === el.dataset.warn); if (w) showWarning(w);
  }));
}

function renderFeed() {
  if (!DATA) return;
  const q = ($('#search').value || '').toLowerCase();
  let items = [];
  if (feedTab === 'warnings') {
    items = (DATA.warnings || []).filter((w) => `${w.title} ${w.state}`.toLowerCase().includes(q))
      .map((w) => `<div class="feed-item" data-warn="${esc(w.id)}"><span class="sev warning">BOM</span> ${esc(w.title)}`
        + `<div class="meta">Bureau of Meteorology · ${esc(w.state)} · ${ago(w.updated)} · no coordinates published</div></div>`);
  } else if (feedTab === 'extents') {
    items = [...(DATA.extents || [])].sort((a, b) => (b.sizeHa || 0) - (a.sizeHa || 0))
      .filter((x) => `${x.title} ${x.state} ${x.category}`.toLowerCase().includes(q))
      .map((x) => `<div class="feed-item" data-ext="${esc(x.id)}"><span class="sev ${(x.sizeHa || 0) >= 1000 ? 'emergency' : 'warning'}">${fmt(Math.round(x.sizeHa || 0))} ha</span> ${esc(x.title)}`
        + `<div class="meta">${esc(x.source)} · ${esc(x.state)} · ${esc(x.category)} · ${ago(x.updated)}</div></div>`);
  } else if (feedTab === 'news') {
    items = DATA.news.filter((n) => n.title.toLowerCase().includes(q)).map((n) =>
      `<div class="feed-item" onclick="window.open('${esc(n.link)}','_blank')"><div>${esc(n.title)}</div><div class="meta">ABC News · ${ago(n.published)}</div></div>`);
  } else {
    const pool = feedTab === 'fires'
      ? DATA.incidents.filter((i) => /fire/i.test(`${i.category} ${i.title}`)) : DATA.incidents;
    items = pool.filter((i) => `${i.title} ${i.state} ${i.category}`.toLowerCase().includes(q))
      .slice(0, 120).map((i) =>
        `<div class="feed-item" data-inc="${esc(i.id)}"><span class="sev ${i.severity}">${esc(i.alert || i.severity)}</span> ${esc(i.title)}`
        + `<div class="meta">${esc(i.source)} · ${esc(i.category)}${i.sizeHa ? ` · ${fmt(i.sizeHa)} ha` : ''}</div></div>`);
  }
  $('#feed').innerHTML = items.join('') || '<p class="muted">Nothing matches in the current snapshot.</p>';
  document.querySelectorAll('[data-warn]').forEach((el) => el.addEventListener('click', () => {
    const w = (DATA.warnings || []).find((x) => x.id === el.dataset.warn); if (w) showWarning(w);
  }));
  document.querySelectorAll('[data-ext]').forEach((el) => el.addEventListener('click', () => {
    const x = (DATA.extents || []).find((y) => y.id === el.dataset.ext);
    if (x) { showExtent(x); if (view !== 'graph' && x.lat != null) map.flyTo([x.lat, x.lon], 8); }
  }));
  document.querySelectorAll('[data-inc]').forEach((el) => el.addEventListener('click', () => {
    const i = DATA.incidents.find((x) => x.id === el.dataset.inc);
    if (i) { showIncident(i); if (view !== 'graph') map.flyTo([i.lat, i.lon], 8); }
  }));
}

function renderChart(sig) {
  const c = $('#chart'); const ctx = c.getContext('2d');
  const W = c.clientWidth || 600; c.width = W; const H = 180; c.height = H;
  const max = Math.max(1, ...STATES.map((s) => sig[s].incidents + sig[s].hotspots));
  const bw = W / STATES.length;
  ctx.font = '11px sans-serif';
  STATES.forEach((s, idx) => {
    const x = idx * bw + 8, w = bw - 16;
    const ih = sig[s].incidents / max * (H - 40), hh = sig[s].hotspots / max * (H - 40);
    ctx.fillStyle = '#f0883e'; ctx.fillRect(x, H - 22 - hh, w, hh);
    ctx.fillStyle = '#58a6ff'; ctx.fillRect(x, H - 22 - hh - ih, w, ih);
    ctx.fillStyle = '#8b98a9'; ctx.fillText(s, x + 2, H - 6);
    ctx.fillText(String(sig[s].incidents + sig[s].hotspots), x + 2, H - 26 - hh - ih);
  });
  ctx.fillStyle = '#58a6ff'; ctx.fillText('■ incidents', 8, 14);
  ctx.fillStyle = '#f0883e'; ctx.fillText('■ hotspots (top 800)', 90, 14);
}

function renderHealth() {
  $('#health-src').textContent = `checked ${new Date(DATA.generatedAt).toLocaleTimeString('en-AU')}`;
  $('#health').innerHTML = DATA.health.map((h) =>
    `<div class="row"><span>${esc(h.name)}</span><span class="health-${h.status}">${h.status === 'live' ? `● live · ${fmt(h.count)}` : h.status === 'gap' ? '○ gap' : '● error'}</span></div>`
    + (h.note || h.error ? `<div class="muted small">${esc(h.note || h.error)}</div>` : '')).join('');
}

function renderCascade() {
  const sel = $('#cascade-select')?.value || 'Sydney';
  const seen = new Set([sel]); let frontier = [sel]; const rings = [];
  for (let depth = 0; depth < 3; depth++) {
    const next = [];
    for (const n of frontier) for (const m of neighbours(n)) if (!seen.has(m)) { seen.add(m); next.push(m); }
    if (next.length) rings.push(next); frontier = next;
  }
  $('#cascade').innerHTML =
    `<label class="muted small">If this node fails: </label><select id="cascade-select">${ENTITIES.map((e) =>
      `<option ${e.name === sel ? 'selected' : ''}>${esc(e.name)}</option>`).join('')}</select>`
    + rings.map((r, i) => `<div class="row"><span class="muted">Wave ${i + 1}</span><span class="small">${r.map(esc).join(' · ')}</span></div>`).join('')
    + `<p class="muted small">${seen.size - 1} linked nodes reached within 3 hops on the dependency graph.</p>`;
  $('#cascade-select').addEventListener('change', renderCascade);
}

function renderLogistics() {
  const top = [...DATA.incidents].sort((a, b) =>
    ({ emergency: 0, warning: 1, advice: 2, info: 3 }[a.severity] - { emergency: 0, warning: 1, advice: 2, info: 3 }[b.severity])
    || (b.sizeHa || 0) - (a.sizeHa || 0))[0];
  if (!top) { $('#logistics').innerHTML = '<p class="muted">No incidents in current feeds.</p>'; return; }
  const nodes = ENTITIES.filter((e) => e.type === 'port' || e.type === 'airport')
    .map((e) => ({ e, d: distKm(top, e) })).sort((a, b) => a.d - b.d).slice(0, 5);
  $('#logistics').innerHTML = `<p class="small">Priority incident: <b>${esc(top.title)}</b> (${esc(top.state)})</p>`
    + nodes.map(({ e, d }) => `<div class="row"><span>${esc(e.name)} <span class="muted">${e.type}</span></span><span>${Math.round(d)} km</span></div>`).join('')
    + '<p class="muted small">Straight-line distance to relief entry points; road access not modelled.</p>';
}

function renderSar() {
  const coastal = ['Sydney', 'Melbourne', 'Brisbane', 'Perth', 'Adelaide', 'Hobart', 'Darwin', 'Cairns'];
  const rows = DATA.weather.filter((w) => coastal.includes(w.name)).map((w) => {
    const score = Math.max(0, 100 - Math.max(0, w.windKmh - 15) * 1.6 - Math.max(0, (w.gustKmh || 0) - 40) - (w.precipMm || 0) * 8);
    return { w, score: Math.round(score) };
  }).sort((a, b) => b.score - a.score);
  $('#sar').innerHTML = rows.map(({ w, score }) =>
    `<div class="row"><span>${esc(w.name)}</span><div class="bar"><i style="width:${score}%;background:${score > 70 ? '#3fb950' : score > 45 ? '#d29922' : '#f85149'}"></i></div><span>${score}</span>`
    + `<span class="muted small">${w.windKmh} km/h</span></div>`).join('')
    + '<p class="muted small">Search-window score from current wind/gusts/rain (Open-Meteo). Higher = calmer.</p>';
}

function renderNarrative() {
  const topics = { fire: /fire|bushfire|blaze/i, flood: /flood|rain|storm/i, heat: /heat|temperature|hot/i,
    quake: /earthquake|quake|tremor/i, power: /power|blackout|energy/i, health: /hospital|health|virus/i,
    crime: /police|charged|court/i, economy: /economy|inflation|rates|jobs/i };
  const counts = Object.entries(topics).map(([t, re]) => [t, DATA.news.filter((n) => re.test(n.title)).length])
    .sort((a, b) => b[1] - a[1]);
  const max = Math.max(1, ...counts.map((c) => c[1]));
  $('#narrative').innerHTML = counts.map(([t, n]) =>
    `<div class="row"><span style="width:70px">${t}</span><div class="bar"><i style="width:${n / max * 100}%;background:#bc8cff"></i></div><span>${n}</span></div>`).join('')
    + `<p class="muted small">Topic mentions across ${DATA.news.length} current ABC headlines. Aggregate only.</p>`;
}

/* ---------- external tab ---------- */
let EXT = null, extGroup = 'all', extKind = 'all', pacMap = null;
const scoreColor = (s) => (s >= 55 ? '#f85149' : s >= 35 ? '#d29922' : s >= 18 ? '#58a6ff' : '#3fb950');
function sigMeta(s) {
  return `<div class="meta">${esc(s.source)} · <span class="conf ${s.confidence.toLowerCase()}">${esc(s.confidence)} confidence</span>${s.at ? ` · ${ago(s.at)}` : ''}</div>`;
}
function renderExtKpis() {
  const c = EXT.countries, p = EXT.pacific;
  const landings = p.cables.reduce((a, x) => a + x.landings.length, 0);
  const kpis = [
    [c.length, 'countries watched'],
    [c.filter((x) => (x.advisoryLevel || 0) >= 3).length, 'advisory level 3+'],
    [c.filter((x) => x.sanctionsEntries).length, 'UN sanctions regimes'],
    [EXT.disasters.length, 'GDACS alerts shown'],
    [p.projects.length, 'Pacific WB projects active'],
    [`$${fmt(p.projectTotalUsdM)}m`, 'WB commitments (USD)'],
    [p.cables.length, 'Pacific cables tracked'],
    [landings, 'cable landing points'],
    [p.aiffp.length, 'AIFFP investments listed'],
    [(EXT.interference?.signals || []).length, 'interference signals'],
    [(EXT.interference?.stateMedia?.mentions || []).length, 'state media AU headlines'],
    [(EXT.interference?.election?.integrity || []).length, 'AEC integrity releases'],
    [(EXT.research?.signals || []).length, 'research signals'],
    [`${EXT.health.filter((h) => h.status === 'live').length}/${EXT.health.length}`, 'external feeds live'],
  ];
  $('#ext-kpis').innerHTML = kpis.map(([v, l]) => `<div class="kpi"><div class="v">${v}</div><div class="l">${l}</div></div>`).join('');
}
function renderCountries() {
  const q = ($('#ext-search').value || '').toLowerCase();
  const rows = EXT.countries.filter((c) =>
    (extGroup === 'all' || c.group === extGroup) && c.name.toLowerCase().includes(q));
  $('#ext-country-src').textContent = `${rows.length} of ${EXT.countries.length} countries · snapshot ${new Date(EXT.generatedAt).toLocaleString('en-AU')}`;
  $('#ext-countries').innerHTML = rows.map((c) => `
    <article class="country-card" data-country="${esc(c.iso3)}">
      <div class="cc-head"><div><h3>${esc(c.name)}</h3><div class="grp">${esc(c.groupLabel)}</div></div>
      <div class="score" style="color:${scoreColor(c.score)}">${c.score}</div></div>
      <button type="button" class="watch-toggle${watchWatched('countries', c.iso3) ? ' on' : ''}" data-watch-country="${esc(c.iso3)}" data-watch-name="${esc(c.name)}" aria-pressed="${watchWatched('countries', c.iso3)}">${watchWatched('countries', c.iso3) ? 'Watching' : 'Watch'}</button>
      <div class="bar"><i style="width:${c.score}%;background:${scoreColor(c.score)}"></i></div>
      ${c.signals.slice(0, 3).map((s) => `<div class="sig">${esc(s.label)}${sigMeta(s)}</div>`).join('')
        || '<div class="sig muted">No signals in connected official feeds.</div>'}
      ${c.signals.length > 3 ? `<div class="sig muted">+${c.signals.length - 3} more signals — click for dossier</div>` : ''}
    </article>`).join('') || '<p class="muted">No countries match.</p>';
  document.querySelectorAll('[data-country]').forEach((el) => el.addEventListener('click', () => {
    const c = EXT.countries.find((x) => x.iso3 === el.dataset.country);
    if (c) showCountry(c);
  }));
  document.querySelectorAll('[data-watch-country]').forEach((el) => el.addEventListener('click', (ev) => {
    ev.stopPropagation();
    toggleWatch('countries', el.dataset.watchCountry, el.dataset.watchName);
  }));
}
function showCountry(c) {
  dossier(`<h3>${esc(c.name)}</h3><div class="muted">${esc(c.groupLabel)} · signal intensity ${c.score}/100</div>`
    + kv('Highest advisory level (US/UK)', c.advisoryLevel ?? 'none published')
    + kv('UN sanctions entries', c.sanctionsEntries || '—')
    + kv('GDACS alerts', c.disasterCount) + kv('Statement mentions', c.mentionCount)
    + '<h4>Signals</h4>'
    + (c.signals.map((s) => `<div class="sig" style="padding:6px 0;border-bottom:1px solid #151c26"><b>${esc(s.label)}</b>`
      + (s.detail ? `<div class="small">${esc(s.detail)}</div>` : '') + sigMeta(s)
      + (s.url ? `<div><a href="${esc(s.url)}" target="_blank" rel="noopener">Official source ↗</a></div>` : '') + '</div>').join('')
      || '<p class="muted">No signals in connected official feeds.</p>')
    + '<p class="muted small">Signal intensity is not a threat judgement. No attribution beyond what each cited official source states.</p>');
}
function renderProjects() {
  const q = ($('#ext-proj-search').value || '').toLowerCase();
  const rows = EXT.pacific.projects.filter((p) =>
    (extKind === 'all' || p.kind === extKind)
    && `${p.title} ${p.country} ${p.agency}`.toLowerCase().includes(q));
  $('#ext-proj-src').textContent = `${rows.length} active · World Bank Projects API`;
  $('#ext-projects').innerHTML = rows.slice(0, 80).map((p) => `
    <div class="ext-item" data-proj="${esc(p.id)}">
      <span class="amt">${p.commitmentUsdM != null ? `$${fmt(Math.round(p.commitmentUsdM))}m` : ''}</span>
      <span class="kind-tag">${esc(p.kind)}</span> ${esc(p.title)}
      <div class="meta">${esc(p.country)} · ${esc(p.agency || p.borrower || 'World Bank')} · closes ${esc(String(p.closing || '').slice(0, 10))}</div>
    </div>`).join('') || '<p class="muted">No projects match.</p>';
  document.querySelectorAll('[data-proj]').forEach((el) => el.addEventListener('click', () => {
    const p = EXT.pacific.projects.find((x) => x.id === el.dataset.proj);
    if (p) window.open(p.url, '_blank', 'noopener');
  }));
}
function renderAiffp() {
  $('#ext-aiffp').innerHTML = EXT.pacific.aiffp.map((a) => `
    <div class="ext-item" onclick="window.open('${esc(a.url)}','_blank','noopener')">
      <span class="kind-tag">${esc(a.kind)}</span> ${esc(a.title)}
      <div class="meta">${esc(a.place)}${a.status ? ` · ${esc(a.status)}` : ''} · ${esc(a.funder)} · ${esc(a.source)}, checked ${esc(a.checked)}</div>
    </div>`).join('');
}
function renderPacDisasters() {
  const alerts = EXT.pacific.disasters;
  const relief = EXT.pacific.projects.filter((p) => p.kind === 'disaster/climate').slice(0, 8);
  $('#ext-pac-disasters').innerHTML =
    (alerts.map((d) => `<div class="ext-item" onclick="window.open('${esc(d.url)}','_blank','noopener')">`
      + `<span class="sev ${d.alert === 'Red' ? 'emergency' : d.alert === 'Orange' ? 'warning' : 'advice'}">GDACS ${esc(d.alert)}</span> ${esc(d.title)}`
      + `<div class="meta">${esc(d.country)} · ${ago(d.published)}</div></div>`).join('')
      || '<p class="muted small">No current GDACS alerts in Pacific states.</p>')
    + '<h4 style="margin:10px 0 4px">Disaster/climate resilience projects (World Bank)</h4>'
    + relief.map((p) => `<div class="ext-item" onclick="window.open('${esc(p.url)}','_blank','noopener')">${esc(p.title)}`
      + `<div class="meta">${esc(p.country)} · ${p.commitmentUsdM != null ? `$${fmt(Math.round(p.commitmentUsdM))}m` : ''} · ${esc(p.agency || '')}</div></div>`).join('');
}
function renderExtHealth() {
  $('#ext-health-src').textContent = `checked ${new Date(EXT.generatedAt).toLocaleTimeString('en-AU')}`;
  $('#ext-health').innerHTML = EXT.health.map((h) =>
    `<div class="row"><span>${esc(h.name)}</span><span class="health-${h.status}">${h.status === 'live' ? `● live · ${fmt(h.count)}` : h.status === 'gap' ? '○ gap' : '● error'}</span></div>`
    + (h.note || h.error ? `<div class="muted small">${esc(h.note || h.error)}</div>` : '')).join('')
    + EXT.notes.map((n) => `<p class="muted small">${esc(n)}</p>`).join('');
}
function showCable(cable, lp) {
  dossier(`<h3>${esc(cable.name)}</h3><div class="muted">Submarine cable · TeleGeography</div>`
    + (lp ? kv('Landing point', lp.name) : '')
    + kv('Length', cable.length || '—')
    + kv('Ready for service', cable.rfs || 'not published in feed')
    + kv('Owners', cable.owners || 'not published in feed')
    + kv('All landings', cable.landings.map((x) => x.name).join(' · ') || '—'));
}
function initPacMap() {
  if (pacMap || !EXT) return;
  pacMap = L.map('pac-map', { zoomControl: true, scrollWheelZoom: false, worldCopyJump: true }).setView([-17, 175], 4);
  L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}',
    { attribution: 'Tiles &copy; Esri — Esri, DeLorme, NAVTEQ', maxZoom: 10 }).addTo(pacMap);
  L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Reference/MapServer/tile/{z}/{y}/{x}',
    { maxZoom: 10 }).addTo(pacMap);
  const colors = ['#58a6ff', '#39c5cf', '#bc8cff', '#3fb950', '#d29922', '#f0883e'];
  EXT.pacific.cables.forEach((cable, idx) => {
    const color = colors[idx % colors.length];
    const lines = cable.geometry.type === 'MultiLineString' ? cable.geometry.coordinates
      : cable.geometry.type === 'LineString' ? [cable.geometry.coordinates] : [];
    for (const line of lines) {
      // Split segments that jump the antimeridian so lines don't streak across the map.
      let seg = [];
      const flush = () => { if (seg.length > 1) L.polyline(seg, { color, weight: 1.6, opacity: 0.75 }).addTo(pacMap); seg = []; };
      for (const [lon, lat] of line) {
        if (seg.length && Math.abs(lon - seg[seg.length - 1][1]) > 180) flush();
        seg.push([lat, lon]);
      }
      flush();
    }
    for (const lp of cable.landings) {
      if (lp.lat == null || lp.lon == null) continue;
      L.circleMarker([lp.lat, lp.lon], { radius: 4, color, weight: 1.5, fillColor: '#0d1117', fillOpacity: 0.9 })
        .bindTooltip(`${lp.name} — ${cable.name}`, { direction: 'top', opacity: 0.9 })
        .on('click', () => showCable(cable, lp))
        .addTo(pacMap);
    }
  });
  for (const d of EXT.pacific.disasters) {
    if (d.lat == null || d.lon == null) continue;
    L.circleMarker([d.lat, d.lon], { radius: 8, color: d.alert === 'Red' ? '#f85149' : d.alert === 'Orange' ? '#d29922' : '#58a6ff', weight: 2, fillOpacity: 0.35 })
      .bindTooltip(d.title, { direction: 'top', opacity: 0.9 }).addTo(pacMap);
  }
  $('#pac-legend').innerHTML = '<span><i class="dot" style="background:#58a6ff"></i>cable route</span>'
    + '<span><i class="dot" style="background:#0d1117;border:2px solid #39c5cf"></i>landing point (click)</span>'
    + '<span><i class="dot" style="background:#d29922"></i>GDACS Pacific alert</span>'
    + `<span>${EXT.pacific.cables.length} cables · routes © TeleGeography</span>`;
}

/* ---------- interference + research radars ---------- */
let fiCat = 'all', rtCat = 'all';
function signalItem(i) {
  return `<div class="ext-item" onclick="window.open('${esc(i.url)}','_blank','noopener')">`
    + (i.category ? `<span class="kind-tag">${esc(i.category)}</span> ` : '')
    + `${esc(i.title)}<div class="meta">${esc(i.publisher || i.source)} · `
    + `<span class="conf ${(i.confidence || '').toLowerCase()}">${esc(i.confidence || '')} confidence</span>`
    + `${i.published ? ` · ${ago(i.published)}` : ''}</div></div>`;
}
function renderSignalList(elId, srcId, items, cat, query, emptyText) {
  const q = (query || '').toLowerCase();
  const rows = items.filter((i) => (cat === 'all' || i.category === cat)
    && `${i.title} ${i.publisher}`.toLowerCase().includes(q));
  $(srcId).textContent = `${rows.length} of ${items.length} signals`;
  $(elId).innerHTML = rows.slice(0, 80).map(signalItem).join('')
    || `<p class="muted">${emptyText}</p>`;
}
function topicBars(rows, labelKey, color) {
  if (!rows.length) return '<p class="muted small">No keyword matches in the current window.</p>';
  const max = Math.max(1, ...rows.map((r) => r.count));
  return rows.map((r) => `<div class="topic-row"><span class="t">${esc(r[labelKey])}</span>`
    + `<div class="bar"><i style="width:${r.count / max * 100}%;background:${color}"></i></div>`
    + `<span class="n">${r.count}</span></div>`).join('');
}
function renderRadars() {
  const fi = EXT.interference || { signals: [], stateMedia: { outlets: [], mentions: [], topics: [] }, cib: { feeds: [], items: [] }, election: { integrity: [], total: 0 } };
  const rt = EXT.research || { signals: [], aspi: { scanned: 0, items: [] }, minerals: [], mineralPartners: [] };
  renderSignalList('#fi-signals', '#fi-src', fi.signals, fiCat, $('#fi-search').value,
    'No interference signals match in the connected public feeds.');
  renderSignalList('#rt-signals', '#rt-src', rt.signals, rtCat, $('#rt-search').value,
    'No research signals match in the connected public feeds.');

  const sm = fi.stateMedia;
  $('#fi-state-src').textContent = `${sm.mentions.length} Australia headlines, 90 days`;
  $('#fi-state-topics').innerHTML = '<h4 class="mini-head">Narrative topics in those headlines</h4>'
    + topicBars(sm.topics, 'topic', '#bc8cff');
  $('#fi-state-outlets').innerHTML = '<h4 class="mini-head">Outlets scanned</h4>' + sm.outlets.map((o) =>
    `<div class="row"><span>${esc(o.name)}</span><span class="muted small">`
    + `${o.mentions.length} Australia headlines · feed ${o.scanned ? `${o.scanned} items, latest ${o.latestAt ? ago(o.latestAt) : 'undated'}${o.stale ? ', stale' : ''}` : 'no direct feed, site search only'}`
    + `${o.error ? ` · feed error ${esc(o.error)}` : ''}</span></div>`).join('');
  $('#fi-state-items').innerHTML = '<h4 class="mini-head">Latest Australia headlines</h4>'
    + (sm.mentions.slice(0, 40).map(signalItem).join('')
      || '<p class="muted small">No state media Australia headlines found in the last 90 days.</p>');

  const aec = fi.election;
  $('#fi-aec-src').textContent = `${aec.integrity.length} integrity releases of ${aec.total} indexed`;
  $('#fi-aec').innerHTML = aec.integrity.slice(0, 30).map(signalItem).join('')
    || '<p class="muted small">No AEC integrity releases matched. See External feed health.</p>';

  const cib = fi.cib;
  $('#fi-cib-src').textContent = cib.feeds.map((f) => `${f.name.split(' ')[0]} ${f.matched.length}/${f.scanned}`).join(' · ');
  $('#fi-cib').innerHTML = (cib.items.map(signalItem).join('')
    || '<p class="muted small">No inauthentic behaviour items in the current feed windows.</p>')
    + `<p class="muted small">Scanned: ${cib.feeds.map((f) => `${esc(f.name)} ${f.scanned} items, ${f.matched.length} matched`).join('; ')}. A quiet window is shown as quiet.</p>`;

  $('#rt-partners').innerHTML = topicBars(rt.mineralPartners || [], 'partner', '#39c5cf');
  $('#rt-minerals').innerHTML = topicBars(rt.minerals || [], 'mineral', '#d29922');
  $('#rt-aspi-src').textContent = `${rt.aspi.items.length} matched of ${rt.aspi.scanned} scanned`;
  $('#rt-aspi').innerHTML = rt.aspi.items.map(signalItem).join('')
    || '<p class="muted small">No ASPI items matched the research themes in the current feed.</p>';
}
document.querySelectorAll('[data-fi-cat]').forEach((b) => b.addEventListener('click', () => {
  fiCat = b.dataset.fiCat;
  document.querySelectorAll('[data-fi-cat]').forEach((x) => x.classList.toggle('active', x === b));
  if (EXT) renderRadars();
}));
document.querySelectorAll('[data-rt-cat]').forEach((b) => b.addEventListener('click', () => {
  rtCat = b.dataset.rtCat;
  document.querySelectorAll('[data-rt-cat]').forEach((x) => x.classList.toggle('active', x === b));
  if (EXT) renderRadars();
}));
$('#fi-search').addEventListener('input', () => { if (EXT) renderRadars(); });
$('#rt-search').addEventListener('input', () => { if (EXT) renderRadars(); });

async function loadExternal() {
  if (EXT) {
    snapshotState.external = 'loaded';
    if (!$('#tab-external').hidden) {
      if (!pacMap) initPacMap();
      if (pacMap) setTimeout(() => pacMap.invalidateSize(), 50);
    }
    return;
  }
  if (snapshotState.external === 'loading') return;
  snapshotState.external = 'loading'; refreshCommandSearch();
  try {
    const res = await fetch('/api/external');
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    EXT = await res.json();
  } catch (err) {
    snapshotState.external = 'error';
    $('#ext-countries').innerHTML = `<p class="muted">External data endpoint unavailable (${esc(err.message)}). Country watch and Pacific panels will populate when /api/external responds.</p>`;
    refreshCommandSearch();
    renderWatchlist();
    return;
  }
  snapshotState.external = 'loaded';
  renderExtKpis(); renderCountries(); renderProjects(); renderAiffp();
  renderPacDisasters(); renderExtHealth(); renderRadars();
  if (!$('#tab-external').hidden) {
    initPacMap();
    setTimeout(() => { if (pacMap) pacMap.invalidateSize(); }, 60);
  }
  refreshCommandSearch();
  checkWatchlist();
}
document.querySelectorAll('[data-ext-group]').forEach((b) => b.addEventListener('click', () => {
  extGroup = b.dataset.extGroup;
  document.querySelectorAll('[data-ext-group]').forEach((x) => x.classList.toggle('active', x === b));
  if (EXT) renderCountries();
}));
document.querySelectorAll('[data-ext-kind]').forEach((b) => b.addEventListener('click', () => {
  extKind = b.dataset.extKind;
  document.querySelectorAll('[data-ext-kind]').forEach((x) => x.classList.toggle('active', x === b));
  if (EXT) renderProjects();
}));
$('#ext-search').addEventListener('input', () => { if (EXT) renderCountries(); });
$('#ext-proj-search').addEventListener('input', () => { if (EXT) renderProjects(); });


/* ---------- cyber tab ---------- */
let CY = null, cyAdv = 'all', cyKev = 'all', cyBreach = 'all', cyInet = 'all';
function cyMeta(i) {
  return `<div class="meta">${esc(i.publisher || i.source)} · `
    + `<span class="conf ${(i.confidence || '').toLowerCase()}">${esc(i.confidence || '')} confidence</span>`
    + `${i.published ? ` · ${ago(i.published)}` : ''}</div>`;
}
function renderCyKpis() {
  const m = CY.kevMeta || {};
  const kpis = [
    [CY.advisories.length, 'ACSC advisories shown'],
    [CY.kev.length, 'exploited flaws in patch queue'],
    [m.overdue ?? '—', 'past CISA due date'],
    [m.ransomwareKnown ?? '—', 'known ransomware use'],
    [fmt(m.catalogueCount), 'full CISA catalogue'],
    [CY.ransomware.length, 'claimed AU victims, 12m'],
    [CY.ransomwareGroups, 'claiming groups'],
    [(CY.ransomwareSectors[0] || {}).sector || '—', 'most claimed sector'],
    [CY.breaches.length, 'breach headlines'],
    [fmt(CY.internet.eventTotal), 'IODA AU events, 14d'],
    [CY.internet.news.length, 'cable, outage, GPS reports'],
    [`${CY.health.filter((h) => h.status === 'live').length}/${CY.health.length}`, 'cyber feeds live'],
  ];
  $('#cy-kpis').innerHTML = kpis.map(([v, l]) => `<div class="kpi"><div class="v">${esc(v)}</div><div class="l">${esc(l)}</div></div>`).join('');
}
function renderCyAdvisories() {
  const q = ($('#cy-adv-search').value || '').toLowerCase();
  const rows = CY.advisories.filter((i) => (cyAdv === 'all' || i.kind === cyAdv)
    && i.title.toLowerCase().includes(q));
  $('#cy-adv-src').textContent = `${rows.length} of ${CY.advisories.length} · `
    + (CY.advisoryMode === 'direct' ? 'cyber.gov.au direct feed' : CY.advisoryMode === 'site-search' ? 'cyber.gov.au via site search, direct feed unreachable' : 'no advisory feed responding');
  $('#cy-advisories').innerHTML = rows.slice(0, 80).map((i) =>
    `<div class="ext-item" onclick="window.open('${esc(i.url)}','_blank','noopener')">`
    + `<span class="sev ${i.kind === 'alert' ? 'emergency' : 'advice'}">${esc(i.kind)}</span> ${esc(i.title)}`
    + (i.sectors ? `<div>${i.sectors.map((x) => `<span class="kind-tag">${esc(x)}</span>`).join(' ')}</div>` : '')
    + (i.summary ? `<div class="small muted">${esc(i.summary)}</div>` : '')
    + cyMeta(i) + '</div>').join('')
    || '<p class="muted">No advisories match. If the ACSC feed is down, cyber feed health says so plainly.</p>';
  $('#cy-adv-sectors').innerHTML = topicBars(CY.advisorySectors, 'sector', '#f85149');
}
function renderCyKev() {
  const q = ($('#cy-kev-search').value || '').toLowerCase();
  const rows = CY.kev.filter((i) => (cyKev === 'all' || i.urgency === cyKev || (cyKev === 'overdue' && i.overdue))
    && `${i.vendor} ${i.product} ${i.cve} ${i.title}`.toLowerCase().includes(q));
  const m = CY.kevMeta || {};
  $('#cy-kev-src').textContent = `${rows.length} of ${CY.kev.length} shown · catalogue ${m.catalogueVersion || ''}, ${m.recentCount ?? ''} added in 180 days before vendor filter`;
  $('#cy-kev').innerHTML = rows.slice(0, 90).map((i) =>
    `<div class="ext-item" onclick="window.open('${esc(i.url)}','_blank','noopener')">`
    + `<span class="sev ${i.urgency === 'patch now' ? 'emergency' : i.urgency === 'urgent' ? 'warning' : 'advice'}">${esc(i.urgency)}</span> `
    + `<b>${esc(i.vendor)} ${esc(i.product)}</b> · ${esc(i.cve)}`
    + `<div class="small">${esc(i.title)}</div>`
    + `<div class="meta">added ${esc(i.added)} · CISA due ${esc(i.due)}${i.overdue ? ', past due' : ''}`
    + `${i.ransomware ? ' · known ransomware use' : ''}`
    + `${i.epss != null ? ` · EPSS ${(i.epss * 100).toFixed(1)}% (${Math.round(i.epssPercentile * 100)}th percentile, ${esc(i.epssDate)})` : ' · EPSS unavailable'}`
    + ` · ${esc(i.source)}</div></div>`).join('')
    || '<p class="muted">No exploited vulnerabilities match.</p>';
}
function renderCyRansomware() {
  const q = ($('#cy-ransom-search').value || '').toLowerCase();
  const rows = CY.ransomware.filter((i) => `${i.title} ${i.group} ${i.sector}`.toLowerCase().includes(q));
  $('#cy-ransom-src').textContent = `${rows.length} of ${CY.ransomware.length} claimed · ${CY.ransomwareGroups} groups`;
  $('#cy-ransomware').innerHTML = rows.slice(0, 120).map((i) =>
    `<div class="ext-item"><span class="kind-tag">${esc(i.sector)}</span> <b>${esc(i.title)}</b>`
    + `<div class="meta">claimed by ${esc(i.group)} · ${ago(i.published)} · ${esc(i.source)} · `
    + `<span class="conf medium">claim, not confirmed</span></div></div>`).join('')
    || '<p class="muted">No claimed Australian victims match.</p>';
  $('#cy-ransom-sectors').innerHTML = topicBars(CY.ransomwareSectors.slice(0, 14), 'sector', '#d29922')
    + '<p class="muted small">Sector is the activity field ransomware.live records for each listing. Counts measure leak site claims, not confirmed breaches, and small organisations are claimed far more often than they are reported.</p>';
}
function renderCyBreaches() {
  const rows = CY.breaches.filter((i) => cyBreach === 'all' || i.category === cyBreach);
  $('#cy-breach-src').textContent = `${rows.length} of ${CY.breaches.length} headlines, 180 days`;
  $('#cy-breaches').innerHTML = rows.slice(0, 60).map(signalItem).join('')
    || '<p class="muted">No breach headlines in this category.</p>';
}
function renderCyInternet() {
  const ev = CY.internet.events;
  const by = Object.entries(CY.internet.bySource).map(([k, v]) => `${k} ${v}`).join(' · ');
  $('#cy-ioda-src').textContent = `${fmt(CY.internet.eventTotal)} events returned · ${by}`;
  $('#cy-ioda').innerHTML = ev.slice(0, 60).map((e) =>
    `<div class="ext-item"><span class="kind-tag">${esc(e.datasource)}</span> <b>${esc(e.network)}</b>`
    + `<div class="meta">started ${ago(e.start)} · duration ${e.durationHours}h · IODA score ${fmt(e.score)}`
    + `${e.ongoing ? ' · still open in window' : ''} · ${esc(e.source)}</div></div>`).join('')
    || '<p class="muted">No IODA events returned for Australian networks in the last 14 days. A quiet window is shown as quiet.</p>';
  const rows = CY.internet.news.filter((i) => cyInet === 'all' || i.category === cyInet);
  $('#cy-inet-src').textContent = `${rows.length} of ${CY.internet.news.length} headlines, 180 days`;
  $('#cy-internet-news').innerHTML = rows.slice(0, 80).map(signalItem).join('')
    || '<p class="muted">No reporting in this category in the current window.</p>';
}
function renderCyHealth() {
  $('#cy-health-src').textContent = `checked ${new Date(CY.generatedAt).toLocaleTimeString('en-AU')}`;
  $('#cy-health').innerHTML = CY.health.map((h) =>
    `<div class="row"><span>${esc(h.name)}</span><span class="health-${h.status}">${h.status === 'live' ? `● live · ${fmt(h.count)}` : h.status === 'gap' ? '○ gap' : '● error'}</span></div>`
    + (h.note || h.error ? `<div class="muted small">${esc(h.note || h.error)}</div>` : '')).join('')
    + CY.notes.map((n) => `<p class="muted small">${esc(n)}</p>`).join('');
}
async function loadCyber() {
  if (CY) { snapshotState.cyber = 'loaded'; return; }
  if (snapshotState.cyber === 'loading') return;
  snapshotState.cyber = 'loading'; refreshCommandSearch();
  try {
    const res = await fetch('/api/cyber');
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    CY = await res.json();
  } catch (err) {
    snapshotState.cyber = 'error';
    $('#cy-advisories').innerHTML = `<p class="muted">Cyber data endpoint unavailable (${esc(err.message)}). Panels will populate when /api/cyber responds.</p>`;
    refreshCommandSearch();
    renderWatchlist();
    return;
  }
  snapshotState.cyber = 'loaded';
  renderCyKpis(); renderCyAdvisories(); renderCyKev(); renderCyRansomware();
  renderCyBreaches(); renderCyInternet(); renderCyHealth();
  refreshCommandSearch();
  checkWatchlist();
}
[['data-cy-adv', (v) => { cyAdv = v; renderCyAdvisories(); }],
 ['data-cy-kev', (v) => { cyKev = v; renderCyKev(); }],
 ['data-cy-breach', (v) => { cyBreach = v; renderCyBreaches(); }],
 ['data-cy-inet', (v) => { cyInet = v; renderCyInternet(); }]].forEach(([attr, fn]) => {
  document.querySelectorAll(`[${attr}]`).forEach((b) => b.addEventListener('click', () => {
    document.querySelectorAll(`[${attr}]`).forEach((x) => x.classList.toggle('active', x === b));
    if (CY) fn(b.getAttribute(attr));
  }));
});
$('#cy-adv-search').addEventListener('input', () => { if (CY) renderCyAdvisories(); });
$('#cy-kev-search').addEventListener('input', () => { if (CY) renderCyKev(); });
$('#cy-ransom-search').addEventListener('input', () => { if (CY) renderCyRansomware(); });


/* ---------- more tab: scam, space, biosecurity ---------- */
let MO = null, moScam = 'all', moBio = 'all';
function pctText(v) {
  if (v == null) return 'no prior baseline';
  return `${v > 0 ? '+' : ''}${v}% vs prior 28d`;
}
function renderMoKpis() {
  const w = MO.space.weather;
  const kpis = [
    [MO.scam.signals.length, 'scam signals, 180d'],
    [MO.scam.official.length, 'official scam releases'],
    [MO.scam.austrac.length, 'AUSTRAC actions'],
    [MO.scam.losses.length ? MO.scam.losses[0].amountText : '—', 'largest reported loss figure'],
    [MO.space.tracked, 'satellites tracked'],
    [MO.space.passes.length, 'passes over AU cities, 24h'],
    [MO.space.overhead.length, 'overhead now'],
    [MO.space.launches.length, 'upcoming launches shown'],
    [w ? w.latest.kp : '—', 'planetary Kp now'],
    [w ? w.max24 : '—', 'Kp max, 24h'],
    [MO.bio.signals.length, 'biosecurity signals, 180d'],
    [MO.bio.ports.length, 'Australian ports tracked'],
    [MO.bio.chokepoints.length, 'chokepoints shown'],
    [`${MO.health.filter((h) => h.status === 'live').length}/${MO.health.length}`, 'more feeds live'],
  ];
  $('#mo-kpis').innerHTML = kpis.map(([v, l]) => `<div class="kpi"><div class="v">${esc(v)}</div><div class="l">${esc(l)}</div></div>`).join('');
}
function renderMoScam() {
  const q = ($('#mo-scam-search').value || '').toLowerCase();
  const rows = MO.scam.signals.filter((i) => (moScam === 'all' || i.category === moScam)
    && `${i.title} ${i.publisher}`.toLowerCase().includes(q));
  $('#mo-scam-src').textContent = `${rows.length} of ${MO.scam.signals.length} signals`;
  $('#mo-scam-signals').innerHTML = rows.slice(0, 100).map(signalItem).join('')
    || '<p class="muted">No scam signals match in the connected public feeds.</p>';
  $('#mo-scam-types').innerHTML = topicBars(MO.scam.types, 'type', '#f85149');
  $('#mo-scam-losses').innerHTML = MO.scam.losses.slice(0, 25).map((i) =>
    `<div class="ext-item" onclick="window.open('${esc(i.url)}','_blank','noopener')">`
    + `<span class="amt">${esc(i.amountText)}</span>${esc(i.title)}`
    + `<div class="meta">${esc(i.publisher)} · ${ago(i.published)} · figure as reported in headline</div></div>`).join('')
    || '<p class="muted small">No dollar figures named in current scam headlines.</p>';
  $('#mo-official-src').textContent = `${MO.scam.official.length} releases, 12 months`;
  $('#mo-official').innerHTML = MO.scam.official.slice(0, 80).map(signalItem).join('')
    || '<p class="muted small">No official scam releases found by site search. See feed health.</p>';
  $('#mo-austrac-src').textContent = `${MO.scam.austrac.length} AUSTRAC items`;
  $('#mo-austrac').innerHTML = MO.scam.austrac.slice(0, 60).map(signalItem).join('')
    || '<p class="muted small">No AUSTRAC actions found by site search in the current window.</p>';
}
function renderMoSpace() {
  $('#mo-pass-src').textContent = `${MO.space.passes.length} passes · ${MO.space.tracked} satellites · ${MO.space.mode || 'no element feed'}`;
  $('#mo-passes').innerHTML = MO.space.passes.slice(0, 60).map((i) =>
    `<div class="ext-item"><span class="kind-tag">${esc(i.group)}</span> <b>${esc(i.name)}</b>`
    + `<div class="meta">peaks over ${esc(i.city)} ${new Date(i.peakAt).toLocaleString('en-AU', { weekday: 'short', hour: '2-digit', minute: '2-digit' })}`
    + ` · max elevation ${i.maxElevation} deg · altitude ${fmt(i.altKm)} km · NORAD ${esc(i.norad)}`
    + ` · approximate, ${esc(i.source)}</div></div>`).join('')
    || '<p class="muted">No passes computed. If the orbital element feed is down, feed health says so plainly.</p>';
  $('#mo-overhead-src').textContent = `${MO.space.overhead.length} inside the bounding box`;
  $('#mo-overhead').innerHTML = MO.space.overhead.slice(0, 40).map((i) =>
    `<div class="ext-item"><span class="kind-tag">${esc(i.group)}</span> <b>${esc(i.name)}</b>`
    + `<div class="meta">sub-point ${i.lat}, ${i.lon} · altitude ${fmt(i.altKm)} km · NORAD ${esc(i.norad)}</div></div>`).join('')
    || '<p class="muted small">Nothing tracked is inside the Australian bounding box at this snapshot.</p>';
  const debris = MO.space.debris;
  $('#mo-debris').innerHTML = debris.length
    ? topicBars(debris.map((d) => ({ label: d.label, count: d.tracked })), 'label', '#bc8cff')
      + `<p class="muted small">${fmt(debris.reduce((a, d) => a + d.tracked, 0))} tracked objects across these events, CelesTrak catalogue.</p>`
    : '<p class="muted small">CelesTrak debris catalogue unreachable at this snapshot. Counts are not guessed, see feed health.</p>';
  $('#mo-launch-src').textContent = `${MO.space.launches.length} scheduled · ${MO.space.launches.filter((l) => l.australia).length} from Australia`;
  $('#mo-launches').innerHTML = MO.space.launches.map((l) =>
    `<div class="ext-item">${l.australia ? '<span class="sev warning">Australia</span> ' : ''}<b>${esc(l.name)}</b>`
    + `<div class="meta">${esc(l.vehicle || '')} · ${esc(l.provider || '')} · ${esc(l.pad || '')}, ${esc(l.location || '')}, ${esc(l.country || '')}`
    + ` · NET ${l.net ? new Date(l.net).toLocaleString('en-AU', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : esc(l.dateText || 'date TBC')}`
    + ` · ${esc(l.source)}</div></div>`).join('')
    || '<p class="muted">No launch schedule returned. See feed health.</p>';
  const w = MO.space.weather, bom = MO.space.bom;
  $('#mo-weather-src').textContent = w ? `Kp ${w.latest.kp} at ${w.latest.time} UTC` : 'NOAA feed down';
  let html = '';
  if (bom) {
    html += `<div class="alert green"><b>BOM forecast:</b> solar ${esc(bom.solar || '')}, geomagnetic ${esc(bom.geomagnetic || '')}, ionospheric ${esc(bom.ionospheric || '')}`
      + `<div class="ev">${esc(bom.summary || '')}</div>`
      + `<div class="meta muted small">${esc(bom.source)} · last updated ${esc(bom.updated || '')}</div></div>`;
  }
  if (w) {
    html += '<h4 class="mini-head">Planetary Kp, last 24 readings</h4>'
      + topicBars(w.series.map((r) => ({ label: r.time.slice(5, 16).replace('T', ' '), count: r.kp })), 'label', '#d29922');
    html += '<h4 class="mini-head">NOAA alerts, last 14 days</h4>'
      + (w.alerts.slice(0, 12).map((a) =>
        `<div class="ext-item">${esc(a.title)}<div class="meta">${esc(a.source)} · ${ago(a.published)}</div></div>`).join('')
        || '<p class="muted small">No NOAA space weather alerts in the last 14 days.</p>');
  }
  $('#mo-space-weather').innerHTML = html || '<p class="muted">Space weather feeds unreachable. See feed health.</p>';
}
function renderMoBio() {
  const q = ($('#mo-bio-search').value || '').toLowerCase();
  const rows = MO.bio.signals.filter((i) => (moBio === 'all' || i.category === moBio)
    && `${i.title} ${i.publisher}`.toLowerCase().includes(q));
  $('#mo-bio-src').textContent = `${rows.length} of ${MO.bio.signals.length} signals`;
  $('#mo-bio-signals').innerHTML = rows.slice(0, 100).map(signalItem).join('')
    || '<p class="muted">No biosecurity signals match in the connected public feeds.</p>';
  $('#mo-dependency').innerHTML = topicBars(MO.bio.dependency, 'term', '#39c5cf');
  $('#mo-bio-official-src').textContent = `${MO.bio.official.length} releases, 12 months`;
  $('#mo-bio-official').innerHTML = MO.bio.official.slice(0, 50).map(signalItem).join('')
    || '<p class="muted small">No official biosecurity releases found by site search. See feed health.</p>';
  $('#mo-ports-src').textContent = MO.bio.portsLatest
    ? `${MO.bio.ports.length} ports · data to ${MO.bio.portsLatest.slice(0, 10)}` : 'PortWatch unreachable';
  $('#mo-ports').innerHTML = MO.bio.ports.map((r) =>
    `<div class="ext-item"><b>${esc(r.name)}</b><span class="amt">${r.portcalls}/day</span>`
    + `<div class="meta">port calls ${pctText(r.portcallsChangePct)} · container calls ${r.portcalls_container}/day (${pctText(r.portcalls_containerChangePct)})`
    + ` · import volume ${fmt(Math.round(r.import))} (${pctText(r.importChangePct)}) · export volume ${fmt(Math.round(r.export))} (${pctText(r.exportChangePct)})`
    + ` · IMF PortWatch</div></div>`).join('')
    || '<p class="muted">PortWatch returned no Australian port aggregates at this snapshot. See feed health, figures are not guessed.</p>';
  $('#mo-chokes-src').textContent = MO.bio.chokepointsLatest
    ? `${MO.bio.chokepoints.length} shown of ${MO.bio.chokepointsTracked} tracked · data to ${MO.bio.chokepointsLatest.slice(0, 10)}` : 'PortWatch unreachable';
  $('#mo-chokepoints').innerHTML = MO.bio.chokepoints.map((r) =>
    `<div class="ext-item"><b>${esc(r.name)}</b><span class="amt">${r.n_total}/day</span>`
    + `<div class="meta">transits ${pctText(r.n_totalChangePct)} · tankers ${r.n_tanker}/day (${pctText(r.n_tankerChangePct)})`
    + ` · container ships ${r.n_container}/day (${pctText(r.n_containerChangePct)}) · IMF PortWatch</div></div>`).join('')
    || '<p class="muted">PortWatch returned no chokepoint aggregates at this snapshot. See feed health.</p>';
}
function renderMoHealth() {
  $('#mo-health-src').textContent = `checked ${new Date(MO.generatedAt).toLocaleTimeString('en-AU')}`;
  $('#mo-health').innerHTML = MO.health.map((h) =>
    `<div class="row"><span>${esc(h.name)}</span><span class="health-${h.status}">${h.status === 'live' ? `● live · ${fmt(h.count)}` : h.status === 'gap' ? '○ gap' : '● error'}</span></div>`
    + (h.note || h.error ? `<div class="muted small">${esc(h.note || h.error)}</div>` : '')).join('')
    + MO.notes.map((n) => `<p class="muted small">${esc(n)}</p>`).join('');
}
async function loadMore() {
  if (MO) { snapshotState.more = 'loaded'; return; }
  if (snapshotState.more === 'loading') return;
  snapshotState.more = 'loading'; refreshCommandSearch();
  try {
    const res = await fetch('/api/more');
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    MO = await res.json();
  } catch (err) {
    snapshotState.more = 'error';
    $('#mo-scam-signals').innerHTML = `<p class="muted">More data endpoint unavailable (${esc(err.message)}). Panels will populate when /api/more responds.</p>`;
    refreshCommandSearch();
    return;
  }
  snapshotState.more = 'loaded';
  renderMoKpis(); renderMoScam(); renderMoSpace(); renderMoBio(); renderMoHealth();
  refreshCommandSearch();
}
[['data-mo-scam', (v) => { moScam = v; renderMoScam(); }],
 ['data-mo-bio', (v) => { moBio = v; renderMoBio(); }]].forEach(([attr, fn]) => {
  document.querySelectorAll(`[${attr}]`).forEach((b) => b.addEventListener('click', () => {
    document.querySelectorAll(`[${attr}]`).forEach((x) => x.classList.toggle('active', x === b));
    if (MO) fn(b.getAttribute(attr));
  }));
});
$('#mo-scam-search').addEventListener('input', () => { if (MO) renderMoScam(); });
$('#mo-bio-search').addEventListener('input', () => { if (MO) renderMoBio(); });

/* watchlist:start */
/* ---------- watchlist and alerts, browser storage only ----------
   Watch states, sectors and countries. The watchlist and a last seen
   baseline snapshot live in localStorage in this browser, nothing is sent
   anywhere. On each visit, refresh and overview reload, current public
   signals for watched items are compared with the baseline. Changes stay
   flagged until marked seen, which advances the baseline. A category whose
   snapshot has not loaded, or failed to load, is shown as not checked and
   its baseline is never advanced on missing data. */
const WATCH_SECTORS = ['government', 'health', 'energy and utilities', 'finance',
  'retail', 'telecoms and IT', 'transport and logistics', 'education and research',
  'defence', 'manufacturing', 'cross-sector'];
const WATCH_KEYS = { list: 'resilience-os.watchlist.v1', base: 'resilience-os.watchlist.baseline.v1' };
let watchStorageOk = true;
function watchStore(key, value) {
  try {
    if (value === undefined) {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : null;
    }
    localStorage.setItem(key, JSON.stringify(value));
    return value;
  } catch (err) {
    watchStorageOk = false;
    return null;
  }
}
let watchList = watchStore(WATCH_KEYS.list) || { states: [], sectors: [], countries: [] };
if (!Array.isArray(watchList.states)) watchList.states = [];
if (!Array.isArray(watchList.sectors)) watchList.sectors = [];
if (!Array.isArray(watchList.countries)) watchList.countries = [];
let watchBase = watchStore(WATCH_KEYS.base) || { states: {}, sectors: {}, countries: {}, lastChecked: {} };
for (const k of ['states', 'sectors', 'countries', 'lastChecked']) {
  if (!watchBase[k] || typeof watchBase[k] !== 'object') watchBase[k] = {};
}
let watchChanges = [];
let watchCountryQuery = '';
const watchWatched = (kind, id) => kind === 'countries'
  ? watchList.countries.some((c) => c.iso3 === id)
  : watchList[kind].includes(id);
const watchCount = () => watchList.states.length + watchList.sectors.length + watchList.countries.length;

function claimSector(activity) {
  const a = String(activity || '').toLowerCase();
  if (/health|hospital|medical|clinic|aged care|pathology|pharmacy/.test(a)) return 'health';
  if (/government|public|municipal|council|federal|state agency/.test(a)) return 'government';
  if (/energy|electric|utility|water|oil|gas|power/.test(a)) return 'energy and utilities';
  if (/bank|financ|insurance|superannuation|payment/.test(a)) return 'finance';
  if (/retail|supermarket|shop|commerce|hospitality|food/.test(a)) return 'retail';
  if (/telecom|software|information technology|managed service|cloud|\bit\b/.test(a)) return 'telecoms and IT';
  if (/transport|logistics|airline|airport|shipping|rail/.test(a)) return 'transport and logistics';
  if (/education|university|school|research/.test(a)) return 'education and research';
  if (/defence|defense|military/.test(a)) return 'defence';
  if (/manufactur|industrial|factory|construction|mining/.test(a)) return 'manufacturing';
  return 'cross-sector';
}

function buildStateSnapshot(data, state) {
  const incidents = (data.incidents || []).filter((i) => i.state === state);
  const warnings = (data.warnings || []).filter((w) => w.state === state);
  const extents = (data.extents || []).filter((x) => x.state === state);
  const items = [
    ...incidents.map((i) => ({ key: `inc:${i.id}`, group: 'incidents', title: i.title,
      meta: `${i.source} · ${i.category} · ${i.alert || i.severity}` })),
    ...warnings.map((w) => ({ key: `warn:${w.id}`, group: 'BOM warnings', title: w.title,
      meta: `Bureau of Meteorology · ${ago(w.updated)}` })),
  ];
  let score = null;
  try { score = Math.round(stateSignals()[state].score); } catch (err) { score = null; }
  return {
    counts: {
      incidents: incidents.length,
      'warning-level incidents': incidents.filter((i) => i.severity === 'emergency' || i.severity === 'warning').length,
      'BOM warnings': warnings.length,
      'fire extents': extents.length,
    },
    metrics: { 'resilience score': score },
    keys: items.map((i) => i.key),
    items,
  };
}
function buildSectorSnapshot(cy, sector) {
  const advisories = (cy.advisories || []).filter((i) => (i.sectors || []).includes(sector));
  const breaches = (cy.breaches || []).filter((i) => (i.sectors || []).includes(sector));
  const claims = (cy.ransomware || []).filter((i) => claimSector(i.sector) === sector);
  const items = [
    ...advisories.map((i) => ({ key: `adv:${i.url || i.title}`, group: 'ACSC advisories', title: i.title,
      meta: `ASD ACSC ${i.kind} · ${ago(i.published)}` })),
    ...claims.map((i) => ({ key: `claim:${i.title}|${i.group}|${i.published}`, group: 'ransomware claims',
      title: i.title, meta: `claimed by ${i.group} · ${i.sector} · ${ago(i.published)} · claim, not confirmed` })),
    ...breaches.map((i) => ({ key: `breach:${i.url || i.title}`, group: 'breach headlines', title: i.title,
      meta: `${i.publisher || i.source} · ${ago(i.published)}` })),
  ];
  return {
    counts: {
      'ACSC advisories': advisories.length,
      'ransomware claims (12 months)': claims.length,
      'breach headlines': breaches.length,
    },
    metrics: {},
    keys: items.map((i) => i.key),
    items,
  };
}
function buildCountrySnapshot(c) {
  const items = (c.signals || []).map((s) => ({
    key: `sig:${s.kind}|${s.label}`, group: 'country signals', title: s.label,
    meta: `${s.source} · ${s.confidence} confidence${s.at ? ` · ${ago(s.at)}` : ''}`,
  }));
  return {
    counts: {
      'GDACS disaster alerts': c.disasterCount || 0,
      'official statement mentions': c.mentionCount || 0,
      'UN sanctions entries': c.sanctionsEntries || 0,
    },
    metrics: {
      'signal intensity': c.score,
      'highest advisory level (US/UK)': c.advisoryLevel ?? null,
    },
    keys: items.map((i) => i.key),
    items,
  };
}

const WATCH_NEW_LABEL = {
  incidents: 'new incident', 'BOM warnings': 'new BOM warning',
  'ACSC advisories': 'new ACSC advisory', 'ransomware claims': 'new ransomware claim',
  'breach headlines': 'new breach headline', 'country signals': 'new or changed country signal',
};
function diffWatchSnapshot(prev, cur) {
  const lines = [];
  const prevKeys = new Set(prev.keys || []);
  const curKeys = new Set(cur.keys || []);
  const fresh = (cur.items || []).filter((i) => !prevKeys.has(i.key));
  const groups = {};
  for (const item of fresh) (groups[item.group] = groups[item.group] || []).push(item);
  for (const [group, rows] of Object.entries(groups)) {
    const label = WATCH_NEW_LABEL[group] || `new ${group}`;
    lines.push({ kind: 'new', text: `${rows.length} ${label}${rows.length === 1 ? '' : 's'} since last seen` });
    for (const row of rows.slice(0, 5)) lines.push({ kind: 'item', text: row.title, meta: row.meta });
    if (rows.length > 5) lines.push({ kind: 'item', text: `and ${rows.length - 5} more in the panels below` });
  }
  for (const [name, now] of Object.entries(cur.counts || {})) {
    const before = (prev.counts || {})[name];
    if (before == null || before === now) continue;
    const delta = now - before;
    lines.push({ kind: 'count', text: `${name} ${fmt(before)} to ${fmt(now)} (${delta > 0 ? '+' : ''}${fmt(delta)})` });
  }
  for (const [name, now] of Object.entries(cur.metrics || {})) {
    const before = (prev.metrics || {})[name];
    if (before == null || now == null || before === now) continue;
    const threshold = name === 'resilience score' ? 5 : name === 'signal intensity' ? 3 : 1;
    if (Math.abs(now - before) < threshold) continue;
    lines.push({ kind: 'count', text: `${name} ${fmt(before)} to ${fmt(now)}` });
  }
  const cleared = [...prevKeys].filter((k) => !curKeys.has(k)).length;
  if (cleared && !fresh.length) {
    lines.push({ kind: 'info', text: `${cleared} previously seen item${cleared === 1 ? '' : 's'} no longer listed, and nothing new. A feed outage can look like this, check feed health before reading it as calm.` });
  } else if (cleared) {
    lines.push({ kind: 'info', text: `${cleared} previously seen item${cleared === 1 ? '' : 's'} no longer listed.` });
  }
  return lines;
}

function watchReady(kind) {
  if (kind === 'states') return snapshotState.overview === 'loaded' && !!DATA;
  if (kind === 'sectors') return snapshotState.cyber === 'loaded' && !!CY;
  return snapshotState.external === 'loaded' && !!EXT;
}
function watchCurrent(kind, id) {
  if (kind === 'states') return buildStateSnapshot(DATA, id);
  if (kind === 'sectors') return buildSectorSnapshot(CY, id);
  const c = (EXT.countries || []).find((x) => x.iso3 === id);
  return c ? buildCountrySnapshot(c) : null;
}
function watchSave() {
  watchStore(WATCH_KEYS.list, watchList);
  watchStore(WATCH_KEYS.base, watchBase);
}
function checkWatchlist() {
  const now = new Date().toISOString();
  const nextChanges = [];
  const plan = [
    ['states', watchList.states.map((id) => ({ id, label: id }))],
    ['sectors', watchList.sectors.map((id) => ({ id, label: id }))],
    ['countries', watchList.countries.map((c) => ({ id: c.iso3, label: c.name }))],
  ];
  for (const [kind, entries] of plan) {
    if (!entries.length || !watchReady(kind)) continue;
    watchBase.lastChecked[kind] = now;
    for (const { id, label } of entries) {
      const cur = watchCurrent(kind, id);
      if (!cur) continue;
      const prev = watchBase[kind][id];
      if (!prev) {
        watchBase[kind][id] = { counts: cur.counts, metrics: cur.metrics, keys: cur.keys, savedAt: now };
        continue;
      }
      const lines = diffWatchSnapshot(prev, cur);
      if (lines.length) {
        nextChanges.push({ kind, id, label, lines, baselineAt: prev.savedAt });
      } else {
        watchBase[kind][id] = { counts: cur.counts, metrics: cur.metrics, keys: cur.keys, savedAt: now };
      }
    }
  }
  watchChanges = nextChanges;
  watchSave();
  renderWatchlist();
}
function markWatchSeen() {
  const now = new Date().toISOString();
  const plan = [
    ['states', watchList.states],
    ['sectors', watchList.sectors],
    ['countries', watchList.countries.map((c) => c.iso3)],
  ];
  for (const [kind, ids] of plan) {
    if (!watchReady(kind)) continue;
    for (const id of ids) {
      const cur = watchCurrent(kind, id);
      if (cur) watchBase[kind][id] =
        { counts: cur.counts, metrics: cur.metrics, keys: cur.keys, savedAt: now };
    }
  }
  watchSave();
  checkWatchlist();
}
function toggleWatch(kind, id, name) {
  if (watchWatched(kind, id)) {
    if (kind === 'countries') watchList.countries = watchList.countries.filter((c) => c.iso3 !== id);
    else watchList[kind] = watchList[kind].filter((x) => x !== id);
    delete watchBase[kind][id];
  } else {
    if (kind === 'countries') watchList.countries.push({ iso3: id, name: name || id });
    else watchList[kind].push(id);
    if (kind === 'sectors' && snapshotState.cyber === 'idle') loadCyber();
    if (kind === 'countries' && snapshotState.external === 'idle') loadExternal();
  }
  watchSave();
  checkWatchlist();
  if (kind === 'countries' && EXT) renderCountries();
}
function watchTime(iso) {
  if (!iso) return 'not yet';
  const t = Date.parse(iso);
  if (isNaN(t)) return 'not yet';
  return `${new Date(t).toLocaleString('en-AU', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })} (${ago(iso)})`;
}
function watchPendingText() {
  const bits = [];
  const check = (kind, label, count) => {
    if (!count || watchReady(kind)) return;
    const key = kind === 'states' ? 'overview' : kind === 'sectors' ? 'cyber' : 'external';
    const state = snapshotState[key];
    bits.push(state === 'error' ? `${label} could not be checked, that snapshot is unavailable`
      : `${label} not checked yet, snapshot ${state === 'loading' ? 'loading' : 'not loaded'}`);
  };
  check('states', 'States', watchList.states.length);
  check('sectors', 'Sectors', watchList.sectors.length);
  check('countries', 'Countries', watchList.countries.length);
  return bits;
}
function renderWatchlist() {
  const summary = $('#watch-summary');
  if (!summary) return;
  const total = watchCount();
  const checkedTimes = Object.values(watchBase.lastChecked).filter(Boolean).sort();
  const baselineTimes = ['states', 'sectors', 'countries']
    .flatMap((k) => Object.values(watchBase[k]).map((x) => x.savedAt)).filter(Boolean).sort();
  const pending = watchPendingText();
  const hasError = pending.some((p) => p.includes('unavailable'));
  summary.innerHTML = '<div class="watch-summary">'
    + `<span class="watch-badge">${watchList.states.length} states · ${watchList.sectors.length} sectors · ${watchList.countries.length} countries watched</span>`
    + (watchChanges.length
      ? `<span class="watch-badge alerts">${watchChanges.length} watched item${watchChanges.length === 1 ? '' : 's'} changed since last seen</span>`
      : total && !pending.length ? '<span class="watch-badge clear">No changes since last seen</span>' : '')
    + `<span class="muted small">Last checked ${esc(watchTime(checkedTimes[checkedTimes.length - 1]))}`
    + `${baselineTimes.length ? ` · baseline from ${esc(watchTime(baselineTimes[0]))}` : ''}</span>`
    + '<span class="spacer"></span>'
    + (hasError ? '<button type="button" class="watch-btn" data-watch-retry>Retry unavailable snapshots</button>' : '')
    + (watchChanges.length ? '<button type="button" class="watch-btn primary" data-watch-seen>Mark all seen</button>' : '')
    + (total ? '<button type="button" class="watch-btn" data-watch-clear>Clear watchlist</button>' : '')
    + '</div>'
    + (pending.length ? `<p class="muted small">${esc(pending.join('. '))}. Baselines for those items are kept as they were, missing data is never read as all clear.</p>` : '')
    + (!watchStorageOk ? '<p class="muted small">Browser storage is unavailable in this session, so the watchlist will not persist after refresh.</p>' : '');

  const box = $('#watch-changes');
  if (!total) {
    box.innerHTML = '<p class="watch-empty">Nothing watched yet. Pick states, sectors or countries below and this panel will flag what moved between visits: new incidents and BOM warnings in a state, new advisories, breach headlines and ransomware claims in a sector, and signal changes for a country.</p>';
  } else if (!watchChanges.length) {
    box.innerHTML = pending.length
      ? '<p class="watch-empty">No changes found in the snapshots checked so far.</p>'
      : '<p class="watch-empty">Nothing moved for your watched items since the baseline was saved. The baseline has been refreshed to the current snapshot.</p>';
  } else {
    const kindLabel = { states: 'State', sectors: 'Sector', countries: 'Country' };
    box.innerHTML = watchChanges.map((change) =>
      `<div class="watch-group"><h3><span class="kind">${kindLabel[change.kind]}</span>${esc(change.label)}`
      + ` <span class="muted small">baseline ${esc(watchTime(change.baselineAt))}</span></h3>`
      + change.lines.map((line) =>
        `<div class="watch-line ${line.kind === 'new' ? 'new' : ''}">${line.kind === 'new' ? `<b>${esc(line.text)}</b>` : esc(line.text)}`
        + `${line.meta ? `<div class="meta">${esc(line.meta)}</div>` : ''}</div>`).join('')
      + '</div>').join('');
  }
  summary.querySelectorAll('[data-watch-seen]').forEach((b) =>
    b.addEventListener('click', markWatchSeen));
  summary.querySelectorAll('[data-watch-clear]').forEach((b) =>
    b.addEventListener('click', () => {
      watchList = { states: [], sectors: [], countries: [] };
      watchBase = { states: {}, sectors: {}, countries: {}, lastChecked: watchBase.lastChecked };
      watchSave(); checkWatchlist(); if (EXT) renderCountries();
    }));
  summary.querySelectorAll('[data-watch-retry]').forEach((b) =>
    b.addEventListener('click', () => {
      for (const key of Object.keys(snapshotState)) {
        if (snapshotState[key] === 'error') snapshotState[key] = 'idle';
      }
      if (snapshotState.overview === 'idle') load();
      if (watchList.sectors.length) loadCyber();
      if (watchList.countries.length) loadExternal();
      renderWatchlist();
    }));
  renderWatchPicker();
}
function watchChip(kind, id, label, note) {
  const on = watchWatched(kind, id);
  return `<button type="button" class="watch-chip${on ? ' on' : ''}" aria-pressed="${on}"`
    + ` data-watch-kind="${kind}" data-watch-id="${esc(id)}" data-watch-name="${esc(label)}">`
    + `${on ? 'Watching ' : ''}${esc(label)}${note ? ` <span class="n">${esc(note)}</span>` : ''}</button>`;
}
function bindWatchChips(root) {
  root.querySelectorAll('[data-watch-kind]').forEach((b) =>
    b.addEventListener('click', () => toggleWatch(b.dataset.watchKind, b.dataset.watchId, b.dataset.watchName)));
}
function renderWatchCountries() {
  const box = $('#watch-country-chips');
  if (!box) return;
  if (!EXT) {
    const state = snapshotState.external;
    box.innerHTML = state === 'loading'
      ? '<p class="muted small">Loading the country list from the External snapshot.</p>'
      : state === 'error'
        ? '<p class="muted small">The External snapshot is unavailable, so the country list cannot load right now.</p>'
        : '<button type="button" class="watch-btn" data-watch-load-countries>Load country list</button>'
          + '<p class="muted small">Countries come from the External tab snapshot. Loading it here also checks any countries you already watch.</p>';
    box.querySelectorAll('[data-watch-load-countries]').forEach((b) =>
      b.addEventListener('click', () => { loadExternal(); renderWatchlist(); }));
    return;
  }
  const q = watchCountryQuery.toLowerCase();
  const rows = [...EXT.countries]
    .sort((a, b) => (watchWatched('countries', b.iso3) - watchWatched('countries', a.iso3))
      || b.score - a.score || a.name.localeCompare(b.name))
    .filter((c) => !q || c.name.toLowerCase().includes(q));
  box.innerHTML = `<div class="watch-chips">${rows.map((c) =>
    watchChip('countries', c.iso3, c.name, `signal ${c.score}`)).join('')}</div>`
    || '<p class="muted small">No countries match that search.</p>';
  bindWatchChips(box);
}
function renderWatchPicker() {
  const picker = $('#watch-picker');
  if (!picker) return;
  const searchWasFocused = document.activeElement && document.activeElement.id === 'watch-country-search';
  const stateNote = (s) => {
    if (!watchReady('states')) return '';
    const snap = buildStateSnapshot(DATA, s);
    return `${snap.counts.incidents} inc · ${snap.counts['BOM warnings']} warn`;
  };
  const sectorNote = (s) => {
    if (!watchReady('sectors')) return '';
    const snap = buildSectorSnapshot(CY, s);
    return `${snap.counts['ACSC advisories']} adv · ${snap.counts['ransomware claims (12 months)']} claims`;
  };
  picker.innerHTML = '<div class="watch-picker-grid">'
    + '<div><h4>States</h4><div class="watch-chips">'
    + STATES.map((s) => watchChip('states', s, s, stateNote(s))).join('')
    + '</div><p class="muted small">WA, TAS and NT have no connected incident feed, so watching them covers BOM warnings, fire extents and the resilience score only. Absence there is a data gap, not an all clear.</p></div>'
    + '<div><h4>Sectors</h4><div class="watch-chips">'
    + WATCH_SECTORS.map((s) => watchChip('sectors', s, s, sectorNote(s))).join('')
    + '</div><p class="muted small">Sector tags are keyword matches on advisory and headline text, and ransomware claims are matched from the activity field the source records. A tag is a reading aid, not a finding about who was affected.</p></div>'
    + '<div><h4>Countries</h4>'
    + `<input id="watch-country-search" class="watch-country-search" type="search" placeholder="Search countries" value="${esc(watchCountryQuery)}">`
    + '<div id="watch-country-chips" class="watch-countries"></div>'
    + '<p class="muted small">Signal intensity measures how much official-source signal is moving. It is not a threat judgement, and allies are scored on the same basis as every other country.</p></div>'
    + '</div>';
  bindWatchChips(picker);
  const input = $('#watch-country-search');
  input.addEventListener('input', () => {
    watchCountryQuery = input.value;
    renderWatchCountries();
  });
  renderWatchCountries();
  if (searchWasFocused) {
    input.focus();
    input.setSelectionRange(input.value.length, input.value.length);
  }
}
/* watchlist:end */

/* ---------- command search across everything ----------
   One search over the snapshots already fetched for the four tabs. It adds
   no endpoint and no key. Tabs that have not loaded yet are loaded in the
   background when search is first opened, and until they land they are
   labelled as loading or unavailable, never as empty. */
let commandOpen = false;
let commandVisible = [];
let commandActive = 0;

const COMMAND_GROUP_ORDER = [
  'Places and entities', 'Incidents', 'BOM warnings', 'Fire extents',
  'Earthquakes', 'News', 'Countries', 'Pacific projects', 'Pacific cables',
  'Disaster alerts', 'Interference signals', 'Research signals',
  'Cyber advisories', 'Exploited vulnerabilities', 'Ransomware claims',
  'Breach headlines', 'Internet health', 'Scam signals', 'Satellites',
  'Launches', 'Biosecurity signals', 'Ports and chokepoints',
];
const SNAPSHOT_LABEL = { overview: 'Overview', external: 'External', cyber: 'Cyber', more: 'More' };

function dateLabel(v) {
  if (v == null || v === '') return 'date not published';
  const raw = String(v).trim();
  if (/^\d{4}$/.test(raw)) return raw;
  const t = Date.parse(raw);
  if (isNaN(t)) return raw.slice(0, 40);
  const d = new Date(t);
  const base = d.toLocaleDateString('en-AU', { day: 'numeric', month: 'short', year: 'numeric' });
  if (t > Date.now()) {
    return `${base}, ${d.toLocaleTimeString('en-AU', { hour: '2-digit', minute: '2-digit' })}`;
  }
  const rel = ago(raw);
  return rel ? `${base}, ${rel}` : base;
}
function normText(s) {
  return String(s ?? '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}
function focusPanel(sel) {
  const el = $(sel);
  if (!el) return;
  const panel = (el.closest && el.closest('.panel')) || el;
  setTimeout(() => {
    if (panel.scrollIntoView) panel.scrollIntoView({ behavior: 'smooth', block: 'start' });
    if (panel.classList) {
      panel.classList.add('flash');
      setTimeout(() => panel.classList.remove('flash'), 1800);
    }
  }, 60);
}
function resetCategory(attr, value, set) {
  set(value);
  document.querySelectorAll(`[${attr}]`).forEach((x) =>
    x.classList.toggle('active', x.getAttribute(attr) === value));
}
function showSignal(item, heading) {
  dossier(`<h3>${esc(item.title)}</h3><div class="muted">${esc(heading)}${item.category ? ` · ${esc(item.category)}` : ''}</div>`
    + kv('Publisher', item.publisher || item.source || 'not published')
    + kv('Source', item.source || item.publisher || 'not published')
    + kv('Published', dateLabel(item.published || item.at))
    + (item.confidence ? kv('Confidence', item.confidence) : '')
    + (item.sectors && item.sectors.length ? kv('Sectors', item.sectors.join(', ')) : '')
    + (item.summary || item.detail ? `<p class="small">${esc(item.summary || item.detail)}</p>` : '')
    + (item.note ? `<p class="small muted">${esc(item.note)}</p>` : '')
    + (item.url ? `<p><a href="${esc(item.url)}" target="_blank" rel="noopener">Read the source ↗</a></p>` : ''));
}
function openSignal(item, heading, tab, panelSel, prepare) {
  switchTab(tab);
  if (prepare) prepare();
  focusPanel(panelSel);
  showSignal(item, heading);
}

function buildCommandIndex() {
  const out = [];
  const add = (tab, group, title, detail, source, date, hay, action) => {
    if (!title) return;
    out.push({
      tab, group, title: String(title), detail: detail || '',
      source: source || 'source not published', date: date || 'date not published',
      hay: normText(`${group} ${title} ${detail || ''} ${source || ''} ${hay || ''}`),
      titleNorm: normText(title), action,
    });
  };
  const addSignals = (tab, group, entries, heading) => {
    const seen = new Set();
    for (const entry of entries) {
      const item = entry.item || entry;
      const key = normText(`${item.title} ${item.url || ''}`);
      if (!item.title || seen.has(key)) continue;
      seen.add(key);
      add(tab, group, item.title,
        [item.category, item.publisher].filter(Boolean).join(' · '),
        item.source || item.publisher, dateLabel(item.published || item.at),
        `${item.category || ''} ${item.publisher || ''} ${item.summary || ''} ${entry.extra || ''}`,
        () => openSignal(item, heading, tab, entry.panel || '#feed', entry.prepare));
    }
  };

  for (const e of ENTITIES) {
    add('overview', 'Places and entities', e.name, `${e.type} · ${e.state}`,
      'Bundled entity graph', 'static reference', `${e.type} ${e.state} ${neighbours(e.name).join(' ')}`,
      () => {
        switchTab('overview'); showEntity(e);
        if (view !== 'graph' && map) map.flyTo([e.lat, e.lon], 7);
      });
  }

  if (DATA) {
    for (const i of DATA.incidents || []) {
      add('overview', 'Incidents', i.title,
        [i.category, i.state, i.alert, i.sizeHa ? `${fmt(i.sizeHa)} ha` : ''].filter(Boolean).join(' · '),
        i.source, dateLabel(i.updated), `${i.category} ${i.state} ${i.detail || ''}`,
        () => {
          switchTab('overview'); showIncident(i);
          if (view !== 'graph' && map && i.lat != null) map.flyTo([i.lat, i.lon], 8);
        });
    }
    for (const w of DATA.warnings || []) {
      add('overview', 'BOM warnings', w.title, `${w.category || 'Weather warning'} · ${w.state}`,
        w.source || 'Bureau of Meteorology', dateLabel(w.updated), `${w.state} ${w.detail || ''}`,
        () => { switchTab('overview'); focusPanel('#warnings'); showWarning(w); });
    }
    for (const x of DATA.extents || []) {
      add('overview', 'Fire extents', x.title,
        [x.category, x.state, x.sizeHa ? `${fmt(Math.round(x.sizeHa))} ha` : ''].filter(Boolean).join(' · '),
        x.source, dateLabel(x.updated), `${x.category} ${x.state} ${x.detail || ''}`,
        () => {
          switchTab('overview'); showExtent(x);
          if (view !== 'graph' && map && x.lat != null) map.flyTo([x.lat, x.lon], 8);
        });
    }
    for (const q of DATA.quakes || []) {
      add('overview', 'Earthquakes', q.title, `magnitude ${q.mag ?? 'not published'} · depth ${q.depthKm ?? 'not published'} km`,
        q.source || 'USGS', dateLabel(q.time), `${q.place || ''}`,
        () => {
          switchTab('overview'); showQuake(q);
          if (view !== 'graph' && map && q.lat != null) map.flyTo([q.lat, q.lon], 7);
        });
    }
    addSignals('overview', 'News', (DATA.news || []).map((n) => ({
      item: { title: n.title, publisher: 'ABC News', source: 'ABC News', published: n.published, url: n.link },
      panel: '#feed',
      prepare: () => {
        feedTab = 'news';
        document.querySelectorAll('[data-tab]').forEach((x) =>
          x.classList.toggle('active', x.dataset.tab === 'news'));
        renderFeed();
      },
    })), 'News');
  }

  if (EXT) {
    for (const c of EXT.countries || []) {
      const latest = (c.signals || []).map((s) => s.at).filter(Boolean)
        .sort((a, b) => Date.parse(b) - Date.parse(a))[0];
      const sources = [...new Set((c.signals || []).map((s) => s.source).filter(Boolean))];
      add('external', 'Countries', c.name,
        `${c.groupLabel} · signal intensity ${c.score}/100`
          + (c.advisoryLevel ? ` · advisory level ${c.advisoryLevel}` : '')
          + (c.sanctionsEntries ? ` · ${fmt(c.sanctionsEntries)} UN sanctions entries` : ''),
        sources.join(', ') || 'Country watch snapshot, no signals in connected feeds',
        latest ? dateLabel(latest) : `snapshot ${dateLabel(EXT.generatedAt)}`,
        `${c.iso3} ${c.groupLabel} ${(c.signals || []).map((s) => `${s.label} ${s.detail || ''}`).join(' ')}`,
        () => {
          switchTab('external');
          resetCategory('data-ext-group', 'all', (v) => { extGroup = v; });
          $('#ext-search').value = c.name; renderCountries();
          focusPanel('#ext-countries'); showCountry(c);
        });
    }
    for (const p of EXT.pacific?.projects || []) {
      add('external', 'Pacific projects', p.title,
        [p.country, p.kind, p.commitmentUsdM != null ? `$${fmt(Math.round(p.commitmentUsdM))}m` : '', p.agency]
          .filter(Boolean).join(' · '),
        'World Bank Projects API',
        p.closing ? `closes ${dateLabel(p.closing)}` : dateLabel(p.approved),
        `${p.country} ${p.kind} ${p.agency || ''} ${p.borrower || ''} ${p.id}`,
        () => {
          switchTab('external');
          resetCategory('data-ext-kind', 'all', (v) => { extKind = v; });
          $('#ext-proj-search').value = p.title; renderProjects();
          focusPanel('#ext-projects');
          dossier(`<h3>${esc(p.title)}</h3><div class="muted">Pacific project · ${esc(p.kind)}</div>`
            + kv('Country', p.country) + kv('Status', p.status || 'Active')
            + kv('Commitment', p.commitmentUsdM != null ? `$${fmt(Math.round(p.commitmentUsdM))}m USD` : 'not published')
            + kv('Implementing agency', p.agency || p.borrower || 'not published')
            + kv('Approved', dateLabel(p.approved)) + kv('Closes', dateLabel(p.closing))
            + kv('Source', 'World Bank Projects API')
            + (p.url ? `<p><a href="${esc(p.url)}" target="_blank" rel="noopener">World Bank project page ↗</a></p>` : ''));
        });
    }
    for (const a of EXT.pacific?.aiffp || []) {
      add('external', 'Pacific projects', a.title,
        [a.place, a.kind, a.status].filter(Boolean).join(' · '),
        a.source || 'AIFFP', a.checked ? `checked ${dateLabel(a.checked)}` : 'date not published',
        `${a.place} ${a.kind} ${a.funder || ''}`,
        () => openSignal(
          { title: a.title, category: a.kind, publisher: a.funder, source: a.source,
            published: a.checked, url: a.url,
            detail: [a.place, a.status].filter(Boolean).join(' · ') },
          'Australia in the Pacific, AIFFP', 'external', '#ext-aiffp'));
    }
    for (const cable of EXT.pacific?.cables || []) {
      const landingNames = (cable.landings || []).map((x) => x.name);
      add('external', 'Pacific cables', cable.name,
        landingNames.length ? `landings: ${landingNames.join(' · ')}` : 'landing points not published in feed',
        'TeleGeography Submarine Cable Map',
        cable.rfs ? `ready for service ${dateLabel(cable.rfs)}` : 'ready for service not published',
        `${landingNames.join(' ')} ${(cable.landings || []).map((x) => x.country || '').join(' ')} ${cable.owners || ''} ${cable.length || ''}`,
        () => {
          switchTab('external'); focusPanel('#pac-map-wrap'); showCable(cable);
          const first = (cable.landings || []).find((x) => x.lat != null && x.lon != null);
          if (pacMap && first) setTimeout(() => pacMap.flyTo([first.lat, first.lon], 4), 80);
        });
    }
    const disasterEntries = [...(EXT.disasters || []), ...(EXT.pacific?.disasters || [])]
      .map((d) => ({
        item: { title: d.title, category: `GDACS ${d.alert || ''} alert`.trim(),
          publisher: 'GDACS', source: 'GDACS (UN / European Commission)',
          published: d.published, url: d.url, detail: d.summary || d.country || '' },
        panel: '#ext-pac-disasters', extra: d.country || '',
      }));
    addSignals('external', 'Disaster alerts', disasterEntries, 'Disaster alert');

    const fi = EXT.interference || {};
    addSignals('external', 'Interference signals', [
      ...(fi.signals || []).map((item) => ({ item, panel: '#fi-signals', prepare: () => {
        resetCategory('data-fi-cat', 'all', (v) => { fiCat = v; });
        $('#fi-search').value = item.title; renderRadars();
      } })),
      ...(fi.stateMedia?.mentions || []).map((item) => ({ item, panel: '#fi-state-items' })),
      ...(fi.election?.integrity || []).map((item) => ({ item, panel: '#fi-aec' })),
      ...(fi.cib?.items || []).map((item) => ({ item, panel: '#fi-cib' })),
    ], 'Interference signal');
    const rt = EXT.research || {};
    addSignals('external', 'Research signals', [
      ...(rt.signals || []).map((item) => ({ item, panel: '#rt-signals', prepare: () => {
        resetCategory('data-rt-cat', 'all', (v) => { rtCat = v; });
        $('#rt-search').value = item.title; renderRadars();
      } })),
      ...(rt.aspi?.items || []).map((item) => ({ item, panel: '#rt-aspi' })),
    ], 'Research signal');
  }

  if (CY) {
    addSignals('cyber', 'Cyber advisories', (CY.advisories || []).map((item) => ({
      item, panel: '#cy-advisories',
      extra: `${item.kind || ''} ${(item.sectors || []).join(' ')}`,
      prepare: () => {
        resetCategory('data-cy-adv', 'all', (v) => { cyAdv = v; });
        $('#cy-adv-search').value = item.title; renderCyAdvisories();
      },
    })), 'Cyber advisory');
    for (const i of CY.kev || []) {
      add('cyber', 'Exploited vulnerabilities', `${i.vendor} ${i.product}`,
        [i.cve, i.title, i.urgency, i.overdue ? 'past CISA due date' : '', i.ransomware ? 'known ransomware use' : '']
          .filter(Boolean).join(' · '),
        i.source || 'CISA Known Exploited Vulnerabilities',
        `added ${dateLabel(i.added)}`, `${i.cve} ${i.title} ${i.summary || ''} ${i.action || ''}`,
        () => {
          switchTab('cyber');
          resetCategory('data-cy-kev', 'all', (v) => { cyKev = v; });
          $('#cy-kev-search').value = i.cve; renderCyKev();
          focusPanel('#cy-kev');
          dossier(`<h3>${esc(i.vendor)} ${esc(i.product)}</h3><div class="muted">Known-exploited vulnerability · ${esc(i.urgency)}</div>`
            + kv('CVE', i.cve) + kv('Vulnerability', i.title)
            + kv('Added to CISA catalogue', dateLabel(i.added))
            + kv('CISA due date', `${dateLabel(i.due)}${i.overdue ? ', past due' : ''}`)
            + kv('Known ransomware use', i.ransomware ? 'yes' : 'not stated')
            + (i.epss != null ? kv('EPSS, next 30 days', `${(i.epss * 100).toFixed(1)}%`) : '')
            + kv('Source', i.source || 'CISA Known Exploited Vulnerabilities')
            + (i.summary ? `<p class="small">${esc(i.summary)}</p>` : '')
            + (i.action ? `<p class="small muted">${esc(i.action)}</p>` : '')
            + (i.url ? `<p><a href="${esc(i.url)}" target="_blank" rel="noopener">CVE record ↗</a></p>` : ''));
        });
    }
    for (const i of CY.ransomware || []) {
      add('cyber', 'Ransomware claims', i.title,
        `claimed by ${i.group} · ${i.sector} · claim, not confirmed`,
        i.source, dateLabel(i.published), `${i.group} ${i.sector}`,
        () => {
          switchTab('cyber');
          $('#cy-ransom-search').value = i.title; renderCyRansomware();
          focusPanel('#cy-ransomware');
          dossier(`<h3>${esc(i.title)}</h3><div class="muted">Claimed Australian ransomware victim</div>`
            + kv('Claiming group', i.group) + kv('Sector', i.sector)
            + kv('Listed', dateLabel(i.published)) + kv('Source', i.source)
            + `<p class="small muted">${esc(i.note || 'Leak site claim. Not a confirmed breach. No leaked data is shown or linked.')}</p>`);
        });
    }
    addSignals('cyber', 'Breach headlines', (CY.breaches || []).map((item) => ({
      item, panel: '#cy-breaches', extra: (item.sectors || []).join(' '),
      prepare: () => {
        resetCategory('data-cy-breach', 'all', (v) => { cyBreach = v; });
        renderCyBreaches();
      },
    })), 'Breach headline');
    for (const e of CY.internet?.events || []) {
      add('cyber', 'Internet health', e.network,
        `${e.datasource} outage event · duration ${e.durationHours}h · IODA score ${fmt(e.score)}${e.ongoing ? ' · still open in window' : ''}`,
        e.source || 'IODA, Georgia Tech', dateLabel(e.start), `${e.datasource} outage`,
        () => {
          switchTab('cyber'); focusPanel('#cy-ioda');
          dossier(`<h3>${esc(e.network)}</h3><div class="muted">Australian network outage event</div>`
            + kv('Datasource', e.datasource) + kv('Started', dateLabel(e.start))
            + kv('Duration', `${e.durationHours}h`) + kv('IODA score', fmt(e.score))
            + kv('Still open in window', e.ongoing ? 'yes' : 'no')
            + kv('Source', e.source || 'IODA, Georgia Tech')
            + '<p class="small muted">A long event on a small network is not a national outage. Read the network name and datasource before drawing conclusions.</p>');
        });
    }
    addSignals('cyber', 'Internet health', (CY.internet?.news || []).map((item) => ({
      item, panel: '#cy-internet-news',
      prepare: () => {
        resetCategory('data-cy-inet', 'all', (v) => { cyInet = v; });
        renderCyInternet();
      },
    })), 'Internet health reporting');
  }

  if (MO) {
    addSignals('more', 'Scam signals', [
      ...(MO.scam?.signals || []).map((item) => ({ item, panel: '#mo-scam-signals', prepare: () => {
        resetCategory('data-mo-scam', 'all', (v) => { moScam = v; });
        $('#mo-scam-search').value = item.title; renderMoScam();
      } })),
      ...(MO.scam?.official || []).map((item) => ({ item, panel: '#mo-official' })),
      ...(MO.scam?.austrac || []).map((item) => ({ item, panel: '#mo-austrac' })),
    ], 'Scam signal');
    for (const p of MO.space?.passes || []) {
      add('more', 'Satellites', p.name,
        `pass peaks over ${p.city} · max elevation ${p.maxElevation} deg · NORAD ${p.norad} · ${p.group}`,
        p.source || 'CelesTrak GP data', dateLabel(p.peakAt),
        `${p.city} ${p.norad} ${p.group} satellite pass`,
        () => {
          switchTab('more'); focusPanel('#mo-passes');
          dossier(`<h3>${esc(p.name)}</h3><div class="muted">Satellite pass · ${esc(p.group)}</div>`
            + kv('Peaks over', p.city) + kv('Peak time', dateLabel(p.peakAt))
            + kv('Max elevation', `${p.maxElevation} deg`) + kv('Altitude', `${fmt(p.altKm)} km`)
            + kv('NORAD', p.norad) + kv('Source', p.source || 'CelesTrak GP data')
            + `<p class="small muted">${esc(p.note || 'Approximate timing from public mean orbital elements.')}</p>`);
        });
    }
    for (const o of MO.space?.overhead || []) {
      add('more', 'Satellites', o.name,
        `overhead now · sub-point ${o.lat}, ${o.lon} · altitude ${fmt(o.altKm)} km · NORAD ${o.norad} · ${o.group}`,
        MO.space.mode || 'Satellite snapshot', `snapshot ${dateLabel(MO.generatedAt)}`,
        `${o.norad} ${o.group} overhead satellite`,
        () => {
          switchTab('more'); focusPanel('#mo-overhead');
          dossier(`<h3>${esc(o.name)}</h3><div class="muted">Satellite overhead now · ${esc(o.group)}</div>`
            + kv('Sub-satellite point', `${o.lat}, ${o.lon}`)
            + kv('Altitude', `${fmt(o.altKm)} km`) + kv('NORAD', o.norad)
            + kv('Snapshot', dateLabel(MO.generatedAt))
            + kv('Source', MO.space.mode || 'Satellite snapshot'));
        });
    }
    for (const l of MO.space?.launches || []) {
      add('more', 'Launches', l.name,
        [l.vehicle, l.provider, l.pad, l.location, l.country, l.australia ? 'Australian launch site' : '']
          .filter(Boolean).join(' · '),
        l.source || 'RocketLaunch.Live',
        l.net ? `NET ${dateLabel(l.net)}` : (l.dateText || 'date not published'),
        `${l.vehicle || ''} ${l.provider || ''} ${l.location || ''} ${l.country || ''}`,
        () => {
          switchTab('more'); focusPanel('#mo-launches');
          dossier(`<h3>${esc(l.name)}</h3><div class="muted">Upcoming launch</div>`
            + kv('Vehicle', l.vehicle || 'not published') + kv('Provider', l.provider || 'not published')
            + kv('Pad', [l.pad, l.location, l.country].filter(Boolean).join(', ') || 'not published')
            + kv('NET, no earlier than', l.net ? dateLabel(l.net) : (l.dateText || 'date not published'))
            + kv('Source', l.source || 'RocketLaunch.Live')
            + `<p class="small muted">${esc(l.note || 'Scheduled launch window as published, dates slip often.')}</p>`);
        });
    }
    addSignals('more', 'Biosecurity signals', [
      ...(MO.bio?.signals || []).map((item) => ({ item, panel: '#mo-bio-signals', prepare: () => {
        resetCategory('data-mo-bio', 'all', (v) => { moBio = v; });
        $('#mo-bio-search').value = item.title; renderMoBio();
      } })),
      ...(MO.bio?.official || []).map((item) => ({ item, panel: '#mo-bio-official' })),
    ], 'Biosecurity signal');
    for (const r of MO.bio?.ports || []) {
      add('more', 'Ports and chokepoints', r.name,
        `Australian port · ${r.portcalls} port calls a day (${pctText(r.portcallsChangePct)})`,
        'IMF PortWatch', MO.bio.portsLatest ? `data to ${dateLabel(MO.bio.portsLatest)}` : 'date not published',
        'port calls container import export',
        () => {
          switchTab('more'); focusPanel('#mo-ports');
          dossier(`<h3>${esc(r.name)}</h3><div class="muted">Australian port activity</div>`
            + kv('Port calls', `${r.portcalls} a day, ${pctText(r.portcallsChangePct)}`)
            + kv('Container calls', `${r.portcalls_container} a day, ${pctText(r.portcalls_containerChangePct)}`)
            + kv('Import volume', `${fmt(Math.round(r.import))}, ${pctText(r.importChangePct)}`)
            + kv('Export volume', `${fmt(Math.round(r.export))}, ${pctText(r.exportChangePct)}`)
            + kv('Data to', dateLabel(MO.bio.portsLatest)) + kv('Source', 'IMF PortWatch')
            + '<p class="small muted">Daily AIS aggregates, last 7 days against the prior 28 day average. Volume is shown in the units PortWatch publishes.</p>');
        });
    }
    for (const r of MO.bio?.chokepoints || []) {
      add('more', 'Ports and chokepoints', r.name,
        `maritime chokepoint · ${r.n_total} transits a day (${pctText(r.n_totalChangePct)})`,
        'IMF PortWatch', MO.bio.chokepointsLatest ? `data to ${dateLabel(MO.bio.chokepointsLatest)}` : 'date not published',
        'chokepoint transits tanker container strait canal',
        () => {
          switchTab('more'); focusPanel('#mo-chokepoints');
          dossier(`<h3>${esc(r.name)}</h3><div class="muted">Maritime chokepoint</div>`
            + kv('Transits', `${r.n_total} a day, ${pctText(r.n_totalChangePct)}`)
            + kv('Tankers', `${r.n_tanker} a day, ${pctText(r.n_tankerChangePct)}`)
            + kv('Container ships', `${r.n_container} a day, ${pctText(r.n_containerChangePct)}`)
            + kv('Data to', dateLabel(MO.bio.chokepointsLatest)) + kv('Source', 'IMF PortWatch'));
        });
    }
  }
  return out;
}

function snapshotStatusText() {
  const parts = [];
  for (const key of ['overview', 'external', 'cyber', 'more']) {
    const state = snapshotState[key];
    if (state === 'loading') parts.push(`${SNAPSHOT_LABEL[key]} loading`);
    else if (state === 'error') parts.push(`${SNAPSHOT_LABEL[key]} unavailable`);
    else if (state === 'idle') parts.push(`${SNAPSHOT_LABEL[key]} not loaded yet`);
  }
  return parts;
}
function ensureSnapshots() {
  if (snapshotState.external === 'idle') loadExternal();
  if (snapshotState.cyber === 'idle') loadCyber();
  if (snapshotState.more === 'idle') loadMore();
}
function closeCommandSearch() {
  commandOpen = false;
  $('#command-results').hidden = true;
  $('#search').setAttribute('aria-expanded', 'false');
  $('#search').removeAttribute('aria-activedescendant');
}
function refreshCommandSearch() {
  if (commandOpen) renderCommandSearch();
}
function renderCommandSearch() {
  const input = $('#search');
  const box = $('#command-results');
  const raw = input.value || '';
  const query = normText(raw);
  const tokens = query ? query.split(' ') : [];
  const index = buildCommandIndex();
  const pending = snapshotStatusText();
  const hasError = Object.values(snapshotState).includes('error');
  const statusBits = pending.length
    ? pending.join(' · ')
    : 'All four snapshots loaded';
  let html = '';

  if (tokens.length === 0 || (tokens.length === 1 && tokens[0].length < 2)) {
    commandVisible = [];
    const counts = {};
    for (const r of index) counts[r.tab] = (counts[r.tab] || 0) + 1;
    html = `<div class="command-status"><span><b>Search everything</b> across incidents, warnings, countries, cables, cyber, scams, satellites and biosecurity. Arrow keys move, Enter opens, Esc closes.</span>`
      + `<span class="spacer"></span><span>${esc(statusBits)}</span>`
      + (hasError ? '<button type="button" data-command-retry>Retry unavailable</button>' : '')
      + '</div><div class="command-coverage">'
      + ['overview', 'external', 'cyber', 'more'].map((key) => {
        const state = snapshotState[key];
        const stateText = state === 'loaded' ? 'loaded'
          : state === 'loading' ? 'loading, results will update'
          : state === 'error' ? 'unavailable, not searched'
          : 'not loaded yet';
        return `<div class="row"><b>${SNAPSHOT_LABEL[key]}</b><span>${fmt(counts[key] || 0)} indexed items · ${stateText}</span></div>`;
      }).join('')
      + '<p class="muted small">Search runs in your browser over the snapshots already fetched for each tab. Nothing is searched on a server, and a tab that has not loaded is never shown as empty.</p></div>';
  } else {
    const matched = [];
    for (const r of index) {
      if (!tokens.every((t) => r.hay.includes(t))) continue;
      let score = 0;
      if (r.titleNorm === query) score += 100;
      else if (r.titleNorm.startsWith(query)) score += 60;
      else if (r.titleNorm.includes(query)) score += 40;
      for (const t of tokens) {
        if (r.titleNorm.includes(t)) score += 12;
        else if (r.hay.includes(t)) score += 4;
      }
      matched.push({ ...r, score });
    }
    const byGroup = new Map();
    for (const r of matched) {
      if (!byGroup.has(r.group)) byGroup.set(r.group, []);
      byGroup.get(r.group).push(r);
    }
    const visibleCount = [...byGroup.values()].reduce((a, rows) => a + Math.min(6, rows.length), 0);
    if (commandActive >= visibleCount) commandActive = Math.max(0, visibleCount - 1);
    commandVisible = [];
    let groupsHtml = '';
    for (const group of COMMAND_GROUP_ORDER) {
      const rows = byGroup.get(group);
      if (!rows || !rows.length) continue;
      rows.sort((a, b) => b.score - a.score || a.title.localeCompare(b.title));
      const shown = rows.slice(0, 6);
      groupsHtml += `<div class="command-group-head"><span>${esc(group)}</span>`
        + `<span class="n">${rows.length} match${rows.length === 1 ? '' : 'es'}${rows.length > shown.length ? `, showing ${shown.length}` : ''}</span></div>`
        + shown.map((r) => {
          const idx = commandVisible.length;
          commandVisible.push(r);
          return `<button type="button" class="command-result${idx === commandActive ? ' active' : ''}"`
            + ` id="command-result-${idx}" role="option" aria-selected="${idx === commandActive}" data-command-result="${idx}">`
            + `<div class="t">${esc(r.title)}</div>`
            + `<div class="meta">${r.detail ? `${esc(r.detail)}<br>` : ''}`
            + `<span class="src-date">${esc(r.source)} · ${esc(r.date)}</span></div></button>`;
        }).join('');
    }
    html = `<div class="command-status"><span><b>${fmt(matched.length)} result${matched.length === 1 ? '' : 's'}</b>`
      + ` in ${fmt(byGroup.size)} group${byGroup.size === 1 ? '' : 's'} · ${fmt(index.length)} indexed items searched</span>`
      + `<span class="spacer"></span><span>${esc(statusBits)}</span>`
      + (hasError ? '<button type="button" data-command-retry>Retry unavailable</button>' : '')
      + '</div>'
      + (matched.length ? groupsHtml
        : `<div class="command-empty">No matches for “${esc(raw.trim())}” in the loaded snapshots.`
          + (pending.length ? ` Still to come: ${esc(pending.join(' · '))}.` : '')
          + ' Try a place, country, cable, vendor, CVE, organisation or satellite name.</div>');
  }

  box.innerHTML = html;
  box.hidden = false;
  input.setAttribute('aria-expanded', 'true');
  if (commandVisible.length) input.setAttribute('aria-activedescendant', `command-result-${commandActive}`);
  else input.removeAttribute('aria-activedescendant');
  box.querySelectorAll('[data-command-result]').forEach((el) => {
    const idx = Number(el.dataset.commandResult);
    el.addEventListener('click', () => openCommandResult(idx));
    el.addEventListener('mouseenter', () => setCommandActive(idx, false));
  });
  box.querySelectorAll('[data-command-retry]').forEach((el) =>
    el.addEventListener('click', () => {
      for (const key of Object.keys(snapshotState)) {
        if (snapshotState[key] === 'error') snapshotState[key] = 'idle';
      }
      if (snapshotState.overview === 'idle') load();
      ensureSnapshots();
      renderCommandSearch();
      input.focus();
    }));
}
function setCommandActive(idx, scroll) {
  if (!commandVisible.length) return;
  commandActive = Math.max(0, Math.min(idx, commandVisible.length - 1));
  document.querySelectorAll('[data-command-result]').forEach((el) => {
    const on = Number(el.dataset.commandResult) === commandActive;
    el.classList.toggle('active', on);
    el.setAttribute('aria-selected', String(on));
    if (on && scroll && el.scrollIntoView) el.scrollIntoView({ block: 'nearest' });
  });
  $('#search').setAttribute('aria-activedescendant', `command-result-${commandActive}`);
}
function openCommandResult(idx) {
  const r = commandVisible[idx];
  if (!r) return;
  closeCommandSearch();
  $('#search').blur();
  r.action();
}
function openCommandSearch() {
  commandOpen = true;
  ensureSnapshots();
  renderCommandSearch();
}

/* ---------- boot ---------- */
async function load() {
  if (snapshotState.overview !== 'loaded') snapshotState.overview = 'loading';
  try {
    const res = await fetch('/api/data');
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    DATA = await res.json();
    snapshotState.overview = 'loaded';
  } catch (err) {
    snapshotState.overview = 'error';
    $('#ticker').innerHTML = `<span>Live data endpoint unavailable (${esc(err.message)}). Panels will populate when /api/data responds.</span>`;
    DATA = { generatedAt: new Date().toISOString(), incidents: [], warnings: [], extents: [], quakes: [], hotspots: { total24h: 0, points: [] }, weather: [], news: [], health: [] };
  }
  DATA.warnings = DATA.warnings || []; DATA.extents = DATA.extents || [];
  const sig = stateSignals();
  renderKpis(sig); renderIndex(sig); renderAlerts(sig); renderBrief(sig);
  renderWarnings(); renderFeed(); renderChart(sig); renderHealth(); renderCascade();
  renderLogistics(); renderSar(); renderNarrative(); drawLayers();
  $('#updated').textContent = `Snapshot ${new Date(DATA.generatedAt).toLocaleString('en-AU')} · refreshes every 30 min.`;
  refreshCommandSearch();
  checkWatchlist();
}

function switchTab(name) {
  document.querySelectorAll('[data-top-tab]').forEach((x) =>
    x.classList.toggle('active', x.dataset.topTab === name));
  for (const n of ['overview', 'external', 'cyber', 'more'])
    document.querySelector(`#tab-${n}`).hidden = n !== name;
  if (name === 'overview' && map) setTimeout(() => { map.invalidateSize(); if (DATA) renderChart(stateSignals()); }, 50);
  if (name === 'external') loadExternal();
  if (name === 'cyber') loadCyber();
  if (name === 'more') loadMore();
}
document.querySelectorAll('[data-top-tab]').forEach((b) =>
  b.addEventListener('click', () => switchTab(b.dataset.topTab)));
document.querySelectorAll('[data-view]').forEach((b) => b.addEventListener('click', () => {
  view = b.dataset.view;
  document.querySelectorAll('[data-view]').forEach((x) => x.classList.toggle('active', x === b));
  drawLayers(); if (view !== 'graph' && map) setTimeout(() => map.invalidateSize(), 50);
}));
document.querySelectorAll('[data-tab]').forEach((b) => b.addEventListener('click', () => {
  feedTab = b.dataset.tab;
  document.querySelectorAll('[data-tab]').forEach((x) => x.classList.toggle('active', x === b));
  renderFeed();
}));
$('#search').addEventListener('focus', openCommandSearch);
$('#search').addEventListener('input', () => {
  commandActive = 0;
  if (!commandOpen) { commandOpen = true; ensureSnapshots(); }
  renderFeed();
  renderCommandSearch();
});
$('#search').addEventListener('keydown', (ev) => {
  if (ev.key === 'ArrowDown' || ev.key === 'ArrowUp') {
    ev.preventDefault();
    if (!commandOpen) { openCommandSearch(); return; }
    setCommandActive(commandActive + (ev.key === 'ArrowDown' ? 1 : -1), true);
  } else if (ev.key === 'Enter') {
    if (commandOpen && commandVisible.length) {
      ev.preventDefault();
      openCommandResult(commandActive);
    }
  } else if (ev.key === 'Escape') {
    if (commandOpen) { ev.preventDefault(); closeCommandSearch(); }
    else if ($('#search').value) {
      $('#search').value = ''; commandActive = 0; renderFeed();
    }
  }
});
document.addEventListener('click', (ev) => {
  if (commandOpen && !ev.target.closest('#command')) closeCommandSearch();
});
document.addEventListener('keydown', (ev) => {
  if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === 'k') {
    ev.preventDefault();
    const input = $('#search');
    input.focus(); input.select();
    openCommandSearch();
  } else if (ev.key === 'Escape' && !$('#dossier').hidden
    && document.activeElement !== $('#search')) {
    $('#dossier').hidden = true;
  }
});
$('#reset-view').addEventListener('click', () => { if (map) map.setView([-27.5, 134], 4); });
$('#dossier-close').addEventListener('click', () => { $('#dossier').hidden = true; });
setInterval(() => { $('#clock').textContent = new Date().toLocaleString('en-AU', { weekday: 'short', hour: '2-digit', minute: '2-digit', second: '2-digit' }); }, 1000);
window.addEventListener('resize', () => { if (DATA) { renderChart(stateSignals()); if (view === 'graph') drawGraph(); } });

initMap();
renderWatchlist();
load();
if (watchList.countries.length) loadExternal();
if (watchList.sectors.length) loadCyber();
setInterval(load, 30 * 60 * 1000);
