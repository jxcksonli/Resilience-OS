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
  ['Smartraveller (DFAT) advice levels', 'smartraveller.gov.au blocks automated fetch (HTTP 403) and publishes no open API — Australian advice levels not connected; US + UK official advisories shown instead'],
  ['DFAT / Defence media releases', 'dfat.gov.au and defence.gov.au block or time out on automated fetch — Australian statements use the PM media feed, which is connected'],
  ['ReliefWeb (UN OCHA)', 'API requires a pre-approved appname since Nov 2025 — not connected; GDACS covers disaster alerts'],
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
      if (attempt === 1 || /^HTTP 4/.test(err.message)) throw err;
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

async function collect() {
  const jobs = [
    ['US State Dept travel advisories', usAdvisories],
    ['UK FCDO travel advice (GOV.UK)', fcdoAdvice],
    ['GDACS disaster alerts (UN/EC)', gdacs],
    ['UN Security Council sanctions list', unSanctions],
    ['Official statements (PM + UN News)', statements],
    ['World Bank Pacific projects', worldBankPacific],
    ['Submarine cables (TeleGeography)', cables],
  ];
  const health = [];
  const results = await Promise.all(jobs.map(async ([name, fn]) => {
    const t0 = Date.now();
    try {
      const value = await fn();
      const count = Array.isArray(value) ? value.length
        : value.counts ? Object.values(value.counts).reduce((a, b) => a + b, 0)
        : value._ok ?? 0;
      health.push({ name, status: 'live', count, latencyMs: Date.now() - t0, checkedAt: new Date().toISOString() });
      return value;
    } catch (err) {
      health.push({ name, status: 'error', count: 0, latencyMs: Date.now() - t0, error: String(err.message || err), checkedAt: new Date().toISOString() });
      return null;
    }
  }));
  for (const [name, note] of GAPS) health.push({ name, status: 'gap', count: 0, note });
  const [us, fcdo, disasters, sanctions, stmts, wb, cableList] = results;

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
    health,
    notes: [
      'Signal intensity = volume/severity of official-source signals (advisories, sanctions listings, disaster alerts, statement mentions). It is not a threat judgement, and allies are scored on exactly the same basis as every other country — signals are signals.',
      'No attribution beyond what the cited official source states. Mention-matching is labelled Medium confidence; advisories, sanctions counts and GDACS alerts are High.',
      'Collated from public data only. With private or operational data feeds, the same engine would produce far stronger, earlier and more specific assessments.',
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
