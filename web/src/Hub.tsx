import { useEffect, useState } from "react";
import { Chart, line, axis, y, zoom } from "./Chart";
import { labels, type Week } from "./types";
type Call = { kw: number; recovery: number; baseline: number };
type Result = { cost: number; peak: number; missed: number; shortfall: number };
const modes = ["Immediate", "Rolling", "Buffered", "Oracle"] as const;
type Study = {
  grid: {
    external: number[];
    rows: {
      cost: number;
      peak: number;
      site: number;
      correlation: number;
      coincident: number;
      net: number[];
      total: number[];
    }[];
  };
  sharing: {
    costs: number[];
    exchange: number[];
    peaks: number[];
    individual: number[];
    allocation: number[];
    flows: number[][];
    shared: number[];
    independent: number[];
  };
  events: Record<string, { up: Call[]; down: Call[] }>;
  trials: (Record<(typeof modes)[number], Result> & {
    arrivalMAE: number;
    loadMAE: number;
    energyMAE: number;
  })[];
  vehicles: {
    energy: number[];
    solar: number[];
    mass: number[];
    speed: number[];
    original: number[];
    rows: {
      name: string;
      bill: number;
      wear: number;
      discharge: number;
      efc: number;
      stress: number;
    }[];
  };
};
const tabs = ["Feeder", "Sharing", "Flexibility", "Forecasts", "Battery"];
const palette = ["#067568", "#cf6327", "#4152ac", "#657989"];
const f = (n: number, d = 1) =>
  n.toLocaleString("en-GB", {
    maximumFractionDigits: d,
    minimumFractionDigits: d,
  });
