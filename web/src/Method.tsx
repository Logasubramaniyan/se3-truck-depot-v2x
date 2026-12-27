import katex from "katex";
import "katex/dist/katex.min.css";
import type { Manifest } from "./types";
const refs = [
  [
    "Wallberg et al. · Negative correlation peak shaving in Uppsala",
    "10.1016/j.apenergy.2024.124082",
  ],
  [
    "Mattos et al. · Voltage control with V2G in low-voltage networks",
    "10.1049/gtd2.13066",
  ],
  [
    "Mattos et al. · Smart charging with load forecasts and spot prices",
    "10.1016/j.segan.2026.102381",
  ],
  [
    "Scheduled fleets · MILP, degradation and price arbitrage",
    "10.1109/OJIES.2025.3613601",
  ],
];
function MathLine({ text }: { text: string }) {
  return (
    <div
      className="math"
      dangerouslySetInnerHTML={{ __html: katex.renderToString(text) }}
    />
  );
}
export default function Method({ meta }: { meta: Manifest }) {
  return (
    <>
      <section className="panel">
        <h2>Scope and data</h2>
        <p>
          Independent research sandbox for Uppsala, Sweden. Ten synthetic
          regional trucks repeat the same routes every day. No operator data,
          university endorsement or market qualification is implied.
        </p>
        <div className="table">
          <table>
            <thead>
              <tr>
                <th>Quantity</th>
                <th>Model input</th>
                <th>Basis</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>Stockholm time</td>
                <td>12–18 Jan and 13–19 Jul 2026</td>
                <td>672 intervals each</td>
              </tr>
              <tr>
                <td>SE3 spot · SEK/kWh</td>
                <td>Quarter-hour import and export price</td>
                <td>
                  <a href="https://www.elprisetjustnu.se/elpris-api">
                    Elpriset just nu
                  </a>
                </td>
              </tr>
              <tr>
                <td>Uppsala solar</td>
                <td>250 kWp · 30° south · 14% losses</td>
                <td>
                  <a href="https://open-meteo.com/en/docs/historical-weather-api">
                    Open-Meteo
                  </a>{" "}
                  ·{" "}
                  <a href="https://creativecommons.org/licenses/by/4.0/">
                    CC BY 4.0
                  </a>
                </td>
              </tr>
              <tr>
                <td>Truck battery · charger</td>
                <td>480 / 640 kWh · 150 / 200 kW</td>
                <td>
                  <a href="https://www.scania.com/uk/en/home/products/trucks/battery-electric-trucks/electric-truck-specifications.html">
                    Scania
                  </a>{" "}
                  ·{" "}
                  <a href="https://www.volvotrucks.com/en-en/trucks/electric/volvo-fh-aero-electric.html">
                    Volvo
                  </a>{" "}
                  context
                </td>
              </tr>
              <tr>
                <td>Consumption</td>
                <td>1.20 kWh/km · +15% winter</td>
                <td>Assumed</td>
              </tr>
              <tr>
                <td>Truck SoC</td>
                <td>10–95% · departure ≥80%</td>
                <td>Start and end at 80%</td>
              </tr>
              <tr>
                <td>Stationary storage</td>
                <td>500 kWh · 250 kW · 10–90%</td>
                <td>V2G modes · start and end at 50%</td>
              </tr>
              <tr>
                <td>Charge and discharge</td>
                <td>94% each · 88.36% round trip</td>
                <td>All batteries</td>
              </tr>
              <tr>
                <td>Peak rates · SEK/kW/month</td>
                <td>50 general + 85 winter</td>
                <td>
                  <a href="https://www.vattenfalleldistribution.se/foretag/abonnemang-och-avgifter/avtal-och-elnatsavgift/abonnemang-och-priser/effektabonnemang-80a-och-hogre/">
                    Vattenfall
                  </a>{" "}
                  ·{" "}
                  <a href="https://www.ellevio.se/abonnemang/elnatspriser-foretag/effektabonnemang/">
                    Ellevio
                  </a>{" "}
                  context
                </td>
              </tr>
              <tr>
                <td>Transfer · SEK/kWh</td>
                <td>0.10 general · 0.42 winter peak</td>
                <td>Illustrative rates</td>
              </tr>
              <tr>
                <td>FCR-D up / down</td>
                <td>5.5 / 3.5 EUR/MW/h · 11 SEK/EUR</td>
                <td>Assumed capacity prices</td>
              </tr>
            </tbody>
          </table>
        </div>
        <p>
          Data retrieved {meta.retrieved.slice(0, 10)}. PVGIS was unavailable.
          Solar output uses hourly mean tilted irradiance at 59.86° N, 17.64° E
          multiplied by 250 × 0.86 / 1,000. Each hourly timestamp supplies the
          four preceding quarter-hours.{" "}
          <a href="https://github.com/Logasubramaniyan/se3-truck-depot-v2x/blob/main/engine/data_cache/sources.json">
            Snapshot provenance
          </a>
        </p>
        <details>
          <summary>View synthetic routes</summary>
          <div className="table">
            <table>
              <thead>
                <tr>
                  {[
                    "Truck",
                    "Battery kWh",
                    "Charger kW",
                    "Leave",
                    "Return",
                    "km/day",
                  ].map((x) => (
                    <th key={x}>{x}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {meta.settings.trucks.map((t) => (
                  <tr key={t.id}>
                    {[t.id, t.kwh, t.kw, t.leave, t.return, t.km].map(
                      (x, i) => (
                        <td key={i}>{x}</td>
                      ),
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      </section>
      <section className="panel">
        <h2>Dispatch model</h2>
        <p>
          Immediate charging follows truck ID order within the connection limit.
          Smart V1G shifts charging. V2G adds discharge and optional stationary
          storage. The fourth strategy also holds paired FCR-D capacity. HiGHS
          solves the sparse dispatch problem offline.
        </p>
        <h3>Weekly objective · SEK</h3>
        <MathLine text="\min\;\Delta t\sum_t[(\pi_t+f_t)I_t-\pi_t X_t+c\sum_v d_{vt}+100s_t]+\frac{7}{30}(50M+85M_w)-R" />
        <p>
          Interval length is 0.25 h. Import I pays spot π plus transfer f.
          Export X earns spot. The wear penalty c applies to AC discharge d.
          Unserved load s costs 100 SEK/kWh. M and the winter peak M_w are
          quarter-hour maxima across all hours and winter weekdays 06:00–22:00
          respectively. Monthly peaks are prorated. Taxes, fixed charges and
          capital cost are excluded.
        </p>
        <h3>Bus balance and battery state</h3>
        <MathLine text="I_t-X_t+PV_t+s_t+\sum_v d_{vt}=75+\sum_v q_{vt},\qquad 0\le I_t,X_t\le \alpha_t G" />
        <MathLine text="E_{v,t+1}=E_{vt}+\Delta t(0.94q_{vt}-d_{vt}/0.94)-E^{trip}_{vt}" />
        <MathLine text="0\le q_{vt}\le a_{vt}P_v u_{vt},\quad 0\le d_{vt}\le a_{vt}P_v(1-u_{vt}),\quad u_{vt}\in\{0,1\}" />
        <p>
          Only parked trucks can exchange power. Trip energy is subtracted at
          departure. The solver adds binary direction constraints if relaxed
          flows overlap. The grid factor α drops to zero during the Wednesday
          outage. Solar can be curtailed. The depot load is 75 kW.
        </p>
        <h3>Hourly reserve readiness</h3>
        <MathLine text="R=\sum_h (5.5+3.5)\times11\times r_h/1000,\qquad r_h=0\;\text{or}\;r_h\ge100\;\mathrm{kW}" />
        <MathLine text="\max(q_{vt},d_{vt})+1.2r_{vh}\le P_v,\qquad \min(E_{vt}-E_v^{min},E_v^{max}-E_{vt})\ge r_{vh}/(3\eta_d)" />
        <p>
          Equal up and down offers use a conservative 20% additional power
          margin in both directions. Each asset remains connected for the hour
          plus 30 minutes. We check energy for 20 minutes of full response, and
          grid headroom over the same extended window. The solver withdraws
          sub-minimum offers and resolves. This screening heuristic can miss a
          better combination of eligible bids.
        </p>
        <p>
          The estimate assumes full acceptance with no activation. It excludes
          recovery trajectories, metering, prequalification, BSP fees and
          activation costs. See Svenska kraftnät on{" "}
          <a href="https://www.svk.se/aktorsportalen/bidra-med-reserver/om-olika-reserver/fcr-d-upp/">
            FCR-D up
          </a>
          ,{" "}
          <a href="https://www.svk.se/aktorsportalen/bidra-med-reserver/om-olika-reserver/fcr-d-ned/">
            down
          </a>{" "}
          and{" "}
          <a href="https://www.svk.se/aktorsportalen/bidra-med-reserver/fragor-och-svar-om-reserver/fcr/kan-ler-buda-hela-sin-kapacitet-pa-fcr-marknaderna/">
            limited energy reservoirs
          </a>
          .
        </p>
      </section>
      <section className="panel refs">
        <h2>Research context</h2>
        <ul>
          {refs.map(([name, doi]) => (
            <li key={doi}>
              <a href={"https://doi.org/" + doi}>{name}</a>
            </li>
          ))}
        </ul>
        <p>
          <a href="https://sites.mdu.se/resilient/en/resilient/research-projects">
            RESILIENT research projects
          </a>{" "}
          · ELOGE, HiPeGrids and SHORTS provide context for work on logistics
          hubs, grid support and resilience.
        </p>
        <h3>Questions for future work</h3>
        <ul>
          <li>
            How do late arrivals and correlated forecast errors change credible
            bids?
          </li>
          <li>
            Can hardware-in-the-loop tests validate frequency response and
            island transitions?
          </li>
          <li>
            How would nonlinear ageing and feeder voltage limits change
            dispatch?
          </li>
          <li>
            How should operators share reserve income and the cost of missed
            deliveries?
          </li>
        </ul>
      </section>
    </>
  );
}
