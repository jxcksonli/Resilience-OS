// Resilience OS — External layer aggregator (Vercel serverless function).
// Country watch + Pacific influence, from public official sources only:
// US Dept of State travel advisories, UK FCDO travel advice (GOV.UK API),
// GDACS (UN/European Commission), UN Security Council consolidated sanctions
// list, Australian PM media releases, UN News, World Bank Projects API and
// TeleGeography submarine cable data. Every signal carries its source,
// timestamp and a confidence label. Nothing is attributed beyond what the
// official source states; failed feeds return empty + a health error.

const GROUPS = {
  pacific: 'Neighbours & Pacific',
  partners: 'Allies & partners',
  elevated: 'Major powers & elevated-risk states',
};

// name, iso3, group, FCDO slug (null = FCDO publishes none), aliases
const COUNTRIES = [
  ['Indonesia', 'IDN', 'pacific', 'indonesia', []],
  ['Papua New Guinea', 'PNG', 'pacific', 'papua-new-guinea', []],
  ['Timor-Leste', 'TLS', 'pacific', 'east-timor', ['Timor Leste', 'East Timor']],
  ['Solomon Islands', 'SLB', 'pacific', 'solomon-islands', []],
  ['Fiji', 'FJI', 'pacific', 'fiji', []],
  ['Vanuatu', 'VUT', 'pacific', 'vanuatu', []],
  ['Tonga', 'TON', 'pacific', 'tonga', []],
  ['Samoa', 'WSM', 'pacific', 'samoa', []],
  ['Kiribati', 'KIR', 'pacific', 'kiribati', []],
  ['Tuvalu', 'TUV', 'pacific', 'tuvalu', []],
  ['Nauru', 'NRU', 'pacific', 'nauru', ['Naoero']],
  ['Palau', 'PLW', 'pacific', 'palau', []],
  ['Micronesia', 'FSM', 'pacific', 'micronesia', ['Federated States of Micronesia']],
  ['Marshall Islands', 'MHL', 'pacific', 'marshall-islands', []],
  ['Cook Islands', 'COK', 'pacific', 'cook-islands', []],
  ['Niue', 'NIU', 'pacific', 'niue', []],
  ['United States', 'USA', 'partners', 'usa', ['United States of America']],
  ['New Zealand', 'NZL', 'partners', 'new-zealand', []],
  ['United Kingdom', 'GBR', 'partners', null, ['Britain']],
  ['Japan', 'JPN', 'partners', 'japan', []],
  ['India', 'IND', 'partners', 'india', []],
  ['South Korea', 'KOR', 'partners', 'south-korea', ['Korea, South', 'Republic of Korea']],
  ['Philippines', 'PHL', 'partners', 'philippines', []],
  ['Vietnam', 'VNM', 'partners', 'vietnam', ['Viet Nam']],
  ['Singapore', 'SGP', 'partners', 'singapore', []],
  ['Malaysia', 'MYS', 'partners', 'malaysia', []],
  ['Thailand', 'THA', 'partners', 'thailand', []],
  ['France', 'FRA', 'partners', 'france', []],
  ['Germany', 'DEU', 'partners', 'germany', []],
  ['Canada', 'CAN', 'partners', 'canada', []],
  ['China', 'CHN', 'elevated', 'china', []],
  ['Russia', 'RUS', 'elevated', 'russia', ['Russian Federation']],
  ['North Korea', 'PRK', 'elevated', 'north-korea', ['Korea, North', "Democratic People's Republic of Korea", 'DPRK']],
  ['Iran', 'IRN', 'elevated', 'iran', []],
  ['Myanmar', 'MMR', 'elevated', 'myanmar', ['Burma']],
  ['Pakistan', 'PAK', 'elevated', 'pakistan', []],
  ['Israel', 'ISR', 'elevated', 'israel', []],
  ['Ukraine', 'UKR', 'elevated', 'ukraine', []],
  ['Taiwan', 'TWN', 'elevated', 'taiwan', []],
  ['Afghanistan', 'AFG', 'elevated', 'afghanistan', []],
  ['Yemen', 'YEM', 'elevated', 'yemen', []],
  ['Syria', 'SYR', 'elevated', 'syria', []],
  ['Lebanon', 'LBN', 'elevated', 'lebanon', []],
  ['Iraq', 'IRQ', 'elevated', 'iraq', []],
  ['Somalia', 'SOM', 'elevated', 'somalia', []],
  ['Sudan', 'SDN', 'elevated', 'sudan', []],
  ['Haiti', 'HTI', 'elevated', 'haiti', []],
  ['Venezuela', 'VEN', 'elevated', 'venezuela', []],
  ['Cuba', 'CUB', 'elevated', 'cuba', []],
].map(([name, iso3, group, fcdo, aliases]) => ({ name, iso3, group, fcdo, aliases }));

