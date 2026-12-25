# Resilience OS

A live map of Australia's hazards, links and cascading risk.

Australia-only, Palantir-like live intelligence surface — built to help government, defence and emergency-response thinking. Public data only. Unofficial demo, not an official warning source.

## Core principle

Graphs, links and live data first — not a chatbot. AI is the correlation and link-finder in the background: it surfaces convergence, cascades and recommended actions with evidence, sources and confidence.

## What it does

- **God-view map** — fires, floods, storms, earthquakes, warnings, roads, power, ports, airports, rail, cables, radar, rivers, air quality, news/OSINT and narrative layers
- **Entity graph** — towns, hospitals, roads, bridges, ports, airports, agencies and hazards as nodes; dependencies and impact paths as links
- **Resilience index** — per state/region, fused signals with score breakdowns
- **Correlation alerts** — convergence, velocity spikes, cascade risk and recovery
- **Live feed** — timestamped, source-cited, with corroboration status
- **Cascade / what-if simulator** — what fails next, in what order, and who gets cut off
- **Logistics planner** — ports, airports, routes and supplies for Australia/Pacific relief
- **Search and rescue** — probability heatmap and weather window
- **Narrative radar** — public aggregate trends only, no private-person tracking
- **Situation brief** — auto-generated top risks and changes

## Design

Extremely detailed, command-centre density: live ticker, command search, toggleable layers, clickable node dossiers, correlation alerts, charts, feed health, and a source + timestamp on every panel.

## Status

- **v1 live (25 Dec 2026)** as a Muse Space: dense Australia-only command centre, 11 toggleable layers, entity graph with 58 cities/ports/airports/hospitals/agencies linked to live hazards, map view, clickable dossiers, resilience index, correlation alerts, AI situation brief, live feed, incidents chart, feed health, and cascade/logistics/search-and-rescue/narrative modules.
- **Real public data:** NSW RFS, VicEmergency, USGS earthquakes, Open-Meteo capital weather/air quality and ABC News, refreshing every 30 minutes.
- **v1.1 (25 Dec 2026):** Hybrid view overlays the entity graph (nodes + dependency/hazard links) on a real dark Australia basemap with state boundaries, plus Map and Graph views, legend, reset view, and a bundled-boundary SVG fallback if tiles can't load. New national layers: Geoscience Australia DEA satellite fire hotspots (24h, heat layer) and Digital Atlas agency-mapped fire extents (polygons), weather expanded to 24 places, Fires feed tab, signals-by-state chart, hotspot/extent dossiers and correlation rules.
- **Honest gaps:** QLD/WA/SA/TAS/NT/ACT warning feeds and direct BOM re-probed 25 Dec 2026 and still have no usable public endpoint (WA restricted, SA feed file unavailable, NT bot-blocked, BOM API blocked) — shown as gaps in Feed Health rather than faked. National hotspots/extents give those jurisdictions a real fire picture, labelled as detections/extents, not warnings.

## Roadmap

1. Connect the missing state/territory incident feeds and direct BOM warnings
2. More layers, denser graph, deeper dossiers
3. Stronger cascade simulation and logistics routing
4. Progressive updates tracked in this repository

## Tracking

Built in Muse, with progress progressively pushed here so the spec, design decisions and changelog are not lost. The live Space is versioned in Muse; this repository is the public project record.
