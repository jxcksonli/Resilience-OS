// Resilience OS — live data aggregator (Vercel serverless function).
// Fetches public Australian feeds server-side, normalises them into one
// snapshot, and reports feed health honestly. Never fabricates data:
// a failed feed returns an empty list plus an error entry.

const PLACES = [
  ['Sydney', 'NSW', -33.87, 151.21], ['Melbourne', 'VIC', -37.81, 144.96],
  ['Brisbane', 'QLD', -27.47, 153.03], ['Perth', 'WA', -31.95, 115.86],
  ['Adelaide', 'SA', -34.93, 138.6], ['Hobart', 'TAS', -42.88, 147.33],
  ['Darwin', 'NT', -12.46, 130.84], ['Canberra', 'ACT', -35.28, 149.13],
  ['Newcastle', 'NSW', -32.93, 151.77], ['Wollongong', 'NSW', -34.42, 150.89],
  ['Geelong', 'VIC', -38.15, 144.36], ['Gold Coast', 'QLD', -28.02, 153.4],
  ['Sunshine Coast', 'QLD', -26.65, 153.07], ['Townsville', 'QLD', -19.26, 146.77],
  ['Cairns', 'QLD', -16.92, 145.77], ['Toowoomba', 'QLD', -27.56, 151.95],
  ['Ballarat', 'VIC', -37.56, 143.85], ['Bendigo', 'VIC', -36.76, 144.28],
  ['Launceston', 'TAS', -41.44, 147.14], ['Alice Springs', 'NT', -23.8, 133.87],
  ['Broome', 'WA', -17.96, 122.24], ['Geraldton', 'WA', -28.78, 114.6],
  ['Port Hedland', 'WA', -20.31, 118.58], ['Whyalla', 'SA', -33.03, 137.58],
];

// Feeds that genuinely cannot be connected without credentials/permission.
// Notes state the exact blocker so it is visible in Feed Health.
const GAPS = [
  ['WA incidents', 'Requires registered SLIP account + Esri token (DFES restricted group) — not connected'],
  ['TAS incidents', 'TasALERT data feeds require written permission from TasALERT — not connected'],
  ['NT incidents', 'No official public endpoint or reuse licence published by NT PFES — not connected'],
];