// UN Security Council sanctions regimes mapped to the country they concern.
// Transnational regimes (Al-Qaida etc.) are deliberately not mapped.
const UN_REGIMES = {
  DPRK: ['PRK', 'North Korea (DPRK)'], Iran: ['IRN', 'Iran'], Iraq: ['IRQ', 'Iraq'],
  Libya: ['LBY', 'Libya'], Somalia: ['SOM', 'Somalia'], Sudan: ['SDN', 'Sudan'],
  SouthSudan: ['SSD', 'South Sudan'], Yemen: ['YEM', 'Yemen'], Haiti: ['HTI', 'Haiti'],
  Taliban: ['AFG', 'Taliban (Afghanistan)'], DRC: ['COD', 'DR Congo'],
  CAR: ['CAF', 'Central African Republic'], GB: ['GNB', 'Guinea-Bissau'],
};

const PACIFIC_WB = [
  ['PG', 'Papua New Guinea'], ['FJ', 'Fiji'], ['SB', 'Solomon Islands'],
  ['VU', 'Vanuatu'], ['TO', 'Tonga'], ['WS', 'Samoa'], ['KI', 'Kiribati'],
  ['TV', 'Tuvalu'], ['NR', 'Nauru'], ['FM', 'Micronesia'],
  ['MH', 'Marshall Islands'], ['PW', 'Palau'], ['CK', 'Cook Islands'],
  ['NU', 'Niue'], ['TL', 'Timor-Leste'],
];

// Pacific-relevant submarine cables (TeleGeography IDs). Any ID the live
// dataset no longer carries is dropped and counted as a gap, never faked.
const PACIFIC_CABLES = [
  'coral-sea-cable-system-cs', 'southern-cross-cable-network-sccn',
  'southern-cross-next', 'hawaiki', 'hawaiki-nui-1', 'manatua',
  'east-micronesia-cable-system-emcs', 'vaka', 'tonga-cable',
  'tonga-domestic-cable-extension-tdce', 'tui-samoa',
  'samoa-american-samoa-sas', 'pipe-pacific-cable-1-ppc-1',
  'gondwana-1', 'gondwana-2picot-2', 'honotua', 'tasman-global-access-tga-cable',
  'indigo-west', 'japan-guam-australia-south-jga-s', 'australia-japan-cable-ajc',
  'adamasia-cable-system-1-acs-1', 'timor-leste-south-submarine-cable-tlssc',
  'sx-tasman-express-sx-tx', 'mariana-guam-cable',
];

// Australian Infrastructure Financing Facility for the Pacific (AIFFP)
// investments as published on aiffp.gov.au/investments, checked 28 Dec 2026.
// Reference layer: status is exactly as published there on that date.
const AIFFP_CHECKED = '2026-12-28';
const AIFFP = [
  ['Connecting Timor-Leste to the internet via submarine cable', 'Timor-Leste', 'cable', 'Signed and Announced'],
  ['Expanding digital connectivity in Palau via a submarine cable system', 'Palau', 'cable', 'Signed and Announced'],
  ['Improving digital connectivity in FSM, Kiribati and Naoero via submarine cable (East Micronesia Cable)', 'Micronesia · Kiribati · Nauru', 'cable', ''],
  ['Tuvalu Vaka cable', 'Funafuti, Tuvalu', 'cable', 'Signed and Announced'],
  ['Expanding digital connectivity in Tonga via a second international undersea cable', "Vava'u, Tonga", 'cable', 'Completed'],
  ['Upgrading ports across Papua New Guinea', 'Papua New Guinea', 'port', ''],
  ["Informing upgrades to Fiji's Lautoka Port", 'Lautoka, Fiji', 'port', 'Completed'],
  ["Upgrading Tonga's international port", "Nuku'alofa, Tonga", 'port', 'Completed'],
  ["Rehabilitating Solomon Islands' Tulagi Shipyard", 'Solomon Islands', 'port', ''],
  ['Enhancing boat harbours across Tuvalu', 'Nui and Niutao islands, Tuvalu', 'port', 'Completed'],
  ['Connecting Solomon Islands’ capital to electricity via transmission line (Tina River)', 'Tina River, Solomon Islands', 'energy', 'Signed and Announced'],
  ['Accelerating access to renewable energy and jobs for remote PNG communities', 'Alotau and Kimbe, Papua New Guinea', 'energy', 'PCIFP Project'],
  ['Brighter classrooms and safer schools through solar energy in Bougainville', 'Bougainville, Papua New Guinea', 'energy', ''],
  ['Bringing solar-powered sustainable growth and resilience to Kiribati’s Arorae Island', 'Arorae Island, Kiribati', 'energy', ''],
  ["Improving Naoero's international airport", 'Nauru', 'airport', ''],
  ["Redeveloping Timor-Leste's international airport", 'Timor-Leste', 'airport', ''],
  ["Upgrading Fiji's international and outer island airports", 'Fiji', 'airport', ''],
  ['Maintaining the Wau Highway in Papua New Guinea', 'Papua New Guinea', 'transport', ''],
  ['Restoring roads and bridges across Fiji', 'Fiji', 'transport', ''],
].map(([title, place, kind, status]) => ({
  title, place, kind, status, funder: 'Australia (AIFFP/DFAT)',
  source: 'AIFFP investment map', checked: AIFFP_CHECKED,
  url: 'https://www.aiffp.gov.au/investments',
}));

