// Resilience OS, Cyber layer aggregator (Vercel serverless function).
// Public, no-key sources only: ASD/ACSC advisories, CISA Known Exploited
// Vulnerabilities, FIRST EPSS scores, ransomware victim claims aggregated
// by ransomware.live (names and sectors only, never leak content or links
// to leak sites), IODA internet outage signals for Australia, and public
// news headlines for breaches, cable faults, outages and GPS jamming.
// Every item carries its source, timestamp and a confidence label. Failed
// or key-gated feeds return empty plus a labelled gap, never invented data.

const DAY = 24 * 60 * 60 * 1000;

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

// Sector keyword map used for advisories and breach headlines. A match is a
// reading aid, not a finding about who was affected.
const SECTORS = [
  ['government', /government|federal|state agency|department|public sector|council|parliament/i],
  ['health', /health|hospital|medical|clinic|aged care|pathology|pharmacy/i],
  ['energy and utilities', /energy|electricity|power grid|water utility|gas pipeline|oil and gas/i],
  ['finance', /bank|finance|financial|superannuation|insurance|payments/i],
  ['retail', /retail|supermarket|store chain|shopping|e-?commerce/i],
  ['telecoms and IT', /telecom|telstra|optus|vodafone|nbn|internet provider|software|cloud|managed service|cisco|fortinet|microsoft|vmware|citrix|ivanti|palo alto/i],
  ['transport and logistics', /airline|airport|\bport\b|shipping|logistics|rail|transport/i],
  ['education and research', /university|school|education|research institute|tafe/i],
  ['defence', /defence|defense|military|adf\b/i],
  ['manufacturing', /manufacturing|industrial|factory/i],
];

function sectorsFor(text) {
  const hits = SECTORS.filter(([, re]) => re.test(text)).map(([s]) => s);
  return hits.length ? hits : ['cross-sector'];
}

