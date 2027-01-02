# SE3 Depot Lab

[Open the dashboard](https://se3-truck-depot-v2x.logasubramaniyan-rs.workers.dev) · [Dispatch](https://se3-truck-depot-v2x.logasubramaniyan-rs.workers.dev/dispatch) · [Economics](https://se3-truck-depot-v2x.logasubramaniyan-rs.workers.dev/economics) · [Resilience and MPC](https://se3-truck-depot-v2x.logasubramaniyan-rs.workers.dev/resilience) · [Methodology](https://se3-truck-depot-v2x.logasubramaniyan-rs.workers.dev/methodology)

How much can ten regional electric trucks reduce their depot's peak demand? What happens when they leave during an outage? This independent study combines historical Swedish SE3 prices and estimated solar output with synthetic routes in Uppsala. Each week has 672 quarter-hours and 70 departures.

![Winter results for a 1 MW depot](docs/overview-1440.png)

## Findings for the selected January week

With a 1 MW connection, no stationary battery and wear priced at 0.80 SEK/kWh, shifting charging cuts peak import by 55%. Adding bidirectional charging saves a further 12.02 SEK before reserve payments. Most of the estimated gain in the reserve case depends on the assumed capacity price and acceptance. Charging equipment investment is excluded.

| Strategy | Grid-connected cost, SEK | Peak kW | Estimated FCR-D credit, SEK | Truck output kWh | Unserved kWh in separate 4 h test |
|---|---:|---:|---:|---:|---:|
| Immediate | 77,784.93 | 1,000.0 | 0 | 0 | 291.2 |
| Smart V1G | 39,071.09 | 446.6 | 0 | 0 | 291.2 |
| V2G | 39,059.07 | 446.6 | 0 | 93.8 | 197.5 |
| V2G + FCR-D | 33,409.28 | 458.1 | 5,768.5 | 18.7 | 197.5 |

The simulated Wednesday outage runs from 07:00 to 11:00. All trucks are away by 08:15. Both bidirectional strategies serve the full 300 kWh load with the optional 500 kWh stationary battery. All departures meet the 80% target even without it. The model assumes advance warning and island-capable equipment.

The rolling V1G benchmark costs 41,033.35 SEK with accurate 24-hour prices and 41,750.27 SEK with seeded forecast noise. The 716.92 SEK difference isolates the noise effect in one simulation. The gap to full foresight also reflects terminal constraints. No annual savings or qualification for reserve markets are inferred.

## Research lab

[Explore five experiments](https://se3-truck-depot-v2x.logasubramaniyan-rs.workers.dev/hub) · [Methods, equations and related papers](docs/experiments.md)

The extension compares feeder demand, energy sharing between three operators, 576 individual activation windows, 36 paired overnight trials and battery wear under a road-load model. In January, targeting the lowest combined feeder peak added 3,689 SEK to the depot bill. A separate buffered charging test met all 180 departure targets at a 400 kW limit. Both are simulations.

![Feeder comparison](docs/hub-1440.png)

## Reproduce

Use Python 3.11 in a virtual environment and Node 24 with npm. Chrome is needed for smoke tests. The cached data and checked-in schedules support offline runs after dependency installation.

```sh
python -m pip install -r engine/requirements.txt
python -m pytest -q
python -m engine.export
python -m engine.hub
cd web
npm ci
npm run build
npm run smoke
npm run preview
```

Open the local address reported by Vite. Skip the Python commands to explore the existing data. The build is a static site served over HTTP. CSV and JSON downloads contain the active solver dispatch. Economics sliders only rescore saved schedules.

```mermaid
flowchart LR
  A[SE3 + solar snapshot] --> C[Python / HiGHS]
  B[Synthetic fleet + tariffs] --> C
  C --> D[Tests and per-run validation]
  D --> E[Static JSON]
  E --> F[React + ECharts]
  F --> G[Cloudflare Worker assets]
```

The exporter runs pytest first, validates all 216 distinct dispatches and four rolling runs, then writes a manifest and 12 scenario files. Immediate and V1G results are shared across wear and storage selections. Baseline data is approximately 0.85 MB gzipped. The browser requests the selected season and connection only, with both outage states.

- [Assumptions, economics, verification and limitations](DECISIONS.md)
- [Input URLs, retrieval times and checksums](engine/data_cache/sources.json)
- [Fleet](engine/config/depot.json) and [tariff cases](engine/config/tariffs.json)
- [Desktop dispatch](docs/dispatch-1440.png) and [mobile overview](docs/overview-390.png)
- [References and equations](web/src/Method.tsx)

## Data refresh and deployment

Run `python -m engine.fetch_data` from the root to refresh the snapshot using curl, then rerun both exporters. Keep the original snapshot when comparing model changes. Run `python -m engine.pvgis` for an optional historical solar comparison. PVGIS reported maintenance at the time of this release. The comparison never replaces weather for the 2026 weeks.

The project uses the cf CLI and [cloudflare.config.ts](web/cloudflare.config.ts). For direct deployment from web after verification, run `cf deploy dist --dry-run` and `cf deploy dist`. This creates a static Worker with SPA fallback. The [workflow](.github/workflows/deploy.yml) verifies pushes and pull requests. Add CLOUDFLARE_ACCOUNT_ID and a scoped CLOUDFLARE_API_TOKEN to GitHub Actions repository secrets to enable publishing from main. The currently published site works independently of these secrets.

Independent engineering study by Logasubramaniyan Raja Shanmugam. No commercial fleet or university data is represented.