const sum = (a: number[]) => a.reduce((x, y) => x + y, 0);
const avg = (a: number[]) => sum(a) / a.length;
function table(head: string[], rows: (string | number)[][]) {
  return (
    <div className="table">
      <table>
        <thead>
          <tr>
            {head.map((h) => (
              <th key={h}>{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i}>
              {r.map((v, j) => (
                <td key={j}>{typeof v === "number" ? f(v) : v}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
export default function Hub({
  w,
  season,
  change,
}: {
  w: Week;
  season: string;
  change: (s: "winter" | "summer") => void;
}) {
  const [data, set] = useState<Record<string, Study>>(),
    [error, fail] = useState(false),
    [tab, show] = useState(0),
    [duration, choose] = useState("60"),
    [level, select] = useState(3);
  useEffect(() => {
    fetch("/data/hub.json")
      .then((r) => r.json())
      .then(set)
      .catch(() => fail(true));
  }, []);
  if (!data)
    return (
      <p>
        {error ? "Study unavailable. Reload to retry." : "Loading studies…"}
      </p>
    );
  const { grid, sharing: s, events, trials: t, vehicles: v } = data[season],
    g = grid.rows,
    r = g[level],
    e = events[duration],
    hours = e.up.map((_, i) => String(i).padStart(2, "0") + ":00");
  const names = ["Cost only", "33%", "67%", "Minimum peak"];
  const plot = (
    title: string,
    series: [string, number[]][],
    x = labels(w),
    unit = "kW",
    bar = false,
  ) => (
    <>
      <h3>{title}</h3>
      <Chart
        title={title}
        option={{
          xAxis: { ...axis(x), boundaryGap: bar },
          yAxis: y(unit),
          ...(x.length === 672
            ? {
                grid: { top: 55, left: 58, right: 24, bottom: 72 },
                dataZoom: zoom(-1),
              }
            : {}),
          series: series.map(([name, values], i) =>
            bar
              ? {
                  type: "bar",
                  name,
                  data: values,
                  itemStyle: { color: palette[i] },
                }
              : line(name, values, palette[i]),
          ),
        }}
      />
    </>
  );
  return (
    <div className="hub">
      <div className="row split">
        <div className="tabs">
          {tabs.map((name, i) => (
            <button key={i} aria-pressed={tab === i} onClick={() => show(i)}>
              {name}
            </button>
          ))}
        </div>
        <select
          aria-label="Study week"
          value={season}
          onChange={(ev) => change(ev.target.value as "winter" | "summer")}
        >
          <option value="winter">12–18 Jan 2026</option>
          <option value="summer">13–19 Jul 2026</option>
        </select>
      </div>
      <section className="panel" key={tab}>
        {tab === 0 && (
          <>
            <h2>What does a lower feeder peak cost?</h2>
            <p>
              Choose how much of the achievable peak reduction to request. The
              simulated feeder excludes this depot. The optimizer caps their
              combined demand and minimizes the weekly bill.
            </p>
            <div className="tabs">
              {names.map((n, i) => (
                <button
                  key={n}
                  aria-pressed={level === i}
                  onClick={() => select(i)}
                >
                  {n}
                </button>
              ))}
            </div>
            <p className="finding">
              {f(g[0].peak - r.peak)} kW less combined demand at peak for{" "}
              {f(r.cost - g[0].cost, 0)} SEK extra this week.
            </p>
            {plot("Combined feeder demand", [
              ["Selected", r.total],
              ["Cost only", g[0].total],
              ["Other loads", grid.external],
            ])}
            {table(
              [
                "Reduction target",
                "Bill · SEK",
                "Combined kW",
                "Depot kW",
                "Coincident kW",
                "Pearson r",
              ],
              g.map((a, i) => [
                names[i],
                a.cost,
                a.peak,
                a.site,
                a.coincident,
                f(a.correlation, 3),
              ]),
            )}
            <p>
              Coincident demand is depot net import when other loads peak.
              Negative correlation means the two profiles tend to move in
              opposite directions. A lower peak can still leave positive
              correlation.
            </p>
          </>
        )}
        {tab === 1 && (
          <>
            <h2>Can three operators share one connection?</h2>
            <p>
              Two fleets of five trucks share with a warehouse that owns 250 kWp
              of PV and a 500 kWh battery. Separate bills, one meter with
              unchanged schedules and joint optimization use the same equipment.
            </p>
            <p className="finding">
              Pooling saves {f(s.costs[0] - s.costs[2])} SEK. Metering alone
              accounts for {f(s.costs[0] - s.costs[1])} SEK.
            </p>
            {plot("Net power at each boundary", [
              ["Fleet A", s.flows[0]],
              ["Fleet B", s.flows[1]],
              ["Warehouse", s.flows[2]],
              ["Combined", s.shared],
            ])}
            {table(
              ["Arrangement", "Cost · SEK", "Internal kWh", "Billed peak kW"],
              ["Separate", "One meter", "Coordinated"].map((n, i) => [
                n,
                s.costs[i],
                s.exchange[i],
                s.peaks[i],
              ]),
            )}
            <p>
              Negative power supplies another site or the grid. Separate peaks
              are summed. The proposed allocation splits costs in proportion to
              each original bill.
            </p>
            {table(
              ["Operator", "Separate SEK", "Allocated SEK", "Saving SEK"],
              ["Fleet A", "Fleet B", "Warehouse"].map((n, i) => [
                n,
                s.individual[i],
                s.allocation[i],
                s.individual[i] - s.allocation[i],
              ]),
            )}
          </>
        )}
        {tab === 2 && (
          <>
            <h2>How long can trucks sustain a call?</h2>
            <p>
              Independent Wednesday starts against smart charging. Up reduces
              net import and can cross into export. Down increases import. Each
              truck must rejoin its original energy trajectory after recovery.
            </p>
            <label>
              Call duration{" "}
              <select
                aria-label="Call duration"
                value={duration}
                onChange={(ev) => choose(ev.target.value)}
              >
                {Object.keys(events).map((m) => (
                  <option key={m} value={m}>
                    {m} min
                  </option>
                ))}
              </select>
            </label>
            <p className="finding">
              At 07:00 the fleet can deliver {f(e.up[7].kw)} kW up for{" "}
              {duration} minutes. At 10:00 all trucks are away.
            </p>
            {plot(
              "Constant change from baseline by start time",
              [
                ["Up", e.up.map((a) => a.kw)],
                ["Down", e.down.map((a) => a.kw)],
              ],
              hours,
              "kW",
              true,
            )}
            <p>
              Recovery lasts eight hours after the next quarter-hour boundary.
              The last three columns show minimum achievable recovery peaks for
              the two directions and the original peak. Calls cannot be added
              together.
            </p>
            {table(
              [
                "Start",
                "Up kW",
                "Down kW",
                "After up kW",
                "After down kW",
                "Baseline kW",
              ],
              hours.map((h, i) => [
                h,
                e.up[i].kw,
                e.down[i].kw,
                e.up[i].recovery,
                e.down[i].recovery,
                e.up[i].baseline,
              ]),
            )}
          </>
        )}
        {tab === 3 && (
          <>
            <h2>Will a forecast error delay a departure?</h2>
            <p>
              18 paired overnight simulations with a 400 kW limit. Rolling
              control replans hourly. Buffered control aims to finish an hour
              early with 40 kW of extra forecast demand. The oracle sees the
              realized night.
            </p>
            <p className="finding">
              Mean absolute errors were {f(avg(t.map((a) => a.arrivalMAE)))}{" "}
              minutes on arrival, {f(avg(t.map((a) => a.energyMAE)))} kWh per
              truck and {f(avg(t.map((a) => a.loadMAE)))} kW of net site load.
            </p>
            {plot(
              "Departures below target by trial",
              modes.map((m) => [m, t.map((a) => a[m].missed)]),
              t.map((_, i) => String(i + 1)),
              "Trucks",
              true,
            )}
            {table(
              [
                "Policy",
                "SEK/night",
                "Mean peak kW",
                "Misses / 180",
                "Missing kWh/night",
              ],
              modes.map((m) => [
                m,
                avg(t.map((a) => a[m].cost)),
                avg(t.map((a) => a[m].peak)),
                String(sum(t.map((a) => a[m].missed))),
                avg(t.map((a) => a[m].shortfall)),
              ]),
            )}
            <p>
              Costs exclude missed service. A miss means any energy deficit
              greater than 0.0001 kWh at departure. Compare the size of the
              shortfall alongside the count.
            </p>
          </>
        )}
        {tab === 4 && (
          <>
            <h2>How sensitive is discharge to battery wear?</h2>
            <p>
              Route energy includes rolling resistance, aerodynamic drag,
              climbing, regenerative braking and auxiliaries. A 3 kWp roof per
              truck uses the depot irradiance as a proxy while away.
            </p>
            <p className="finding">
              The fleet needs {f(sum(v.energy))} kWh per day before roof
              generation. The roofs supply {f(sum(v.solar))} kWh across the
              week.
            </p>
            {plot(
              "Daily route energy before roof generation",
              [
                ["Distance rule", v.original],
                ["Road model", v.energy],
              ],
              v.energy.map((_, i) => "T" + (i + 1)),
              "kWh",
              true,
            )}
            {table(
              [
                "Control",
                "Bill SEK",
                "Wear SEK",
                "Export to bus kWh",
                "Fleet cycles",
                "Stress index",
              ],
              v.rows.map((a) => [
                a.name,
                a.bill,
                a.wear,
                a.discharge,
                f(a.efc, 2),
                f(a.stress, 2),
              ]),
            )}
            <p>
              Smart charging disables discharge. Flat wear costs 0.40 SEK/kWh.
              Health weighting increases the price for cold weather and lower
              assumed health. Fleet cycles sum equivalent full cycles over ten
              trucks. Stress sums weighted squared discharge depths. Neither
              estimates remaining life.
            </p>
            {table(
              ["Truck", "Mass kg", "Speed km/h", "Daily kWh", "Roof kWh/week"],
              v.energy.map((x, i) => [
                "T" + (i + 1),
                f(v.mass[i], 0),
                v.speed[i],
                x,
                v.solar[i],
              ]),
            )}
          </>
        )}
      </section>
      <p>
        Each study changes a different assumption. Feeder demand, operations,
        forecast errors and battery parameters are synthetic. Historical inputs
        cover only the two selected weeks.
      </p>
      <div className="row split">
        <a className="link" href="/data/hub.json" download>
          Download both weeks · JSON
        </a>
        <a
          className="link"
          href="https://github.com/Logasubramaniyan/se3-truck-depot-v2x/blob/main/docs/experiments.md"
        >
          Methods and papers ↗
        </a>
      </div>
    </div>
  );
}