const GAPS = [
  ['Smartraveller (DFAT) advice levels', 'smartraveller.gov.au blocks automated fetch (HTTP 403) and publishes no open API, so Australian advice levels are not connected; US and UK official advisories are shown instead'],
  ['DFAT / Defence media releases', 'dfat.gov.au and defence.gov.au block or time out on automated fetch, so Australian statements use the PM media feed, which is connected'],
  ['ReliefWeb (UN OCHA)', 'API requires a pre-approved appname since Nov 2025, so it is not connected; GDACS covers disaster alerts'],
  ['Home Affairs / ASIO / eSafety releases', 'homeaffairs.gov.au and esafety.gov.au return HTTP 403 to automated fetch and asio.gov.au times out, so foreign interference signals come from the AEC, platform transparency reporting, DFRLab and public news aggregation instead'],
  ['Foreign Influence Transparency Scheme register', 'transparency.ag.gov.au did not respond to automated fetch, so register entries are not connected'],
  ['DISR / CSIRO / ARC releases', 'industry.gov.au and arc.gov.au time out and csiro.au returns HTTP 403 to automated fetch, so research and critical minerals signals come from public news aggregation and ASPI analysis instead'],
];

async function fetchWithTimeout(url, ms = 15000) {
  for (let attempt = 0; attempt < 2; attempt++) {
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
      if (attempt === 1 || (/^HTTP 4/.test(err.message) && err.message !== 'HTTP 429')) throw err;
      await new Promise((r) => setTimeout(r, 1200));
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

async function usAdvisories() {
  const res = await fetchWithTimeout('https://travel.state.gov/_res/rss/TAsTWs.xml', 20000);
  return parseRss(await res.text()).map((i) => {
    const m = i.title.match(/^(.+?)\s*-\s*Level\s*([1-4])\s*:\s*(.*)$/i);
    if (!m) return null;
    return {
      country: m[1].trim(), level: Number(m[2]), label: m[3].trim(),
      summary: i.summary.slice(0, 320), url: i.link, published: i.published,
    };
  }).filter(Boolean);
}

const FCDO_LABEL = {
  avoid_all_travel_to_whole_country: [4, 'Advise against all travel to the whole country'],
  avoid_all_but_essential_travel_to_whole_country: [3, 'Advise against all but essential travel to the whole country'],
  avoid_all_travel_to_parts: [3, 'Advise against all travel to parts'],
  avoid_all_but_essential_travel_to_parts: [2, 'Advise against all but essential travel to parts'],
};

async function fcdoAdvice() {
  const targets = COUNTRIES.filter((c) => c.fcdo);
  const out = {};
  let ok = 0;
  for (let i = 0; i < targets.length; i += 10) {
    await Promise.all(targets.slice(i, i + 10).map(async (c) => {
      try {
        const res = await fetchWithTimeout(`https://www.gov.uk/api/content/foreign-travel-advice/${c.fcdo}`, 12000);
        const d = await res.json();
        const status = d.details?.alert_status || [];
        const worst = status.map((s) => FCDO_LABEL[s]).filter(Boolean).sort((a, b) => b[0] - a[0])[0];
        out[c.iso3] = {
          level: worst ? worst[0] : 1,
          label: worst ? worst[1] : 'No FCDO travel restriction in force',
          updated: d.details?.updated_at || d.public_updated_at || null,
          change: stripHtml(d.details?.change_description || '').slice(0, 240),
          url: `https://www.gov.uk/foreign-travel-advice/${c.fcdo}`,
        };
        ok++;
      } catch { /* absent signal, counted below */ }
    }));
  }
  if (!ok) throw new Error('All FCDO requests failed');
  out._ok = ok; out._total = targets.length;
  return out;
}

async function gdacs() {
  const res = await fetchWithTimeout('https://www.gdacs.org/xml/rss.xml', 20000);
  return parseRss(await res.text()).map((i) => {
    const pick = (tag) => {
      const m = i.raw.match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)</${tag}>`));
      return m ? stripHtml(m[1]) : '';
    };
    const lat = parseFloat(pick('geo:lat'));
    const lon = parseFloat(pick('geo:long'));
    return {
      id: pick('guid') || i.title, title: i.title, summary: i.summary.slice(0, 320),
      type: pick('gdacs:eventtype'), alert: pick('gdacs:alertlevel'),
      country: pick('gdacs:country'), iso3: pick('gdacs:iso3'),
      lat: isNaN(lat) ? null : lat, lon: isNaN(lon) ? null : lon,
      published: i.published, url: i.link,
    };
  });
}

async function unSanctions() {
  const res = await fetchWithTimeout('https://scsanctions.un.org/resources/xml/en/consolidated.xml', 25000);
  const xml = await res.text();
  const counts = {};
  for (const m of xml.matchAll(/<UN_LIST_TYPE>([^<]+)<\/UN_LIST_TYPE>/g)) {
    counts[m[1]] = (counts[m[1]] || 0) + 1;
  }
  const generated = (xml.match(/dateGenerated="([^"]+)"/) || [])[1] || null;
  return { counts, generated };
}

async function statements() {
  const feeds = [
    ['Australian PM media releases', 'https://www.pm.gov.au/rss.xml'],
    ['UN News', 'https://news.un.org/feed/subscribe/en/news/all/rss.xml'],
  ];
  const out = [];
  let ok = 0;
  await Promise.all(feeds.map(async ([source, url]) => {
    try {
      const res = await fetchWithTimeout(url, 15000);
      for (const i of parseRss(await res.text(), 60)) out.push({ ...i, source, raw: undefined });
      ok++;
    } catch { /* counted below */ }
  }));
  if (!ok) throw new Error('Statement feeds failed');
  out._ok = ok;
  return out;
}

async function worldBankPacific() {
  const projects = [];
  let ok = 0;
  await Promise.all(PACIFIC_WB.map(async ([code, name]) => {
    try {
      const url = 'https://search.worldbank.org/api/v2/projects?format=json&rows=60'
        + `&countrycode_exact=${code}&status_exact=Active`
        + '&fl=id,project_name,countryshortname,countrycode,status,curr_total_commitment,totalamt,boardapprovaldate,closingdate,impagency,borrower,url';
      const res = await fetchWithTimeout(url, 20000);
      const d = await res.json();
      ok++;
      for (const p of Object.values(d.projects || {})) {
        projects.push({
          id: p.id, title: p.project_name, country: p.countryshortname || name,
          countryCode: code, status: p.status || 'Active',
          commitmentUsdM: p.curr_total_commitment != null ? Number(p.curr_total_commitment) : null,
          agency: p.impagency || '', borrower: p.borrower || '',
          approved: p.boardapprovaldate || null, closing: p.closingdate || null,
          url: p.url || `https://projects.worldbank.org/en/projects-operations/project-detail/${p.id}`,
        });
      }
    } catch { /* counted below */ }
  }));
  if (!ok) throw new Error('World Bank Projects API failed for all Pacific countries');
  projects._ok = ok;
  return projects;
}