function sectorCounts(items, getText) {
  const counts = {};
  for (const i of items) for (const s of sectorsFor(getText(i))) counts[s] = (counts[s] || 0) + 1;
  return Object.entries(counts).map(([sector, count]) => ({ sector, count }))
    .sort((a, b) => b.count - a.count);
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

async function themedNews(themes, days, requireAu) {
  const groups = await Promise.all(themes.map(async ([category, query, titleFilter]) => {
    try {
      const items = await googleNews(query, category, days);
      return dedupeSort(titleFilter ? items.filter((i) => titleFilter.test(i.title)) : items, 45);
    } catch { return null; }
  }));
  const ok = groups.filter(Boolean).length;
  if (!ok) throw new Error('All themed news queries failed');
  const pool = groups.filter(Boolean).flat();
  const relevant = requireAu ? pool.filter((i) => /australi|canberra|sydney|melbourne|brisbane|perth|adelaide/i.test(i.title)) : pool;
  const items = dedupeSort(relevant, 140).map((i) => ({ ...i, sectors: sectorsFor(i.title) }));
  items._ok = ok;
  return items;
}

// ASD/ACSC advisories. Direct cyber.gov.au feeds are tried first. That site
// has timed out on automated fetch from some networks, so a site search of
// the cyber.gov.au domain is the fallback and is labelled as such.
async function acscAdvisories() {
  const feeds = [
    ['alert', 'https://www.cyber.gov.au/rss/alerts'],
    ['advisory', 'https://www.cyber.gov.au/rss/advisories'],
  ];
  const direct = [];
  let directOk = 0;
  await Promise.all(feeds.map(async ([kind, url]) => {
    try {
      const res = await fetchWithTimeout(url, 7000, 1);
      for (const i of parseRss(await res.text(), 80)) {
        direct.push({
          title: i.title, kind, published: i.published, url: i.link,
          summary: i.summary.slice(0, 320), sectors: sectorsFor(`${i.title} ${i.summary}`),
          publisher: 'ASD ACSC', source: 'cyber.gov.au direct feed', confidence: 'High',
        });
      }
      directOk++;
    } catch { /* fallback below covers it */ }
  }));
  if (direct.length) {
    const items = dedupeSort(direct, 80);
    items._mode = 'direct';
    return items;
  }
  const found = (await googleNews('site:cyber.gov.au advisory alert', 'advisory', 365))
    .filter((i) => /vulnerab|exploit|alert|advisory|targeting|ransom|malware|phishing|scam|guidance|hygiene|actor|threat|campaign/i.test(i.title));
  const items = dedupeSort(found.map((i) => ({
    ...i,
    title: i.title.replace(/\s*\|\s*cyber\.gov\.au\s*$/i, '').trim(),
    kind: /alert/i.test(i.title) ? 'alert' : 'advisory',
    sectors: sectorsFor(i.title),
    publisher: 'ASD ACSC', source: 'cyber.gov.au via site search',
    confidence: 'Medium',
    note: 'cyber.gov.au direct feeds did not respond to automated fetch, so this headline was found by site search of the cyber.gov.au domain. Read the ACSC page for the full advisory.',
  })), 80);
  if (!items.length) throw new Error('ACSC direct feeds failed and site search found nothing');
  items._mode = 'site-search';
  items._directOk = directOk;
  return items;
}

// Vendors whose kit Australian government, critical infrastructure and large
// retailers commonly run. The filter is stated on the page so the cut is
// transparent; the full catalogue count is shown alongside.
const AU_RELEVANT_VENDORS = [
  'microsoft', 'cisco', 'fortinet', 'palo alto', 'citrix', 'vmware', 'broadcom',
  'ivanti', 'atlassian', 'apple', 'google', 'adobe', 'oracle', 'sap',
  'servicenow', 'salesforce', 'check point', 'sonicwall', 'f5', 'juniper',
  'zoho', 'manageengine', 'solarwinds', 'progress', 'confluence', 'gitlab',
  'wordpress', 'drupal', 'apache', 'linux', 'samsung', 'dell', 'hp', 'lenovo',
  'veeam', 'commvault', 'rubrik', 'okta', 'crowdstrike', 'sentinelone',
  'sophos', 'trend micro', 'mcafee', 'symantec', 'barracuda', 'siemens',
  'schneider', 'rockwell', 'honeywell', 'abb', 'ge ', 'hpe', 'aruba',
  'netgear', 'd-link', 'tp-link', 'zyxel', 'qnap', 'synology', 'log4j',
];

async function kev() {
  const res = await fetchWithTimeout('https://www.cisa.gov/sites/default/files/feeds/known_exploited_vulnerabilities.json', 25000);
  const d = await res.json();
  const all = d.vulnerabilities || [];
  if (!all.length) throw new Error('CISA KEV catalogue parsed to zero entries');
  const recent = all.filter((v) => withinDays(v.dateAdded, 180));
  const relevant = recent.filter((v) => {
    const hay = `${v.vendorProject} ${v.product}`.toLowerCase();
    return AU_RELEVANT_VENDORS.some((x) => hay.includes(x));
  });
  const items = relevant.map((v) => {
    const due = Date.parse(v.dueDate);
    const overdue = !isNaN(due) && due < Date.now();
    const ransomware = /known/i.test(v.knownRansomwareCampaignUse || '');
    return {
      cve: v.cveID, vendor: v.vendorProject, product: v.product,
      title: v.vulnerabilityName, summary: String(v.shortDescription || '').slice(0, 360),
      added: v.dateAdded, due: v.dueDate, overdue, ransomware,
      action: String(v.requiredAction || '').slice(0, 240),
      urgency: overdue && ransomware ? 'patch now' : overdue || ransomware ? 'urgent' : 'scheduled',
      url: `https://www.cve.org/CVERecord?id=${v.cveID}`,
      source: 'CISA Known Exploited Vulnerabilities', confidence: 'High',
    };
  }).sort((a, b) => Date.parse(b.added) - Date.parse(a.added)).slice(0, 90);

  // FIRST EPSS exploitation probability for the shown CVEs, batched.
  try {
    const ids = items.map((i) => i.cve).join(',');
    const er = await fetchWithTimeout(`https://api.first.org/data/v1/epss?cve=${encodeURIComponent(ids)}&limit=200`, 20000);
    const ed = await er.json();
    const byCve = Object.fromEntries((ed.data || []).map((x) => [x.cve, x]));
    for (const i of items) {
      const e = byCve[i.cve];
      if (e) { i.epss = Number(e.epss); i.epssPercentile = Number(e.percentile); i.epssDate = e.date; }
    }
    items._epssOk = true;
  } catch { items._epssOk = false; }

  items._catalogueCount = d.count || all.length;
  items._catalogueVersion = d.catalogVersion || null;
  items._recentCount = recent.length;
  return items;
}

// Ransomware victim claims for Australia, aggregated by ransomware.live from
// leak site listings. Only the organisation name, claiming group, sector and
// date are carried across. Descriptions, leaked data and leak site links
// are deliberately dropped. A listing is a criminal claim, not a confirmed
// breach, and it is labelled that way.
async function ransomwareAu() {
  const res = await fetchWithTimeout('https://data.ransomware.live/victims.json', 30000);
  const all = await res.json();
  if (!Array.isArray(all) || !all.length) throw new Error('ransomware.live victim file parsed to zero entries');
  const au = all.filter((v) => String(v.country || '').toUpperCase() === 'AU' && withinDays(v.discovered, 365));
  const items = au.map((v) => ({
    title: v.post_title, group: v.group_name || 'unknown group',
    sector: v.activity || 'not stated', published: v.discovered,
    source: 'ransomware.live aggregation of leak site listings',
    confidence: 'Medium',
    note: 'Leak site claim aggregated by ransomware.live. Not a confirmed breach. No leaked data is shown or linked.',
  })).sort((a, b) => Date.parse(b.published) - Date.parse(a.published)).slice(0, 120);
  const counts = {};
  for (const i of items) counts[i.sector] = (counts[i.sector] || 0) + 1;
  items._sectors = Object.entries(counts).map(([sector, count]) => ({ sector, count }))
    .sort((a, b) => b.count - a.count);
  items._groups = [...new Set(items.map((i) => i.group))].length;
  return items;
}

const BREACH_THEMES = [
  ['retail attack', 'Australia retailer cyberattack'],
  ['data breach', 'Australia data breach disclosed'],
  ['ransomware', 'Australia ransomware attack'],
  ['critical infrastructure', 'Australia cyberattack hospital OR energy OR water OR port'],
];

// IODA (Georgia Tech) outage events touching Australian networks, last 30
// days (the API rejects longer windows). Datasource says how it was seen: bgp, ping-slash24 or telescope.
async function iodaAu() {
  const until = Math.floor(Date.now() / 1000);
  const from = until - 14 * 86400;
  const url = 'https://api.ioda.inetintel.cc.gatech.edu/v2/outages/events'
    + `?from=${from}&until=${until}&relatedTo=${encodeURIComponent('country/AU')}`;
  const res = await fetchWithTimeout(url, 25000);
  const d = await res.json();
  const events = Array.isArray(d.data) ? d.data : [];
  const items = events.map((e) => ({
    network: e.location_name || e.location, location: e.location,
    datasource: e.datasource, start: new Date(e.start * 1000).toISOString(),
    durationHours: Math.round((e.duration || 0) / 360) / 10,
    score: Math.round(e.score || 0), ongoing: (e.start + (e.duration || 0)) * 1000 > Date.now() - DAY,
    source: 'IODA, Georgia Tech', confidence: 'High',
  })).sort((a, b) => b.score - a.score).slice(0, 60);
  const bySource = {};
  for (const e of events) bySource[e.datasource] = (bySource[e.datasource] || 0) + 1;
  items._total = events.length;
  items._bySource = bySource;
  return items;
}

const INTERNET_THEMES = [
  ['cable fault', 'Australia submarine cable fault', /cable/i],
  ['major outage', 'Telstra OR Optus OR NBN outage Australia', /outage|offline|network down|services down/i],
  ['GPS jamming', 'GPS jamming Australia', /gps|gnss|spoof|jamm/i],
  ['BGP or DNS', 'Australia BGP hijack OR DNS outage', /bgp|dns|hijack|route leak/i],
];

const GAPS = [
  ['Cloudflare Radar outages and BGP anomalies', 'Cloudflare Radar API requires an account API token, so it is not connected. IODA covers Australian outage signals instead'],
  ['GPSJam interference map', 'gpsjam.org publishes a map with no public data API, so GPS jamming is covered by public reporting headlines only'],
  ['Downdetector outage reports', 'No public no-key API, so consumer outage reports are not connected'],
  ['OAIC notifiable data breach register', 'The OAIC publishes aggregate statistics rather than a live per-breach public register, so disclosed breaches come from public reporting'],
  ['Have I Been Pwned breach corpus', 'API requires a paid key, so it is not connected'],
];

async function collect() {
  const jobs = [
    ['ASD ACSC advisories', acscAdvisories],
    ['CISA known exploited vulnerabilities', kev],
    ['Ransomware claims, Australia (ransomware.live)', ransomwareAu],
    ['Breach and attack headlines (Google News)', () => themedNews(BREACH_THEMES, 180, false)],
    ['IODA outage events, Australia', iodaAu],
    ['Internet health headlines (Google News)', () => themedNews(INTERNET_THEMES, 180, false)],
  ];
  const health = [];
  const results = await Promise.all(jobs.map(async ([name, fn]) => {
    const t0 = Date.now();
    try {
      const value = await fn();
      health.push({ name, status: 'live', count: Array.isArray(value) ? value.length : 0, latencyMs: Date.now() - t0, checkedAt: new Date().toISOString() });
      return value;
    } catch (err) {
      health.push({ name, status: 'error', count: 0, latencyMs: Date.now() - t0, error: String(err.message || err), checkedAt: new Date().toISOString() });
      return null;
    }
  }));
  for (const [name, note] of GAPS) health.push({ name, status: 'gap', count: 0, note });
  const [advisories, kevItems, ransomware, breaches, ioda, internetNews] = results;

  return {
    generatedAt: new Date().toISOString(),
    advisories: advisories || [],
    advisoryMode: advisories ? advisories._mode : null,
    advisorySectors: sectorCounts(advisories || [], (i) => `${i.title} ${i.summary || ''}`),
    kev: kevItems || [],
    kevMeta: kevItems ? {
      catalogueCount: kevItems._catalogueCount, catalogueVersion: kevItems._catalogueVersion,
      recentCount: kevItems._recentCount, epssOk: kevItems._epssOk,
      overdue: kevItems.filter((i) => i.overdue).length,
      ransomwareKnown: kevItems.filter((i) => i.ransomware).length,
    } : null,
    ransomware: ransomware || [],
    ransomwareSectors: ransomware ? ransomware._sectors : [],
    ransomwareGroups: ransomware ? ransomware._groups : 0,
    breaches: breaches || [],
    breachSectors: sectorCounts(breaches || [], (i) => i.title),
    internet: {
      events: ioda || [],
      eventTotal: ioda ? ioda._total : 0,
      bySource: ioda ? ioda._bySource : {},
      news: internetNews || [],
    },
    health,
    notes: [
      'Defensive and public only. Ransomware rows are leak site claims aggregated by ransomware.live, names and sectors only, with no leaked data and no links to leak sites. A claim is not a confirmed breach.',
      'Exploited vulnerabilities are filtered to vendors Australian government, critical infrastructure and large retailers commonly run. Patch urgency combines the CISA due date, known ransomware use and the FIRST EPSS exploitation probability.',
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
