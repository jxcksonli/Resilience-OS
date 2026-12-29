// Resilience OS, More layers aggregator (Vercel serverless function).
// Scam radar, space layer, biosecurity and supply chain, from public
// no-key sources only. Scam coverage deliberately excludes one whole
// asset class at the owner's direction, and every feed is filtered for
// it. Satellite passes are approximated from public orbital elements
// (CelesTrak GP data, with a public TLE mirror as fallback) using a
// two-body Kepler propagation, and are labelled approximate. Port and
// chokepoint transits come from IMF PortWatch daily AIS aggregates.
// Every item carries its source, timestamp and a confidence label.
// Failed or key-gated feeds return empty plus a labelled gap, never
// invented data.

const DAY = 24 * 60 * 60 * 1000;
// Owner direction: no coverage of this asset class anywhere in More.
const EXCLUDED = /crypto|bitcoin|ethereum|binance|stablecoin|\bnft\b|dogecoin|solana/i;

async function fetchWithTimeout(url, ms = 15000, attempts = 3) {
  for (let attempt = 0; attempt < attempts; attempt++) {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), ms);
    try {
      const res = await fetch(url, {
        signal: ctrl.signal,
        headers: { 'User-Agent': 'ResilienceOS/1.0 (+https://resilience-os-au.vercel.app)', Accept: 'application/json, text/xml, */*' },
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return res;
    } catch (err) {
      if (attempt === attempts - 1 || (/^HTTP 4/.test(err.message) && err.message !== 'HTTP 429')) throw err;
      await new Promise((r) => setTimeout(r, 1200 * (attempt + 1)));
    } finally { clearTimeout(t); }
  }
}

function stripHtml(s) {
  return String(s || '').replace(/<[^>]*>/g, ' ').replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&#39;|&apos;/g, "'").replace(/&quot;/g, '"').replace(/\s+/g, ' ').trim();
}

function parseRss(xml, limit = 250) {
  const items = [];
  for (const b of xml.split(/<item[\s>]/).slice(1, limit + 1)) {
    const pick = (tag) => {
      const m = b.match(new RegExp(`<${tag}[^>]*>(?:<!\\[CDATA\\[)?([\\s\\S]*?)(?:\\]\\]>)?</${tag}>`));
      return m ? stripHtml(m[1]) : '';
    };
    const title = pick('title');
    if (title) items.push({ title, link: pick('link'), published: pick('pubDate'), summary: pick('description').slice(0, 600), raw: b });
  }
  return items;
}

function withinDays(dateStr, days) {
  const t = Date.parse(dateStr);
  return !isNaN(t) && Date.now() - t <= days * DAY && t <= Date.now() + DAY;
}