function projectKind(title) {
  const t = title.toLowerCase();
  if (/port|harbour|harbor|wharf|maritime|shipping|ferry/.test(t)) return 'port';
  if (/cable|broadband|digital|telecom|connectivity|internet/.test(t)) return 'cable/digital';
  if (/airport|aviation|runway/.test(t)) return 'airport';
  if (/road|bridge|highway|transport/.test(t)) return 'transport';
  if (/energy|solar|power|electric|hydro|battery/.test(t)) return 'energy';
  if (/water|sanitation|sewer/.test(t)) return 'water';
  if (/disaster|climate|resilien|flood|cyclone|catastrophe|emergency/.test(t)) return 'disaster/climate';
  if (/health|hospital|clinic|pandemic/.test(t)) return 'health';
  if (/education|school|skills/.test(t)) return 'education';
  return 'other';
}

async function cables() {
  const [geoRes, lpRes] = await Promise.all([
    fetchWithTimeout('https://www.submarinecablemap.com/api/v3/cable/cable-geo.json', 25000),
    fetchWithTimeout('https://www.submarinecablemap.com/api/v3/landing-point/landing-point-geo.json', 25000),
  ]);
  const geo = await geoRes.json();
  const lp = await lpRes.json();
  const lpById = Object.fromEntries((lp.features || []).map((f) => [f.properties.id, f]));
  const geoById = Object.fromEntries((geo.features || []).map((f) => [f.properties.id, f]));
  const out = [];
  let missing = 0;
  await Promise.all(PACIFIC_CABLES.map(async (id) => {
    const feature = geoById[id];
    if (!feature) { missing++; return; }
    let detail = {};
    try {
      const r = await fetchWithTimeout(`https://www.submarinecablemap.com/api/v3/cable/${id}.json`, 12000);
      detail = await r.json();
    } catch { /* geometry still shown, owners labelled unknown */ }
    const landings = (detail.landing_points || []).map((p) => {
      const f = lpById[p.id];
      return {
        name: p.name, country: p.country || '',
        lat: f ? f.geometry.coordinates[1] : null,
        lon: f ? f.geometry.coordinates[0] : null,
      };
    });
    out.push({
      id, name: detail.name || feature.properties.name || id,
      length: detail.length || '', rfs: detail.rfs || '',
      owners: Array.isArray(detail.owners) ? detail.owners.join(', ') : (detail.owners || ''),
      landings, geometry: feature.geometry,
    });
  }));
  out.sort((a, b) => a.name.localeCompare(b.name));
  out._missing = missing;
  return out;
}

