# Seattle Curbwise

A clean, independent rebuild of the Seattle parking project. The former implementation lives in the parent project's `.archive/` folder and is not used by this application.

## Current release

- A-to-B trip planning from the Puget Sound region to Seattle, with selectable address matches and street-address verification.
- Nearby paid street-side parking from the official SDOT Blockface service.
- Full-stay estimates across time-of-day prices, Seattle timezone handling, and time-limit checks.
- Driving estimates without traffic, subject to road-name and snapping checks; manual arrival mode when routing is unavailable.
- City rate map, up to three neighborhood comparisons, time-of-day controls, individual block inspection, filtered CSV export, and visible source-quality gaps.
- No live availability or trained occupancy model. Published paid-space counts are capacity, not vacancies.

## Run locally

Node 22.13+ and npm are required for the site. The data synchronizer and tests use native TypeScript support (Node 22.18+; tested with Node 26).

```sh
npm install
npm run dev
npm test
npm run data:sync
npm run build
```

The app refreshes its validated snapshot on use after six hours. A failed refresh preserves the last accepted snapshot. Prices are withheld if either the source-edit timestamp or retrieval timestamp exceeds seven days. The bundled snapshot supports cold starts without inventing data.

## Deliberate reliability boundaries

This is a pilot, not an approved city decision system. No SLA is provided by the public geocoder, route service, or map tiles. Production use needs supported provider agreements, monitoring, operational ownership, accessibility review, load testing, and a city field-validation process.

The search checks at most 40 nearest mapped block sides in the selected radius and displays up to 12, putting complete estimates first. Prices are estimates excluding payment-provider fees. Peak restrictions, permit areas, Uptown event pricing, holidays, Sundays, missing schedules, and missing time limits suppress estimates. This conservative policy can withhold otherwise usable parking. Posted signs and temporary closures always require an on-site check. Garages and accessible-space suitability are not covered.

Geocoding ambiguity is rejected instead of silently choosing a distant equally scored result. Driving routes must snap within 50 metres of the expected street; this does not establish legal access to a particular side or confirm current traffic restrictions. Walking distance is explicitly straight-line distance.

Trips are not stored in a database; Esri, FOSSGIS / OSRM, OpenStreetMap and hosting infrastructure can retain operational logs. Do not enter sensitive locations.

## Availability model contract and release gates

Target: probability of at least one legal space near the destination at arrival, with a stated horizon, coverage area, and freshness. No model is trained in this release because payment records alone are not physical occupancy labels.

Before release: obtain ground-truth occupancy and capacity observations; document sampling bias; define time and geography holdouts; compare a time-of-week baseline with calibrated supervised models; assess calibration, Brier score, precision of high-confidence recommendations, coverage and errors by neighborhood/horizon; evaluate weather and event features only when available at prediction time; perform a monitored field pilot. Choose the simplest candidate meeting pre-agreed operational thresholds. Abstain on stale data, low support or distribution shifts. Do not claim accuracy before these gates pass.

## Sources

- SDOT Blockface: https://services.arcgis.com/ZOyb2t4B0UYuYNYH/ArcGIS/rest/services/Blockface/FeatureServer/1
- City parking rates: https://www.seattle.gov/transportation/projects-and-programs/programs/parking-program/paid-parking-information/street-parking-rates
- Holiday rules: https://www.seattle.gov/transportation/projects-and-programs/programs/parking-program/paid-parking-information/free-parking-days
- Esri World Geocoding service; OSRM public demo routing; OpenStreetMap tiles and attribution.

The data synchronizer checks pagination completeness, unique identifiers, rate values and geometry. Records lacking geometry are quarantined and counted in the city view. Atomic writes prevent replacing the last valid snapshot with a partial download.

## Trip recovery and validation

Departure searches use FOSSGIS routing with the OSRM demo as a backup. A provider outage returns nearby inventory with unknown arrival, plus a manual arrival recovery control. It never substitutes departure time for missing arrival time. Leave-now is calculated at submission; explicit dates are read from the submitted form. Known shorter time limits exclude blocks before routing. Address inputs discard superseded responses and require selecting a candidate. Numeric street addresses are resolved separately to avoid inconsistent landmark coordinates.

Automated checks cover complete-stay pricing, clock transitions, selected-address preservation, provider outages, service-area bounds, candidate deduplication and city statistics. Manual interface checks cover address selection and the arrival-time form. Public routing remains best-effort; a production service needs supported provider agreements.


Trip preferences now default to a 200 m maximum walk, adjustable from 50–1,500 m, and a 15-minute-step stay slider. Walking distances use the FOSSGIS pedestrian network plus endpoint offsets; failed walking checks are excluded with an explanation. Known longer walks are excluded without increasing the user's threshold. Walking time uses a transparent 60 m/min assumption, not a behavioral model or accessibility certification. Closest-first ranks pedestrian distance before price completeness. Known non-parking, unknown-limit, and too-short blocks are excluded. Selecting a result automatically loads driving and optional pedestrian geometry.

The official Curb Space Categories layer (FeatureServer/6) supplies an orange loading-zone overlay. In-service passenger, commercial, and mixed loading segments remain separate from ordinary parking. Published inventory limits do not establish active hours or permission; signs must be checked. Results still refer to paid block sides, not individual available bays.