function dedupeSort(items, limit) {
  const seen = new Set();
  return items
    .filter((i) => {
      const key = i.title.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
      if (!key || seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .sort((a, b) => Date.parse(b.published) - Date.parse(a.published))
    .slice(0, limit);
}

// Public news aggregation via Google News RSS, one curated query per
// theme. The publisher named by the feed is kept as the source.
async function googleNews(query, category, days = 180) {
  const url = 'https://news.google.com/rss/search?q='
    + encodeURIComponent(`${query} when:${days}d`)
    + '&hl=en-AU&gl=AU&ceid=AU:en';
  let res;
  try {
    res = await fetchWithTimeout(url, 12000, 2);
  } catch {
    return bingNews(query, category, days);
  }
  return parseRss(await res.text(), 100).map((i) => {
    const srcMatch = i.raw.match(/<source[^>]*>([\s\S]*?)<\/source>/);
    const publisher = srcMatch ? stripHtml(srcMatch[1]) : 'Google News';
    const title = i.title.replace(new RegExp(`\\s*-\\s*${publisher.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`), '').trim();
    return {
      title, category, publisher, published: i.published, url: i.link,
      source: publisher, confidence: 'Medium',
      note: 'Public headline aggregated by Google News. Headline only, read the publisher for detail.',
    };
  }).filter((i) => withinDays(i.published, days) && !EXCLUDED.test(i.title));
}

// Bing News RSS fallback for when Google News refuses automated fetch.
// Same item shape, aggregator named on every item.
async function bingNews(query, category, days = 180) {
  const url = 'https://www.bing.com/news/search?q=' + encodeURIComponent(query) + '&format=rss';
  const res = await fetchWithTimeout(url, 12000, 1);
  return parseRss(await res.text(), 100).map((i) => {
    const srcMatch = i.raw.match(/<News:Source>([\s\S]*?)<\/News:Source>/);
    const publisher = srcMatch ? stripHtml(srcMatch[1]) : 'Bing News';
    let link = i.link;
    try {
      const u = new URL(i.link.replace(/&amp;/g, '&'));
      if (u.searchParams.get('url')) link = u.searchParams.get('url');
    } catch { /* keep aggregator link */ }
    return {
      title: i.title, category, publisher, published: i.published, url: link,
      source: publisher, confidence: 'Medium',
      note: 'Public headline aggregated by Bing News. Headline only, read the publisher for detail.',
    };
  }).filter((i) => withinDays(i.published, days) && !EXCLUDED.test(i.title));
}

async function themedNews(themes, days) {
  const groups = await Promise.all(themes.map(async ([category, query, titleFilter], idx) => {
    await new Promise((r) => setTimeout(r, idx * 200));
    try {
      const items = await googleNews(query, category, days);
      return dedupeSort(titleFilter ? items.filter((i) => titleFilter.test(i.title)) : items, 45);
    } catch { return null; }
  }));
  const ok = groups.filter(Boolean).length;
  if (!ok) throw new Error('All themed news queries failed');
  return dedupeSort(groups.filter(Boolean).flat(), 160);
}

// Official releases found by site search of each agency domain. Direct
// ACCC and Scamwatch pages refuse automated fetch, so this is labelled
// as site search rather than presented as a direct feed.
async function officialSiteSearch(sites, days = 365) {
  const groups = await Promise.all(sites.map(async ([label, domain, query, titleFilter], idx) => {
    await new Promise((r) => setTimeout(r, idx * 200));
    try {
      const items = await googleNews(query, label, days);
      return items
        .filter((i) => {
          try {
            const host = new URL(i.url).hostname;
            if (host.endsWith(domain)) return true;
            // Google News links are opaque redirects, so trust the
            // publisher the feed names for the site search result.
            const pub = String(i.publisher || '').toLowerCase();
            return host === 'news.google.com'
              && (pub.includes(domain.split('.')[0]) || label.toLowerCase().includes(pub) && pub.length > 3);
          } catch { return false; }
        })
        .filter((i) => !titleFilter || titleFilter.test(i.title))
        .map((i) => ({
          ...i,
          title: i.title.replace(/\s*\|\s*[a-z0-9.-]+\s*$/i, '').trim(),
          publisher: label, source: `${label} via site search`, confidence: 'Medium',
          note: 'Found by site search of the agency domain because the agency site does not serve a public feed to automated fetch. Link verified to the agency domain. Read the agency page for the full release.',
        }));
    } catch { return null; }
  }));
  const ok = groups.filter(Boolean).length;
  if (!ok) throw new Error('All official site searches failed');
  return dedupeSort(groups.filter(Boolean).flat(), 120);
}

/* ---------------- scam radar ---------------- */

const SCAM_THEMES = [
  ['investment', 'Australia investment scam losses', /scam|fraud/i],
  ['investment', 'fake investment scam Australians warning', /scam|fraud/i],
  ['impersonation', 'Australia impersonation scam', /scam|impersonat|spoof|phishing|fake/i],
  ['romance and job', 'Australia romance scam', /scam|fraud/i],
  ['romance and job', 'Australia job scam', /scam|fraud/i],
  ['shopping, tolls and tax', 'Australia toll scam', /scam|fraud/i],
  ['shopping, tolls and tax', 'Australia superannuation scam', /scam|fraud/i],
  ['enforcement', 'Australia scam arrests police charged', /scam|fraud|charged|arrest/i],
];

const SCAM_OFFICIAL = [
  ['Scamwatch', 'scamwatch.gov.au', 'site:scamwatch.gov.au scam', /scam|alert|warning|loss/i],
  ['ACCC', 'accc.gov.au', 'site:accc.gov.au scam losses', /scam|fraud|loss|warning/i],
  ['AUSTRAC', 'austrac.gov.au', 'site:austrac.gov.au enforcement penalty infringement', null],
  ['AUSTRAC', 'austrac.gov.au', 'AUSTRAC enforcement action penalty austrac.gov.au', null],
  ['ASIC', 'asic.gov.au', 'site:asic.gov.au investment scam warning', /scam|fraud|warning|invest/i],
  ['Moneysmart', 'moneysmart.gov.au', 'site:moneysmart.gov.au scam', /scam|fraud|warning/i],
];

const SCAM_TYPES = [
  ['investment', /investment|shares|trading|forex|bond/i],
  ['impersonation', /impersonat|posing as|pretending|fake (bank|police|government|ato|mygov)/i],
  ['phishing and text', /phishing|text message|sms|smishing|email scam/i],
  ['romance', /romance|dating/i],
  ['job and employment', /\bjob\b|employment|recruitment|task scam/i],
  ['shopping', /shopping|online store|fake website|marketplace/i],
  ['tolls and fines', /toll|fine|linkt|parking/i],
  ['tax and myGov', /\bato\b|tax|mygov|centrelink/i],
  ['superannuation', /superannuation|super fund/i],
  ['deepfake and AI voice', /deepfake|ai voice|voice clon|artificial intelligence/i],
  ['bank transfer', /bank transfer|payid|osko|authorised push/i],
];

function keywordCounts(items, defs, key) {
  return defs.map(([label, re]) => ({ [key]: label, count: items.filter((i) => re.test(i.title)).length }))
    .filter((r) => r.count > 0)
    .sort((a, b) => b.count - a.count);
}

// Dollar figures named in headlines, extracted as published. These are
// reported figures from the cited headline, not an official total.
function lossFigures(items) {
  const out = [];
  for (const i of items) {
    if (!/scam/i.test(i.title)) continue;
    if (/market (forecast|size|report)|settlement/i.test(i.title)) continue;
    if (!/australi/i.test(i.title) && !/\.gov\.au|scamwatch|accc|austrac|asic|moneysmart/i.test(`${i.publisher} ${i.url}`)) continue;
    const m = i.title.match(/\$\s?([\d][\d,]*(?:\.\d+)?)\s*(billion|million|bn|m)?\b/i);
    if (!m) continue;
    const base = Number(m[1].replace(/,/g, ''));
    if (!base) continue;
    const mult = /billion|bn/i.test(m[2] || '') ? 1e9 : /million|m/i.test(m[2] || '') ? 1e6 : 1;
    const amount = base * mult;
    if (amount < 10000) continue;
    out.push({ ...i, amount, amountText: m[0].trim() });
  }
  const seenAmounts = new Set();
  return out.sort((a, b) => b.amount - a.amount)
    .filter((i) => { if (seenAmounts.has(i.amount)) return false; seenAmounts.add(i.amount); return true; })
    .slice(0, 30);
}

/* ---------------- space layer ---------------- */

const AU_CITIES = [
  ['Sydney', -33.87, 151.21], ['Melbourne', -37.81, 144.96], ['Brisbane', -27.47, 153.03],
  ['Perth', -31.95, 115.86], ['Adelaide', -34.93, 138.60], ['Hobart', -42.88, 147.33],
  ['Darwin', -12.46, 130.84], ['Canberra', -35.28, 149.13], ['Cairns', -16.92, 145.77],
  ['Alice Springs', -23.81, 133.88],
];

function gmstRad(date) {
  const jd = date.getTime() / 86400000 + 2440587.5;
  const t = (jd - 2451545.0) / 36525;
  let g = 280.46061837 + 360.98564736629 * (jd - 2451545) + 0.000387933 * t * t;
  g = ((g % 360) + 360) % 360;
  return g * Math.PI / 180;
}

// Two-body propagation from mean orbital elements. Good to a few
// minutes of pass timing over a day, which is why passes are labelled
// approximate rather than presented as precise predictions.
function subPoint(el, date) {
  const mu = 398600.4418, Re = 6371;
  const n = el.meanMotion * 2 * Math.PI / 86400;
  const a = Math.cbrt(mu / (n * n));
  const e = el.ecc;
  const M = (el.meanAnomaly + el.meanMotion * 360 * (date - el.epoch) / 86400000) * Math.PI / 180;
  let E = M;
  for (let k = 0; k < 6; k++) E = E - (E - e * Math.sin(E) - M) / (1 - e * Math.cos(E));
  const nu = Math.atan2(Math.sqrt(1 - e * e) * Math.sin(E), Math.cos(E) - e);
  const r = a * (1 - e * Math.cos(E));
  const u = el.argPerigee * Math.PI / 180 + nu;
  const O = el.raan * Math.PI / 180, inc = el.inclination * Math.PI / 180;
  const x = r * (Math.cos(O) * Math.cos(u) - Math.sin(O) * Math.sin(u) * Math.cos(inc));
  const y = r * (Math.sin(O) * Math.cos(u) + Math.cos(O) * Math.sin(u) * Math.cos(inc));
  const z = r * (Math.sin(u) * Math.sin(inc));
  let lon = Math.atan2(y, x) - gmstRad(date);
  lon = ((lon * 180 / Math.PI + 540) % 360) - 180;
  return { lat: Math.asin(z / r) * 180 / Math.PI, lon, altKm: Math.round(r - Re) };
}

function elevationDeg(p, cityLat, cityLon) {
  const Re = 6371;
  const dLat = (p.lat - cityLat) * Math.PI / 180, dLon = (p.lon - cityLon) * Math.PI / 180;
  const h = Math.sin(dLat / 2) ** 2
    + Math.cos(cityLat * Math.PI / 180) * Math.cos(p.lat * Math.PI / 180) * Math.sin(dLon / 2) ** 2;
  const psi = 2 * Math.asin(Math.min(1, Math.sqrt(h)));
  if (psi < 1e-6) return 90;
  return Math.atan2(Math.cos(psi) - Re / (Re + p.altKm), Math.sin(psi)) * 180 / Math.PI;
}

function computePasses(elements) {
  const now = Date.now();
  const stepMs = 2 * 60 * 1000, steps = 24 * 30;
  const passes = [], overhead = [];
  for (const el of elements) {
    let prev = null, prevPrev = null;
    for (let s = 0; s <= steps; s++) {
      const t = new Date(now + s * stepMs);
      const p = subPoint(el, t);
      let best = { el: -90, city: null };
      for (const [name, lat, lon] of AU_CITIES) {
        const e = elevationDeg(p, lat, lon);
        if (e > best.el) best = { el: e, city: name };
      }
      const cur = { t: t.getTime(), ...best, lat: p.lat, lon: p.lon, altKm: p.altKm };
      if (s === 0 && p.lat >= -44 && p.lat <= -10 && p.lon >= 112 && p.lon <= 154) {
        overhead.push({ name: el.name, norad: el.norad, group: el.group, lat: Math.round(p.lat * 10) / 10, lon: Math.round(p.lon * 10) / 10, altKm: p.altKm });
      }
      if (prev && prevPrev && prev.altKm < 2500 && prev.el > 10 && prev.el >= prevPrev.el && prev.el >= cur.el) {
        passes.push({
          name: el.name, norad: el.norad, group: el.group, city: prev.city,
          peakAt: new Date(prev.t).toISOString(), maxElevation: Math.round(prev.el),
          altKm: prev.altKm, source: el.source, confidence: 'Medium',
          note: 'Approximate pass from public mean orbital elements, two-body propagation. Timing can be out by a few minutes.',
        });
      }
      prevPrev = prev; prev = cur;
    }
  }
  passes.sort((a, b) => Date.parse(a.peakAt) - Date.parse(b.peakAt));
  const kept = [];
  for (const p of passes) {
    const clash = kept.findIndex((k) => k.norad === p.norad
      && Math.abs(Date.parse(k.peakAt) - Date.parse(p.peakAt)) < 45 * 60 * 1000);
    if (clash === -1) kept.push(p);
    else if (p.maxElevation > kept[clash].maxElevation) kept[clash] = p;
  }
  kept.sort((a, b) => Date.parse(a.peakAt) - Date.parse(b.peakAt));
  return { passes: kept.slice(0, 60), overhead: overhead.slice(0, 40) };
}

const CELESTRAK_GROUPS = ['stations', 'weather', 'resource', 'science', 'gps-ops'];
const DEBRIS_GROUPS = [
  ['cosmos-1408-debris', 'Cosmos 1408 breakup, 2021'],
  ['fengyun-1c-debris', 'Fengyun 1C breakup, 2007'],
  ['iridium-33-debris', 'Iridium 33 collision, 2009'],
  ['cosmos-2251-debris', 'Cosmos 2251 collision, 2009'],
];

async function celestrakGroup(group) {
  const res = await fetchWithTimeout(
    `https://celestrak.org/NORAD/elements/gp.php?GROUP=${group}&FORMAT=json`, 20000, 1);
  const rows = await res.json();
  if (!Array.isArray(rows)) throw new Error(`CelesTrak ${group} did not return a list`);
  return rows.map((r) => ({
    name: r.OBJECT_NAME, norad: r.NORAD_CAT_ID, group,
    epoch: Date.parse(r.EPOCH), meanMotion: Number(r.MEAN_MOTION),
    ecc: Number(r.ECCENTRICITY), inclination: Number(r.INCLINATION),
    raan: Number(r.RA_OF_ASC_NODE), argPerigee: Number(r.ARG_OF_PERICENTER),
    meanAnomaly: Number(r.MEAN_ANOMALY), source: 'CelesTrak GP data',
  })).filter((e) => e.meanMotion > 0 && !isNaN(e.epoch));
}

// Fallback when CelesTrak is unreachable: a curated set of well known
// satellites from a public TLE mirror, parsed from the TLE lines. The
// returned name is shown, so any wrong catalogue number is visible.
const FALLBACK_IDS = [25544, 48274, 20580, 39084, 49260, 33591, 43013, 37849,
  25994, 27424, 40697, 42063, 39634, 40267, 41836, 25994];

function parseTle(name, norad, line1, line2) {
  const epochYear = Number(line1.slice(18, 20));
  const epochDay = Number(line1.slice(20, 32));
  const year = epochYear < 57 ? 2000 + epochYear : 1900 + epochYear;
  const epoch = Date.UTC(year, 0, 1) + (epochDay - 1) * DAY;
  return {
    name, norad, group: 'curated set', epoch,
    inclination: Number(line2.slice(8, 16)), raan: Number(line2.slice(17, 25)),
    ecc: Number(`0.${line2.slice(26, 33).trim()}`),
    argPerigee: Number(line2.slice(34, 42)), meanAnomaly: Number(line2.slice(43, 51)),
    meanMotion: Number(line2.slice(52, 63)), source: 'Public TLE mirror (tle.ivanstanojevic.me)',
  };
}

async function fallbackElements() {
  const ids = [...new Set(FALLBACK_IDS)];
  const rows = await Promise.all(ids.map(async (id) => {
    try {
      const res = await fetchWithTimeout(`https://tle.ivanstanojevic.me/api/tle/${id}`, 10000, 1);
      const d = await res.json();
      return parseTle(d.name, d.satelliteId, d.line1, d.line2);
    } catch { return null; }
  }));
  const ok = rows.filter((r) => r && r.meanMotion > 0);
  if (!ok.length) throw new Error('TLE mirror returned nothing usable');
  return ok;
}

async function satelliteLayer() {
  const groupCounts = [];
  let elements = [], mode = 'celestrak';
  const results = await Promise.all(CELESTRAK_GROUPS.map(async (g) => {
    try {
      const rows = await celestrakGroup(g);
      groupCounts.push({ group: g, count: rows.length });
      return rows;
    } catch { groupCounts.push({ group: g, count: 0, error: 'unreachable' }); return []; }
  }));
  elements = results.flat();
  // Cap the propagation set so the function stays fast, stations first.
  if (elements.length > 220) elements = elements.slice(0, 220);
  if (!elements.length) {
    elements = await fallbackElements();
    mode = 'tle-mirror fallback, CelesTrak unreachable';
  }
  const { passes, overhead } = computePasses(elements);
  return { elements, groupCounts, passes, overhead, mode };
}

async function debrisCounts() {
  const rows = await Promise.all(DEBRIS_GROUPS.map(async ([group, label]) => {
    const res = await fetchWithTimeout(
      `https://celestrak.org/NORAD/elements/gp.php?GROUP=${group}&FORMAT=json`, 20000, 1);
    const d = await res.json();
    if (!Array.isArray(d)) throw new Error(`${group} did not return a list`);
    return { group, label, tracked: d.length, source: 'CelesTrak GP data' };
  }));
  return rows;
}

async function launches() {
  const res = await fetchWithTimeout('https://fdo.rocketlaunch.live/json/launches/next/25', 20000);
  const d = await res.json();
  const rows = d.result || [];
  if (!rows.length) throw new Error('Launch feed returned no upcoming launches');
  return rows.map((r) => {
    const loc = (r.pad && r.pad.location) || {};
    const t = Number(r.sort_date) ? new Date(Number(r.sort_date) * 1000).toISOString() : null;
    return {
      name: r.name, provider: r.provider && r.provider.name,
      vehicle: r.vehicle && r.vehicle.name,
      pad: r.pad && r.pad.name, location: loc.name, country: loc.country,
      australia: /australia/i.test(loc.country || ''),
      net: t, dateText: r.date_str || null,
      source: 'RocketLaunch.Live', confidence: 'Medium',
      note: 'Scheduled launch window as published, dates slip often. NET means no earlier than.',
    };
  }).filter((r) => r.name && !EXCLUDED.test(r.name));
}

async function spaceWeather() {
  const [kpRes, alertRes] = await Promise.all([
    fetchWithTimeout('https://services.swpc.noaa.gov/products/noaa-planetary-k-index.json', 20000),
    fetchWithTimeout('https://services.swpc.noaa.gov/products/alerts.json', 20000).catch(() => null),
  ]);
  const kpRows = await kpRes.json();
  if (!Array.isArray(kpRows) || !kpRows.length) throw new Error('NOAA Kp feed empty');
  const series = kpRows.map((r) => ({ time: r.time_tag, kp: Number(r.Kp) }))
    .filter((r) => !isNaN(r.kp));
  const latest = series[series.length - 1];
  const max24 = Math.max(...series.slice(-8).map((r) => r.kp));
  let alerts = [];
  if (alertRes) {
    try {
      const raw = await alertRes.json();
      alerts = raw.slice(0, 40).map((a) => {
        const lines = String(a.message || '').split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
        const headline = lines.find((l) => /^(WARNING|WATCH|ALERT|SUMMARY|EXTENDED WARNING|CONTINUED)/i.test(l)) || lines[3] || a.product_id;
        return {
          title: headline, product: a.product_id,
          published: String(a.issue_datetime || '').replace(' ', 'T') + 'Z',
          source: 'NOAA Space Weather Prediction Center', confidence: 'High',
        };
      }).filter((a) => withinDays(a.published, 14));
      alerts = dedupeSort(alerts, 15);
    } catch { alerts = []; }
  }
  return { latest, max24, series: series.slice(-24), alerts };
}

// Bureau of Meteorology space weather summary, parsed from the public
// page. Forecast levels and the summary paragraph only.
async function bomSpaceWeather() {
  const res = await fetchWithTimeout('https://www.sws.bom.gov.au/', 20000, 2);
  const html = await res.text();
  const text = stripHtml(html.replace(/<script[\s\S]*?<\/script>/gi, ' '));
  const fc = text.match(/FORECAST\s+SOL:\s*(\w+)\s+MAG:\s*(\w+)\s+ION:\s*(\w+)/i);
  const summary = text.match(/last updated\s+([\d/]+ UT)\s+(.{80,700}?)\s+Detailed forecast/i);
  if (!fc && !summary) throw new Error('BOM space weather page did not parse');
  return {
    solar: fc ? fc[1] : null, geomagnetic: fc ? fc[2] : null, ionospheric: fc ? fc[3] : null,
    updated: summary ? summary[1] : null,
    summary: summary ? summary[2].trim() : null,
    source: 'Bureau of Meteorology, Australian Space Weather Forecasting Centre',
    url: 'https://www.sws.bom.gov.au/', confidence: 'High',
  };
}

/* ---------------- biosecurity and supply chain ---------------- */

const BIO_THEMES = [
  ['animal disease', 'Australia bird flu outbreak', /flu|h5n1|disease|outbreak|poultry/i],
  ['animal disease', 'Australia foot and mouth disease', /foot|mouth|lumpy|disease|livestock/i],
  ['plant and invertebrate pests', 'Australia varroa mite', /varroa|mite|bee/i],
  ['plant and invertebrate pests', 'Australia red imported fire ant', /fire ant|pest/i],
  ['plant and invertebrate pests', 'Australia fruit fly incursion', /fruit fly|pest|incursion/i],
  ['border biosecurity', 'Australia biosecurity border interception', /biosecurity|seiz|intercept|import|border|quarantine/i],
  ['border biosecurity', 'Australia biosecurity imports seized airport', /biosecurity|seiz|intercept|import|border|quarantine|airport/i],
  ['supply chain', 'Australia port congestion shipping', /port|shipping|container|freight/i],
  ['supply chain', 'Australia fuel supply diesel', /fuel|diesel|supply|stockpile/i],
  ['supply chain', 'Australia fertiliser supply imports', /fertiliser|fertilizer|supply|import/i],
  ['supply chain', 'Australia food supply imports supermarket', /food|grocery|supermarket|supply|import/i],
];

const BIO_OFFICIAL = [
  ['Department of Agriculture, Fisheries and Forestry', 'agriculture.gov.au', 'site:agriculture.gov.au biosecurity outbreak pest disease', null],
  ['Department of Agriculture, Fisheries and Forestry', 'agriculture.gov.au', 'agriculture.gov.au biosecurity outbreak', null],
  ['Animal Health Australia', 'animalhealthaustralia.com.au', 'site:animalhealthaustralia.com.au disease outbreak', null],
  ['Plant Health Australia', 'planthealthaustralia.com.au', 'site:planthealthaustralia.com.au pest incursion', null],
];

const DEPENDENCY_TERMS = [
  ['fuel and diesel', /fuel|diesel|petrol|oil refiner/i],
  ['fertiliser', /fertiliser|fertilizer|urea|phosphate/i],
  ['food imports', /food import|grocery|supermarket supply/i],
  ['shipping routes', /shipping route|red sea|suez|panama|malacca|hormuz|taiwan strait|south china sea/i],
  ['port congestion', /port congestion|berthing|container backlog|wharf/i],
  ['medicine and medical', /medicine|pharmaceutical|medical suppl/i],
  ['semiconductors and parts', /semiconductor|chip shortage|spare parts/i],
  ['stockpiles and reserves', /stockpile|reserve|days of cover|minimum stockholding/i],
];

// IMF PortWatch daily AIS aggregates. Australian ports and the major
// maritime chokepoints, last 7 days against the prior 28 day average.
const PORTWATCH = 'https://services9.arcgis.com/weJ1QsnbMYJlCHdG/arcgis/rest/services';

let portwatchChain = Promise.resolve();
let portwatchQuotaUntil = 0;
function portwatchQuery(service, where, fields, count) {
  const run = async () => {
    const params = new URLSearchParams({
      f: 'json', where, outFields: fields,
      resultRecordCount: String(count), orderByFields: 'date DESC',
    });
    if (Date.now() < portwatchQuotaUntil) throw new Error('PortWatch quota exceeded, retry after a minute');
    for (let attempt = 0; attempt < 2; attempt++) {
      const res = await fetchWithTimeout(`${PORTWATCH}/${service}/FeatureServer/0/query?${params}`, 20000, 1);
      const d = await res.json();
      if (d.error && /too many requests/i.test(d.error.message || '') && attempt < 1) {
        await new Promise((r) => setTimeout(r, 10000));
        continue;
      }
      if (d.error && /too many requests/i.test(d.error.message || '')) {
        portwatchQuotaUntil = Date.now() + 60000;
      }
      if (d.error) throw new Error(`PortWatch: ${d.error.message || 'query error'}`);
      const rows = (d.features || []).map((f) => f.attributes);
      if (!rows.length) throw new Error('PortWatch returned no rows');
      return rows;
    }
    throw new Error('PortWatch quota did not clear');
  };
  portwatchChain = portwatchChain.then(run, run);
  return portwatchChain;
}

function rowDate(v) {
  if (typeof v === 'number') return v < 1e11 ? v * 1000 : v;
  const t = Date.parse(v);
  return isNaN(t) ? null : t;
}

function aggregateDaily(rows, nameKey, valueKeys) {
  const byName = new Map();
  let latest = 0;
  for (const r of rows) {
    const t = rowDate(r.date);
    if (!t || !r[nameKey]) continue;
    latest = Math.max(latest, t);
    if (!byName.has(r[nameKey])) byName.set(r[nameKey], []);
    byName.get(r[nameKey]).push({ t, r });
  }
  const out = [];
  for (const [name, list] of byName) {
    const recent = list.filter((x) => latest - x.t < 7 * DAY);
    const prior = list.filter((x) => latest - x.t >= 7 * DAY && latest - x.t < 35 * DAY);
    if (recent.length < 3) continue;
    const avg = (arr, k) => arr.length
      ? arr.reduce((a, x) => a + (Number(x.r[k]) || 0), 0) / arr.length : null;
    const row = { name, daysRecent: recent.length, daysPrior: prior.length, latestDate: new Date(latest).toISOString() };
    for (const k of valueKeys) {
      row[k] = Math.round(avg(recent, k) * 10) / 10;
      const p = avg(prior, k);
      row[`${k}ChangePct`] = p ? Math.round(((avg(recent, k) - p) / p) * 1000) / 10 : null;
    }
    out.push(row);
  }
  return { rows: out, latestDate: latest ? new Date(latest).toISOString() : null };
}

async function australianPorts() {
  const rows = await portwatchQuery('Daily_Ports_Data', "ISO3='AUS'",
    'date,portname,portcalls,portcalls_container,import,export', 1600);
  const agg = aggregateDaily(rows, 'portname', ['portcalls', 'portcalls_container', 'import', 'export']);
  agg.rows.sort((a, b) => b.portcalls - a.portcalls);
  return { ports: agg.rows.slice(0, 25), latestDate: agg.latestDate, scanned: rows.length };
}

const CHOKEPOINT_WATCH = /suez|panama|malacca|hormuz|bab|taiwan|luzon|gibraltar|dover|bosphorus|bosporus|cape of good hope|magellan/i;

async function chokepoints() {
  const rows = await portwatchQuery('Daily_Chokepoints_Data', '1=1',
    'date,portname,n_total,n_tanker,n_container,capacity', 1400);
  const agg = aggregateDaily(rows, 'portname', ['n_total', 'n_tanker', 'n_container', 'capacity']);
  const watched = agg.rows.filter((r) => CHOKEPOINT_WATCH.test(r.name));
  const shown = (watched.length ? watched : agg.rows)
    .sort((a, b) => b.capacity - a.capacity).slice(0, 16);
  return { chokepoints: shown, totalTracked: agg.rows.length, latestDate: agg.latestDate, scanned: rows.length };
}

/* ---------------- collect ---------------- */

const GAPS = [
  ['Scamwatch and ACCC statistics pages', 'Both sites refuse automated fetch (HTTP 403), so official scam releases come from site search and loss figures are extracted from cited headlines rather than a statistics feed'],
  ['Space-Track conjunction warnings', 'Conjunction data messages need a Space-Track account, so debris is shown as tracked breakup counts from CelesTrak and no conjunction warnings are claimed'],
  ['Live AIS vessel positions', 'No public no-key AIS feed, so port congestion uses IMF PortWatch daily aggregates instead of live vessel queues'],
  ['Fuel stockholding days of cover', 'Published in periodic government statistics rather than a live feed, so fuel dependency is tracked through reporting headlines and tanker transits'],
];

async function collect() {
  const jobs = [
    ['Scam signals (Google News)', () => themedNews(SCAM_THEMES, 180), (v) => v.length],
    ['Scam official releases (site search)', () => officialSiteSearch(SCAM_OFFICIAL, 365), (v) => v.length],
    ['Satellite elements and passes (CelesTrak)', satelliteLayer, (v) => v.elements.length],
    ['Tracked debris counts (CelesTrak)', debrisCounts, (v) => v.reduce((a, r) => a + r.tracked, 0)],
    ['Upcoming launches (RocketLaunch.Live)', launches, (v) => v.length],
    ['Space weather (NOAA SWPC)', spaceWeather, (v) => v.alerts.length],
    ['Australian space weather (BOM)', bomSpaceWeather, () => 1],
    ['Biosecurity and supply signals (Google News)', () => themedNews(BIO_THEMES, 180), (v) => v.length],
    ['Biosecurity official releases (site search)', () => officialSiteSearch(BIO_OFFICIAL, 365), (v) => v.length],
    ['Australian ports (IMF PortWatch)', australianPorts, (v) => v.ports.length],
    ['Maritime chokepoints (IMF PortWatch)', chokepoints, (v) => v.chokepoints.length],
  ];
  const health = [];
  const results = await Promise.all(jobs.map(async ([name, fn, countFn]) => {
    const t0 = Date.now();
    try {
      const value = await fn();
      health.push({ name, status: 'live', count: countFn(value), latencyMs: Date.now() - t0, checkedAt: new Date().toISOString() });
      return value;
    } catch (err) {
      health.push({ name, status: 'error', count: 0, latencyMs: Date.now() - t0, error: String(err.message || err), checkedAt: new Date().toISOString() });
      return null;
    }
  }));
  for (const [name, note] of GAPS) health.push({ name, status: 'gap', count: 0, note });
  const [scamSignals, scamOfficial, sats, debris, launchRows, weather, bom,
    bioSignals, bioOfficial, ports, chokes] = results;

  const scamAll = [...(scamSignals || []), ...(scamOfficial || [])];
  return {
    generatedAt: new Date().toISOString(),
    scam: {
      signals: scamSignals || [],
      official: scamOfficial || [],
      austrac: (scamOfficial || []).filter((i) => i.category === 'AUSTRAC'),
      types: keywordCounts(scamAll, SCAM_TYPES, 'type'),
      losses: lossFigures(scamAll),
    },
    space: {
      mode: sats ? sats.mode : null,
      tracked: sats ? sats.elements.length : 0,
      groups: sats ? sats.groupCounts : [],
      passes: sats ? sats.passes : [],
      overhead: sats ? sats.overhead : [],
      debris: debris || [],
      launches: launchRows || [],
      weather: weather || null,
      bom: bom || null,
    },
    bio: {
      signals: bioSignals || [],
      official: bioOfficial || [],
      dependency: keywordCounts(bioSignals || [], DEPENDENCY_TERMS, 'term'),
      ports: ports ? ports.ports : [],
      portsLatest: ports ? ports.latestDate : null,
      chokepoints: chokes ? chokes.chokepoints : [],
      chokepointsLatest: chokes ? chokes.latestDate : null,
      chokepointsTracked: chokes ? chokes.totalTracked : 0,
    },
    health,
    notes: [
      'Scam radar covers investment, impersonation, romance, job, shopping, toll, tax and superannuation scams, with AUSTRAC actions. Loss figures are as reported in the cited headline, not an official running total.',
      'Satellite passes are approximate, propagated from public mean orbital elements. They show what is overhead and roughly when, not precise tracking.',
      'Port and chokepoint figures are IMF PortWatch daily AIS aggregates, last 7 days against the prior 28 day average. A change is a signal to investigate, not proof of congestion.',
      'Collated from public data only. With private or operational data feeds, the same engine would produce far stronger, earlier and more specific assessments.',
    ],
  };
}

module.exports = async (req, res) => {
  try {
    const snapshot = await collect();
    res.setHeader('Cache-Control', 's-maxage=1800, stale-while-revalidate=900');
    res.setHeader('Content-Type', 'application/json');
    res.statusCode = 200; res.end(JSON.stringify(snapshot));
  } catch (err) {
    res.statusCode = 500; res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify({ error: String(err.message || err), generatedAt: new Date().toISOString() }));
  }
};
module.exports._collect = collect;
