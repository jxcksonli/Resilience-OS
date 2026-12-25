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

const GAPS = [
  ['QLD incidents', 'No usable public endpoint connected'],
  ['WA incidents', 'No usable public endpoint connected'],
  ['SA incidents', 'No usable public endpoint connected'],
  ['TAS incidents', 'No usable public endpoint connected'],
  ['NT incidents', 'No usable public endpoint connected'],
  ['ACT incidents', 'No usable public endpoint connected'],
  ['BOM warnings (direct)', 'No usable public endpoint connected'],
  ['Digital Atlas fire extents', 'Endpoint not verified for this build'],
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
  const [nsw, vic, quakes, hotspots, weather, news] = results;
  return {
    generatedAt: new Date().toISOString(),
    incidents: [...(nsw || []), ...(vic || [])],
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