function mentionsFor(country, items) {
  const names = [country.name, ...country.aliases];
  const hits = items.filter((i) => {
    const hay = `${i.title} ${i.summary.slice(0, 300)}`;
    return names.some((n) => new RegExp(`\\b${n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i').test(hay));
  });
  return hits.sort((a, b) => Date.parse(b.published) - Date.parse(a.published));
}

// ---------- foreign interference radar + research and critical tech ----------
// Aggregate public data only. No private-person tracking: items are public
// headlines and official releases, grouped by theme, with the publisher and
// date on every item. Headline aggregation is labelled Medium confidence for
// the fact a story was published, and topic buckets are keyword counts, not
// findings. Nothing is attributed beyond what the cited source states.

const DAY = 24 * 60 * 60 * 1000;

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

// Public news aggregation via Google News RSS, one curated query per theme.
// The publisher named by the feed is kept as the source on every item.
async function googleNews(query, category, days = 180) {
  const url = 'https://news.google.com/rss/search?q='
    + encodeURIComponent(`${query} when:${days}d`)
    + '&hl=en-AU&gl=AU&ceid=AU:en';
  const res = await fetchWithTimeout(url, 20000);
  return parseRss(await res.text(), 100).map((i) => {
    const srcMatch = i.raw.match(/<source[^>]*>([\s\S]*?)<\/source>/);
    const publisher = srcMatch ? stripHtml(srcMatch[1]) : 'Google News';
    const title = i.title.replace(new RegExp(`\\s*-\\s*${publisher.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`), '').trim();
    return {
      title, category, publisher, published: i.published, url: i.link,
      source: publisher, confidence: 'Medium',
      note: 'Public headline aggregated by Google News. Headline only, read the publisher for detail.',
    };
  }).filter((i) => withinDays(i.published, days));
}

async function themedNews(themes) {
  const groups = await Promise.all(themes.map(async ([category, query]) => {
    try { return await googleNews(query, category); } catch { return null; }
  }));
  const ok = groups.filter(Boolean).length;
  if (!ok) throw new Error('All themed news queries failed');
  const relevant = groups.filter(Boolean).flatMap((g) => dedupeSort(
    g.filter((i) => /australi|aukus|canberra/i.test(i.title)), 45));
  const items = dedupeSort(relevant, 160);
  items._ok = ok;
  items._themes = themes.length;
  return items;
}

const INTERFERENCE_THEMES = [
  ['foreign interference', '"foreign interference" Australia'],
  ['transnational repression', '"transnational repression" Australia'],
  ['disinformation', 'Australia election disinformation'],
  ['inauthentic behaviour', '"influence operation" Australia'],
];

const RESEARCH_THEMES = [
  ['research security', '"research security" Australia university'],
  ['export controls', 'Australia "export controls" defence'],
  ['critical minerals', 'Australia "critical minerals" agreement'],
  ['critical tech', 'Australia "critical technology" research'],
];

// State media outlets with public RSS. Only items mentioning Australia in
// the last 14 days are listed, and each outlet row shows how many items were
// scanned and how fresh the feed is, so a stale feed reads as a gap.
const STATE_MEDIA = [
  ['Xinhua (China)', 'https://english.news.cn/rss/worldrss.xml', 'news.cn'],
  ['CGTN (China)', 'https://www.cgtn.com/subscribe/rss/section/world.xml', 'cgtn.com'],
  ['Global Times (China)', 'https://www.globaltimes.cn/rss/outbrain.xml', 'globaltimes.cn'],
  ['China Daily (China)', null, 'chinadaily.com.cn'],
  ['RT (Russia)', 'https://www.rt.com/rss/news/', 'rt.com'],
  ['TASS (Russia)', 'https://tass.com/rss/v2.xml', 'tass.com'],
  ['Sputnik (Russia)', 'https://sputnikglobe.com/export/rss2/archive/index.xml', 'sputnikglobe.com'],
];

const NARRATIVE_TOPICS = [
  ['trade and economy', /trade|tariff|econom|export|import|market|investment|business/i],
  ['defence and AUKUS', /defence|defense|military|aukus|submarine|navy|army|missile|warship/i],
  ['China and Taiwan', /china|beijing|taiwan|hong kong|south china sea/i],
  ['Pacific and region', /pacific|solomon|fiji|papua|vanuatu|tonga|samoa/i],
  ['politics and elections', /election|prime minister|parliament|government|minister|vote/i],
  ['technology', /technology|semiconductor|chip|artificial intelligence|\bai\b|cyber|5g|huawei/i],
  ['energy and climate', /climate|energy|coal|gas|renewable|solar|emissions/i],
  ['human rights', /human rights|uyghur|xinjiang|tibet|protest|detention/i],
];

async function stateMedia() {
  // Two views per outlet: the direct RSS feed (scanned count and freshness,
  // so a stale feed reads as a gap) and a site search of the outlet domain
  // for Australia headlines from the last 90 days, because world feeds
  // rarely carry the Australia items in their current window.
  const outlets = await Promise.all(STATE_MEDIA.map(async ([name, feedUrl, domain]) => {
    let scanned = 0, latestAt = null, error = null;
    if (feedUrl) {
      try {
        const res = await fetchWithTimeout(feedUrl, 15000);
        const items = parseRss(await res.text(), 120);
        scanned = items.length;
        const dated = items.filter((i) => !isNaN(Date.parse(i.published)));
        if (dated.length) latestAt = new Date(Math.max(...dated.map((i) => Date.parse(i.published)))).toISOString();
      } catch (err) { error = String(err.message || err); }
    }
    let mentions = [];
    try {
      const found = await googleNews(`site:${domain} Australia`, 'state media', 90);
      mentions = dedupeSort(found
        .filter((i) => /australi|aukus|canberra/i.test(i.title))
        .map((i) => ({
          ...i, publisher: name, source: name,
          note: 'State media headline mentioning Australia, found by site search of the outlet domain. Listing shows what the outlet published, not whether the claim is true.',
        })), 12);
    } catch { /* mentions stay empty, outlet row still shows scan state */ }
    return {
      name, domain, scanned, latestAt,
      stale: feedUrl ? (!latestAt || Date.now() - Date.parse(latestAt) > 14 * DAY) : null,
      mentions, ...(error ? { error } : {}),
    };
  }));
  if (!outlets.some((o) => o.scanned || o.mentions.length)) throw new Error('All state media sources failed');
  const allMentions = dedupeSort(outlets.flatMap((o) => o.mentions), 80);
  const topics = NARRATIVE_TOPICS.map(([topic, re]) => ({
    topic, count: allMentions.filter((m) => re.test(m.title)).length,
  })).filter((t) => t.count).sort((a, b) => b.count - a.count);
  return { outlets, mentions: allMentions, topics };
}

// Coordinated inauthentic behaviour and influence operation reporting from
// the platforms and researchers who publish it. Keyword filtered, and the
// scanned count is shown so a quiet window reads as quiet, not broken.
const CIB_FEEDS = [
  ['Meta newsroom', 'https://about.fb.com/news/feed/'],
  ['Microsoft Security blog', 'https://www.microsoft.com/en-us/security/blog/feed/'],
  ['DFRLab (Atlantic Council)', 'https://dfrlab.org/feed/'],
];
const CIB_KEYWORDS = /coordinated inauthentic|influence operation|disinformation|foreign interference|inauthentic behavio|takedown/i;

async function cibReports() {
  const feeds = await Promise.all(CIB_FEEDS.map(async ([name, url]) => {
    try {
      const res = await fetchWithTimeout(url, 15000);
      const items = parseRss(await res.text(), 60);
      const matched = items
        .filter((i) => CIB_KEYWORDS.test(`${i.title} ${i.summary}`))
        .map((i) => ({
          title: i.title, publisher: name, source: name, published: i.published,
          url: i.link, confidence: 'High',
          note: 'Published by the platform or research lab named. Attribution, if any, is theirs.',
        }));
      return { name, scanned: items.length, matched };
    } catch (err) {
      return { name, scanned: 0, matched: [], error: String(err.message || err) };
    }
  }));
  if (!feeds.some((f) => f.scanned)) throw new Error('All inauthentic behaviour feeds failed');
  return { feeds, items: dedupeSort(feeds.flatMap((f) => f.matched), 40) };
}

// Election integrity signals from the AEC media release index. Integrity
// items are keyword matched against release titles; the full recent count
// is shown alongside so the filter is transparent.
const AEC_INTEGRITY = /unauthorised|misinformation|disinformation|taskforce|assurance|integrity|authorisation|signage|pamphlet|foreign|disclosure|trust|misleading|scam/i;

async function aecReleases() {
  const res = await fetchWithTimeout('https://www.aec.gov.au/media/media-releases.htm', 20000);
  const html = await res.text();
  const releases = [];
  for (const m of html.matchAll(/href="(\/media\/\d{4}\/[^"]+\.htm)"[^>]*>([\s\S]*?)<\/a>/g)) {
    const text = stripHtml(m[2]);
    const dm = text.match(/^(.*?)\s*\[(\d{1,2} \w+ \d{4})\]\s*$/);
    if (!dm) continue;
    releases.push({
      title: dm[1].trim(), published: dm[2],
      url: `https://www.aec.gov.au${m[1]}`,
      publisher: 'Australian Electoral Commission', source: 'AEC media releases',
      confidence: 'High',
    });
  }
  if (!releases.length) throw new Error('AEC media release index parsed to zero releases');
  const sorted = dedupeSort(releases, 400);
  return {
    total: sorted.length,
    latestAt: sorted[0] ? sorted[0].published : null,
    integrity: sorted.filter((r) => AEC_INTEGRITY.test(r.title)).slice(0, 40),
    recent: sorted.slice(0, 12),
  };
}

// ASPI Strategist analysis, keyword matched to the research themes.
async function aspiAnalysis() {
  const res = await fetchWithTimeout('https://www.aspistrategist.org.au/feed/', 15000);
  const items = parseRss(await res.text(), 100);
  const matched = items
    .filter((i) => /research security|export control|critical mineral|critical technolog|foreign interference|university|semiconductor|rare earth|lithium/i.test(`${i.title} ${i.summary}`))
    .map((i) => ({
      title: i.title, publisher: 'ASPI Strategist', source: 'ASPI Strategist',
      published: i.published, url: i.link, confidence: 'Medium',
      note: 'Think tank analysis, not an official finding.',
    }));
  return { scanned: items.length, items: dedupeSort(matched, 30) };
}

const MINERALS = [
  ['lithium', /lithium/i], ['rare earths', /rare earth/i], ['nickel', /nickel/i],
  ['cobalt', /cobalt/i], ['graphite', /graphite/i], ['vanadium', /vanadium/i],
  ['copper', /copper/i], ['uranium', /uranium/i], ['gallium and germanium', /gallium|germanium/i],
  ['antimony', /antimony/i], ['tungsten', /tungsten/i], ['manganese', /manganese/i],
];

async function collect() {
  const jobs = [
    ['US State Dept travel advisories', usAdvisories],
    ['UK FCDO travel advice (GOV.UK)', fcdoAdvice],
    ['GDACS disaster alerts (UN/EC)', gdacs],
    ['UN Security Council sanctions list', unSanctions],
    ['Official statements (PM + UN News)', statements],
    ['World Bank Pacific projects', worldBankPacific],
    ['Submarine cables (TeleGeography)', cables],
    ['Interference news themes (Google News)', () => themedNews(INTERFERENCE_THEMES)],
    ['State media feeds', stateMedia],
    ['Inauthentic behaviour reports (Meta, Microsoft, DFRLab)', cibReports],
    ['AEC media releases', aecReleases],
    ['Research news themes (Google News)', () => themedNews(RESEARCH_THEMES)],
    ['ASPI Strategist analysis', aspiAnalysis],
  ];
  const health = [];
  const results = await Promise.all(jobs.map(async ([name, fn]) => {
    const t0 = Date.now();
    try {
      const value = await fn();
      const count = Array.isArray(value) ? value.length
        : value.counts ? Object.values(value.counts).reduce((a, b) => a + b, 0)
        : value.mentions ? value.mentions.length
        : value.integrity ? value.integrity.length
        : value.items ? value.items.length
        : value._ok ?? 0;
      health.push({ name, status: 'live', count, latencyMs: Date.now() - t0, checkedAt: new Date().toISOString() });
      return value;
    } catch (err) {
      health.push({ name, status: 'error', count: 0, latencyMs: Date.now() - t0, error: String(err.message || err), checkedAt: new Date().toISOString() });
      return null;
    }
  }));
  for (const [name, note] of GAPS) health.push({ name, status: 'gap', count: 0, note });
  const [us, fcdo, disasters, sanctions, stmts, wb, cableList,
    interferenceNews, stateMediaData, cib, aec, researchNews, aspi] = results;

  const usByName = {};
  for (const a of us || []) usByName[a.country.toLowerCase()] = a;
  const sanctionsByIso = {};
  if (sanctions) {
    for (const [regime, count] of Object.entries(sanctions.counts)) {
      const mapped = UN_REGIMES[regime];
      if (mapped) sanctionsByIso[mapped[0]] = { regime: mapped[1], entries: count, generated: sanctions.generated };
    }
  }

  const countries = COUNTRIES.map((c) => {
    const signals = [];
    const advisory = [c.name, ...c.aliases].map((n) => usByName[n.toLowerCase()]).find(Boolean);
    if (advisory) signals.push({
      kind: 'advisory-us', label: `US advisory Level ${advisory.level}: ${advisory.label}`,
      detail: advisory.summary, source: 'US Department of State', confidence: 'High',
      at: advisory.published, url: advisory.url, weight: advisory.level,
    });
    const uk = fcdo && fcdo[c.iso3];
    if (uk) signals.push({
      kind: 'advisory-uk', label: `UK FCDO: ${uk.label}`,
      detail: uk.change, source: 'UK FCDO (GOV.UK)', confidence: 'High',
      at: uk.updated, url: uk.url, weight: uk.level,
    });
    const sanc = sanctionsByIso[c.iso3];
    if (sanc) signals.push({
      kind: 'sanctions', label: `UN sanctions regime: ${sanc.regime} — ${sanc.entries} listed entries`,
      detail: 'Count of individuals/entities on the UN Security Council consolidated list under this regime. Listing is by the UN; no attribution beyond the list itself.',
      source: 'UN Security Council', confidence: 'High', at: sanc.generated,
      url: 'https://www.un.org/securitycouncil/sanctions/information', weight: 3,
    });
    const localDisasters = (disasters || []).filter((d) => d.iso3 === c.iso3);
    for (const d of localDisasters.slice(0, 3)) signals.push({
      kind: 'disaster', label: `GDACS ${d.alert} alert: ${d.title}`,
      detail: d.summary, source: 'GDACS (UN / European Commission)', confidence: 'High',
      at: d.published, url: d.url, weight: d.alert === 'Red' ? 4 : d.alert === 'Orange' ? 3 : 1,
    });
    const mentions = stmts ? mentionsFor(c, stmts) : [];
    if (mentions.length) signals.push({
      kind: 'statements',
      label: `${mentions.length} official statement${mentions.length === 1 ? '' : 's'} mention ${c.name} (latest: “${mentions[0].title}”)`,
      detail: 'Name-match against Australian PM media releases and UN News headlines/summaries. A mention is a signal to read the source, not a judgement about the country.',
      source: mentions[0].source, confidence: 'Medium', at: mentions[0].published,
      url: mentions[0].link, weight: Math.min(2, mentions.length),
    });

    // Signal intensity: how much official-source signal is moving.
    // Explicitly NOT a threat judgement about the country.
    const advLevel = Math.max(advisory ? advisory.level : 0, uk ? uk.level : 0);
    let score = advLevel * 14;
    if (sanc) score += 12;
    score += Math.min(18, localDisasters.reduce((a, d) => a + (d.alert === 'Red' ? 14 : d.alert === 'Orange' ? 9 : 3), 0));
    score += Math.min(10, mentions.length * 2);
    score = Math.min(100, score);

    return {
      name: c.name, iso3: c.iso3, group: c.group, groupLabel: GROUPS[c.group],
      score, advisoryLevel: advLevel || null,
      disasterCount: localDisasters.length, mentionCount: mentions.length,
      sanctionsEntries: sanc ? sanc.entries : 0, signals,
    };
  }).sort((a, b) => b.score - a.score || a.name.localeCompare(b.name));

  const pacificIso3 = ['PNG', 'FJI', 'SLB', 'VUT', 'TON', 'WSM', 'KIR', 'TUV', 'NRU', 'FSM', 'MHL', 'PLW', 'COK', 'NIU', 'TLS', 'NCL', 'PYF', 'GUM', 'ASM', 'MNP'];
  const pacificDisasters = (disasters || []).filter((d) => pacificIso3.includes(d.iso3));
  const projects = (wb || []).map((p) => ({ ...p, kind: projectKind(p.title) }))
    .sort((a, b) => (b.commitmentUsdM || 0) - (a.commitmentUsdM || 0));

  return {
    generatedAt: new Date().toISOString(),
    countries,
    disasters: (disasters || []).slice(0, 60),
    pacific: {
      projects,
      projectTotalUsdM: Math.round(projects.reduce((a, p) => a + (p.commitmentUsdM || 0), 0)),
      cables: cableList || [],
      cablesMissing: cableList ? cableList._missing : PACIFIC_CABLES.length,
      aiffp: AIFFP,
      disasters: pacificDisasters,
    },
    interference: {
      signals: interferenceNews || [],
      stateMedia: stateMediaData || { outlets: [], mentions: [], topics: [] },
      cib: cib || { feeds: [], items: [] },
      election: aec || { total: 0, latestAt: null, integrity: [], recent: [] },
    },
    research: {
      signals: researchNews || [],
      aspi: aspi || { scanned: 0, items: [] },
      minerals: MINERALS.map(([mineral, re]) => ({
        mineral,
        count: (researchNews || []).filter((i) => re.test(i.title)).length,
      })).filter((m) => m.count).sort((a, b) => b.count - a.count),
      mineralPartners: [
        ['United States', /\bUS\b|united states|america|washington|trump/i],
        ['European Union', /\bEU\b|europe/i],
        ['Japan', /japan/i], ['India', /india/i], ['Canada', /canada/i],
        ['United Kingdom', /\bUK\b|britain/i], ['South Korea', /korea/i],
        ['China', /china|beijing/i],
      ].map(([partner, re]) => ({
        partner,
        count: (researchNews || []).filter((i) => i.category === 'critical minerals' && re.test(i.title)).length,
      })).filter((p) => p.count).sort((a, b) => b.count - a.count),
    },
    health,
    notes: [
      'Signal intensity = volume/severity of official-source signals (advisories, sanctions listings, disaster alerts, statement mentions). It is not a threat judgement, and allies are scored on exactly the same basis as every other country — signals are signals.',
      'No attribution beyond what the cited official source states. Mention-matching is labelled Medium confidence; advisories, sanctions counts and GDACS alerts are High.',
      'Collated from public data only. With private or operational data feeds, the same engine would produce far stronger, earlier and more specific assessments.',
      'Interference and research radars are aggregate only: public headlines and official releases grouped by theme, no private-person tracking, and no attribution beyond what the cited source states. Keyword topic counts show what is being published, not what is true.',
    ],
  };
}

module.exports = async (req, res) => {
  try {
    const snapshot = await collect();
    res.setHeader('Cache-Control', 's-maxage=21600, stale-while-revalidate=3600');
    res.setHeader('Content-Type', 'application/json');
    res.statusCode = 200; res.end(JSON.stringify(snapshot));
  } catch (err) {
    res.statusCode = 500; res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify({ error: String(err.message || err), generatedAt: new Date().toISOString() }));
  }
};
module.exports._collect = collect;