async function fetchWithTimeout(url, ms = 12000) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), ms);
  try {
    const res = await fetch(url, {
      signal: ctrl.signal,
      headers: { 'User-Agent': 'ResilienceOS/1.0 (+public demo)', Accept: 'application/json, text/xml, */*' },
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return res;
  } finally { clearTimeout(t); }
}

function firstPoint(geom) {
  if (!geom) return null;
  if (geom.type === 'Point') return geom.coordinates;
  if (geom.type === 'GeometryCollection') {
    for (const g of geom.geometries || []) { const p = firstPoint(g); if (p) return p; }
  }
  if (geom.coordinates) {
    let c = geom.coordinates;
    while (Array.isArray(c[0])) c = c[0];
    if (typeof c[0] === 'number') return c;
  }
  return null;
}

function stripHtml(s) {
  return String(s || '').replace(/<[^>]*>/g, ' ').replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
}

function severityFromText(text) {
  const t = String(text || '').toLowerCase();
  if (/emergency warning|evacuat|catastrophic|extreme/.test(t)) return 'emergency';
  if (/watch and act|severe|major/.test(t)) return 'warning';
  if (/advice|minor|moderate/.test(t)) return 'advice';
  return 'info';
}

async function nswRfs() {
  const res = await fetchWithTimeout('https://www.rfs.nsw.gov.au/feeds/majorIncidents.json');
  const data = await res.json();
  return (data.features || []).map((f) => {
    const p = f.properties || {};
    const pt = firstPoint(f.geometry);
    const desc = stripHtml(p.description);
    const type = (desc.match(/TYPE:\s*([^<]+?)(?:\s+FIRE:|\s+SIZE:|$)/i) || [])[1] || 'Incident';
    const size = (desc.match(/SIZE:\s*([\d,.]+)\s*ha/i) || [])[1];
    return {
      id: `nsw-${p.guid || p.title}`, source: 'NSW RFS', state: 'NSW',
      title: p.title || 'NSW incident', category: type.trim(),
      severity: severityFromText(p.category), alert: p.category || '',
      lat: pt ? pt[1] : null, lon: pt ? pt[0] : null,
      updated: p.pubDate || null, detail: desc.slice(0, 400),
      sizeHa: size ? Number(size.replace(/,/g, '')) : null, url: p.link || null,
    };
  }).filter((i) => i.lat != null);
}

async function vicEmergency() {
  const res = await fetchWithTimeout('https://emergency.vic.gov.au/public/osom-geojson.json');
  const data = await res.json();
  return (data.features || []).map((f) => {
    const p = f.properties || {};
    const pt = firstPoint(f.geometry);
    const cap = p.cap || {};
    return {
      id: `vic-${p.id || p.sourceId}`, source: 'VicEmergency', state: 'VIC',
      title: [p.category1, p.location].filter(Boolean).join(' — ') || p.name || 'VIC event',
      category: cap.event || p.category2 || p.feedType || 'Event',
      severity: severityFromText(`${p.category1} ${cap.severity}`),
      alert: p.category1 || '', lat: pt ? pt[1] : null, lon: pt ? pt[0] : null,
      updated: p.updated || p.created || null,
      detail: stripHtml(p.webBody).slice(0, 400), sizeHa: null, url: null,
    };
  }).filter((i) => i.lat != null && Math.abs(i.lat) > 1);
}

async function qldIncidents() {
  // Queensland Fire Department current bushfire incidents (data.qld.gov.au, CC BY 4.0).
  const res = await fetchWithTimeout('https://publiccontent-gis-psba-qld-gov-au.s3.amazonaws.com/content/Feeds/BushfireCurrentIncidents/bushfireAlert.json');
  const data = await res.json();
  return (data.features || []).map((f) => {
    const p = f.properties || {};
    return {
      id: `qld-${p.UniqueID || p.OBJECTID}`, source: 'QLD Fire Department', state: 'QLD',
      title: p.WarningTitle || p.Locality || 'QLD incident',
      category: p.Incident_Type || p.GroupedType || p.EventType || 'Fire',
      severity: severityFromText(`${p.WarningLevel} ${p.CallToAction}`),
      alert: p.WarningLevel || '', lat: p.Latitude ?? null, lon: p.Longitude ?? null,
      updated: p.PublishDateLocal_ISO || p.ItemDateTimeLocal_ISO || null,
      detail: stripHtml(p.WarningText || p.Header).slice(0, 400),
      sizeHa: null, url: 'https://www.fire.qld.gov.au/Current-Incidents',
    };
  }).filter((i) => i.lat != null && i.lon != null);
}

async function saIncidents() {
  // SA CFS/MFS current incidents JSON (data.eso.sa.gov.au, public feed).
  const res = await fetchWithTimeout('https://data.eso.sa.gov.au/feeds/prod/cfs_current_incidents.json');
  const data = await res.json();
  return (Array.isArray(data) ? data : []).map((i) => {
    const c = i.location?.coordinates || {};
    const messages = (i.messages || []).map((m) => m.category || m.title).filter(Boolean);
    return {
      id: `sa-${i.id}`, source: `SA ${i.agency || 'CFS'}`, state: 'SA',
      title: `${i.incident?.type || 'Incident'} — ${i.location?.name || 'SA'}`,
      category: i.incident?.type || 'Incident',
      severity: severityFromText(messages.join(' ')),
      alert: messages[0] || i.incident?.status || '',
      lat: c.lat != null ? Number(c.lat) : null, lon: c.lon != null ? Number(c.lon) : null,
      updated: i.reported ? `${i.reported.date} ${i.reported.time} ${i.reported.tz || ''}`.trim() : null,
      detail: [i.incident?.status, i.incident?.level, i.location?.fbd,
        i.resources ? `${i.resources.ground || 0} ground / ${i.resources.aircraft || 0} aircraft` : '']
        .filter(Boolean).join(' · ').slice(0, 400),
      sizeHa: null, url: 'https://www.cfs.sa.gov.au/warnings-restrictions/warnings/incidents-warnings/',
    };
  }).filter((i) => i.lat != null && i.lon != null);
}

async function actIncidents() {
  // ACT ESA current incidents GeoRSS (CC BY 4.0). Ambulance responses are
  // excluded — this surface tracks hazards, not medical callouts.
  const res = await fetchWithTimeout('https://www.esa.act.gov.au/feeds/currentincidents.xml');
  const xml = await res.text();
  const items = [];
  for (const b of xml.split(/<item[\s>]/).slice(1)) {
    const pick = (tag) => {
      const m = b.match(new RegExp(`<${tag}[^>]*>(?:<!\\[CDATA\\[)?([\\s\\S]*?)(?:\\]\\]>)?</${tag}>`));
      return m ? stripHtml(m[1]) : '';
    };
    const pt = b.match(/<georss:point[^>]*>\s*(-?[\d.]+)\s+(-?[\d.]+)\s*<\/georss:point>/);
    const type = pick('type');
    if (!pt || /ambulance/i.test(type)) continue;
    items.push({
      id: `act-${pick('guid') || pick('title')}`, source: 'ACT ESA', state: 'ACT',
      title: pick('title') || 'ACT incident', category: type || 'Incident',
      severity: severityFromText(pick('title')), alert: pick('controlStatus'),
      lat: Number(pt[1]), lon: Number(pt[2]), updated: pick('pubDate') || null,
      detail: pick('description').slice(0, 400), sizeHa: null,
      url: 'https://esa.act.gov.au/',
    });
  }
  return items;
}

async function bomWarnings() {
  // Bureau of Meteorology public state warning RSS feeds (no key required).
  // NSW feed also covers ACT. Warnings have no point location, so they are
  // returned as warnings, never plotted at a made-up coordinate.
  const feeds = [
    ['NSW', 'IDZ00054.warnings_nsw'], ['VIC', 'IDZ00059.warnings_vic'],
    ['QLD', 'IDZ00056.warnings_qld'], ['WA', 'IDZ00060.warnings_wa'],
    ['SA', 'IDZ00057.warnings_sa'], ['TAS', 'IDZ00058.warnings_tas'],
    ['NT', 'IDZ00055.warnings_nt'],
  ];
  let ok = 0;
  const perState = await Promise.all(feeds.map(async ([state, product]) => {
    let xml;
    try {
      const res = await fetchWithTimeout(`https://www.bom.gov.au/fwo/${product}.xml`);
      xml = await res.text(); ok++;
    } catch { return []; }
    return parseRss(xml).map((w) => ({
      id: `bom-${state}-${w.link || w.title}`, source: 'Bureau of Meteorology', state,
      title: w.title, category: 'Weather warning',
      severity: severityFromText(w.title), alert: '',
      lat: null, lon: null, updated: w.published || null,
      detail: w.summary.slice(0, 400), sizeHa: null, url: w.link || null,
    }));
  }));
  if (!ok) throw new Error('All BOM state warning feeds failed');
  return perState.flat();
}

async function digitalAtlasExtents() {
  // Geoscience Australia Near Real-Time Bushfire Extents via Digital Atlas
  // (public ArcGIS FeatureServer, CC BY 4.0). Agency-mapped burnt-area
  // polygons >=5ha captured in the last 14 days, centroid per extent.
  const params = new URLSearchParams({
    where: "area_ha >= 5 AND capt_date >= CURRENT_TIMESTAMP - INTERVAL '14' DAY",
    outFields: 'fire_id,fire_name,fire_type,area_ha,state,agency,capt_date',
    returnGeometry: 'false', returnCentroid: 'true', f: 'json',
    resultRecordCount: '200', orderByFields: 'area_ha DESC',
  });
  const res = await fetchWithTimeout(
    `https://services-ap1.arcgis.com/ypkPEy1AmwPKGNNv/arcgis/rest/services/Near_Real_Time_Bushfire_Boundaries_view/FeatureServer/3/query?${params}`, 20000);
  const data = await res.json();
  if (data.error) throw new Error(data.error.message || 'ArcGIS error');
  return (data.features || []).map((f) => {
    const a = f.attributes || {};
    return {
      id: `extent-${a.fire_id}`, source: 'Digital Atlas fire extents', state: a.state || '',
      title: a.fire_name || 'Mapped fire extent', category: a.fire_type || 'Fire extent',
      severity: 'info', alert: '',
      lat: f.centroid ? f.centroid.y : null, lon: f.centroid ? f.centroid.x : null,
      updated: a.capt_date ? new Date(a.capt_date).toISOString() : null,
      detail: `${a.agency || ''} · mapped extent ${Math.round(a.area_ha || 0).toLocaleString('en-AU')} ha`.trim(),
      sizeHa: a.area_ha ?? null, url: 'https://digital.atlas.gov.au/',
    };
  }).filter((i) => i.lat != null && i.lon != null);
}

async function usgsQuakes() {
  const start = new Date(Date.now() - 30 * 864e5).toISOString().slice(0, 10);
  const url = 'https://earthquake.usgs.gov/fdsnws/event/1/query?format=geojson'
    + `&minlatitude=-45&maxlatitude=-9&minlongitude=112&maxlongitude=155&orderby=time&limit=100&starttime=${start}`;
  const res = await fetchWithTimeout(url);
  const data = await res.json();
  return (data.features || []).map((f) => ({
    id: `usgs-${f.id}`, source: 'USGS', title: f.properties.title,
    mag: f.properties.mag, place: f.properties.place,
    time: new Date(f.properties.time).toISOString(),
    lat: f.geometry.coordinates[1], lon: f.geometry.coordinates[0],
    depthKm: f.geometry.coordinates[2], url: f.properties.url,
    tsunami: !!f.properties.tsunami,
  }));
}

async function deaHotspots() {
  const since = new Date(Date.now() - 24 * 36e5).toISOString().replace(/\.\d+Z$/, 'Z');
  const params = new URLSearchParams({
    service: 'WFS', version: '2.0.0', request: 'GetFeature',
    typeNames: 'public:hotspots_three_days', outputFormat: 'application/json',
    count: '800', sortBy: 'power D', CQL_FILTER: `start_dt > '${since}'`,
  });
  const res = await fetchWithTimeout(`https://hotspots.dea.ga.gov.au/geoserver/public/ows?${params}`, 20000);
  const data = await res.json();
  const points = (data.features || []).map((f) => {
    const p = f.properties || {};
    return {
      lat: f.geometry.coordinates[1], lon: f.geometry.coordinates[0],
      power: p.power, confidence: p.confidence, state: (p.australian_state || '').trim(),
      satellite: p.satellite, time: p.start_dt,
    };
  });
  return { total24h: data.totalFeatures ?? points.length, points };
}

async function openMeteo() {
  const lats = PLACES.map((p) => p[2]).join(',');
  const lons = PLACES.map((p) => p[3]).join(',');
  const [wxRes, aqRes] = await Promise.all([
    fetchWithTimeout(`https://api.open-meteo.com/v1/forecast?latitude=${lats}&longitude=${lons}`
      + '&current=temperature_2m,relative_humidity_2m,wind_speed_10m,wind_gusts_10m,precipitation,weather_code&timezone=Australia%2FSydney'),
    fetchWithTimeout(`https://air-quality-api.open-meteo.com/v1/air-quality?latitude=${lats}&longitude=${lons}`
      + '&current=us_aqi,pm2_5&timezone=Australia%2FSydney'),
  ]);
  const wx = await wxRes.json();
  const aq = await aqRes.json();
  const wxArr = Array.isArray(wx) ? wx : [wx];
  const aqArr = Array.isArray(aq) ? aq : [aq];
  return PLACES.map(([name, state, lat, lon], i) => ({
    name, state, lat, lon,
    tempC: wxArr[i]?.current?.temperature_2m ?? null,
    humidity: wxArr[i]?.current?.relative_humidity_2m ?? null,
    windKmh: wxArr[i]?.current?.wind_speed_10m ?? null,
    gustKmh: wxArr[i]?.current?.wind_gusts_10m ?? null,
    precipMm: wxArr[i]?.current?.precipitation ?? null,
    aqi: aqArr[i]?.current?.us_aqi ?? null,
    pm25: aqArr[i]?.current?.pm2_5 ?? null,
    time: wxArr[i]?.current?.time ?? null,
  }));
}

function parseRss(xml) {
  const items = [];
  const blocks = xml.split(/<item[\s>]/).slice(1);
  for (const b of blocks.slice(0, 40)) {
    const pick = (tag) => {
      const m = b.match(new RegExp(`<${tag}[^>]*>(?:<!\\[CDATA\\[)?([\\s\\S]*?)(?:\\]\\]>)?</${tag}>`));
      return m ? stripHtml(m[1]) : '';
    };
    const title = pick('title');
    if (title) items.push({ title, link: pick('link'), published: pick('pubDate'), summary: pick('description').slice(0, 240) });
  }
  return items;
}

async function abcNews() {
  const res = await fetchWithTimeout('https://www.abc.net.au/news/feed/10719976/rss.xml');
  return parseRss(await res.text());
}

async function collect() {
  const jobs = [
    ['NSW RFS incidents', nswRfs], ['VicEmergency', vicEmergency],
    ['QLD Fire Department incidents', qldIncidents], ['SA CFS/MFS incidents', saIncidents],
    ['ACT ESA incidents', actIncidents], ['BOM warnings (RSS)', bomWarnings],
    ['Digital Atlas fire extents', digitalAtlasExtents],
    ['USGS earthquakes', usgsQuakes], ['DEA satellite hotspots', deaHotspots],
    ['Open-Meteo weather + air quality', openMeteo], ['ABC News', abcNews],
  ];
  const health = [];
  const results = await Promise.all(jobs.map(async ([name, fn]) => {
    const t0 = Date.now();
    try {
      const value = await fn();
      const count = Array.isArray(value) ? value.length : (value.total24h ?? value.points?.length ?? 0);
      health.push({ name, status: 'live', count, latencyMs: Date.now() - t0, checkedAt: new Date().toISOString() });
      return value;
    } catch (err) {
      health.push({ name, status: 'error', count: 0, latencyMs: Date.now() - t0, error: String(err.message || err), checkedAt: new Date().toISOString() });
      return null;
    }
  }));
  for (const [name, note] of GAPS) health.push({ name, status: 'gap', count: 0, note });
  const [nsw, vic, qld, sa, act, bom, extents, quakes, hotspots, weather, news] = results;
  return {
    generatedAt: new Date().toISOString(),
    incidents: [...(nsw || []), ...(vic || []), ...(qld || []), ...(sa || []), ...(act || [])],
    warnings: bom || [],
    extents: extents || [],
    quakes: quakes || [],
    hotspots: hotspots || { total24h: 0, points: [] },
    weather: weather || [],
    news: news || [],
    health,
  };
}

module.exports = async (req, res) => {
  try {
    const snapshot = await collect();
    res.setHeader('Cache-Control', 's-maxage=1800, stale-while-revalidate=600');
    res.setHeader('Content-Type', 'application/json');
    res.statusCode=200; res.end(JSON.stringify(snapshot));
  } catch (err) {
    res.statusCode=500; res.setHeader('Content-Type','application/json'); res.end(JSON.stringify({ error: String(err.message || err), generatedAt: new Date().toISOString() }));
  }
};
module.exports._collect = collect;
