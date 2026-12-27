import { useState, type ReactNode } from "react";
import { Chart, line, axis, y, zoom, shade } from "./Chart";
import {
  type Run,
  type Week,
  type Bundle,
  type Manifest,
  type Costs,
  fmt,
  colors,
  labels,
  names,
  wears,
  getRuns,
} from "./types";

export function Dispatch({
  w,
  r,
  out,
  day,
  days,
  grid,
  index,
  I,
}: {
  w: Week;
  r: Run;
  out: boolean;
  day: number;
  days: ReactNode;
  grid: number;
  index: number;
  I: (i: number) => void;
}) {
  const x = labels(w),
    base = {
      grid: { top: 80, left: 62, right: 62, bottom: 64 },
      xAxis: axis(x),
      dataZoom: zoom(day),
    };
  const flow = (name: string, data: number[], color: string, sign = 1) =>
    line(
      name,
      data.map((a) => a * sign),
      color,
      {
        stack: "power",
        areaStyle: { opacity: 0.8 },
        lineStyle: { width: 0.6 },
      },
    );
  const state = ["Driving", "Parked", "Charging", "Discharging"],
    palette = ["#d9e3e7", "#a2b9c9", "#008475", "#e28c42"];
  return (
    <>
      <div className="row split sectionhead">
        <div className="tabs">
          {names.map((n, i) => (
            <button key={i} aria-pressed={i === index} onClick={() => I(i)}>
              {n}
            </button>
          ))}
        </div>
        {days}
      </div>
      <section className="panel">
        <h2>Depot power balance</h2>
        <p>
          Supply above zero, demand below. Drag the lower bar to inspect the
          same interval across all plots. Spot price uses the right axis.
        </p>
        <Chart
          group="dispatch"
          height={430}
          title="Stacked power flows and spot price"
          option={{
            ...base,
            yAxis: [y("kW"), { ...y("SEK/kWh"), splitLine: { show: false } }],
            series: [
              flow("Import", r.grid, "#396ebc"),
              flow("Solar", r.pv, "#e7aa3d"),
              flow("Truck output", r.supply, "#009e87"),
              flow("Storage output", r.bd, "#6e54af"),
              flow("Unserved", r.shed, "#cf4d40"),
              flow(
                "Depot",
                r.grid.map(() => 75),
                "#64748b",
                -1,
              ),
              flow("Trucks", r.charge, "#79accf", -1),
              flow("Storage input", r.bc, "#bfa3ec", -1),
              flow("Export", r.sell, "#3b756d", -1),
              line(
                "Grid limit",
                r.grid.map((_, t) => (out && t >= 220 && t < 236 ? 0 : grid)),
                "#cf4d40",
                {
                  lineStyle: { type: "dashed" },
                  markArea: out ? shade : undefined,
                },
              ),
              line("Spot", w.price, "#172831", {
                yAxisIndex: 1,
                lineStyle: { width: 1.6 },
              }),
            ],
          }}
        />
      </section>
      <section className="panel">
        <h2>Battery energy and reserve</h2>
        <p>
          Fleet charge includes vehicles on the road. Reserve is the offered
          capacity in each direction.
        </p>
        <Chart
          group="dispatch"
          title="State of charge and hourly reserve capacity"
          option={{
            ...base,
            yAxis: [
              { ...y("SoC %"), max: 100 },
              { ...y("kW"), splitLine: { show: false } },
            ],
            series: [
              line("Fleet", r.soc, colors[1]),
              ...(r.be.some(Boolean)
                ? [
                    line(
                      "Storage",
                      r.be.map((a) => a / 5),
                      colors[2],
                    ),
                  ]
                : []),
              line("FCR-D", r.bid, colors[3], {
                yAxisIndex: 1,
                areaStyle: { opacity: 0.14 },
                markArea: out ? shade : undefined,
              }),
            ],
          }}
        />
      </section>
      <section className="panel">
        <h2>Truck activity</h2>
        <p>
          Stockholm time · Each cell represents 15 minutes. CSV codes are D, P,
          C and V respectively.
        </p>
        <div className="row">
          {state.map((s, i) => (
            <span key={s}>
              <i style={{ background: palette[i] }} />
              {s}
            </span>
          ))}
        </div>
        <Chart
          group="dispatch"
          title="Availability and charge state by vehicle"
          height={370}
          option={{
            ...base,
            grid: { ...base.grid, top: 15 },
            xAxis: { ...axis(x), boundaryGap: true },
            yAxis: {
              type: "category",
              inverse: true,
              data: r.states.map(
                (_, i) => "T" + (i + 1).toString().padStart(2, "0"),
              ),
            },
            visualMap: {
              show: false,
              min: 0,
              max: 3,
              dimension: 2,
              inRange: { color: palette },
            },
            tooltip: {
              trigger: "item",
              confine: true,
              formatter: ({ data: [t, i, s] }: { data: number[] }) =>
                x[t] + " · T" + (i + 1) + " · " + state[s],
            },
            series: [
              {
                type: "heatmap",
                progressive: 0,
                data: r.states.flatMap((s, i) =>
                  [...s].map((c, t) => [t, i, "DPCV".indexOf(c)]),
                ),
              },
            ],
          }}
        />
      </section>
    </>
  );
}

export function Economics({
  w,
  b,
  runs,
  bess,
  meta,
  wear,
}: {
  w: Week;
  b: Bundle;
  runs: Run[];
  bess: boolean;
  meta: Manifest;
  wear: number;
}) {
  const [preset, P] = useState("Vattenfall-like"),
    [peak, K] = useState(100),
    [rate, F] = useState(100),
    [test, T] = useState(wear);
  const [normal, winter, off, high] = meta.tariffs[preset];
  function rescore(a: Run, c: number): Costs {
    return {
      ...a.costs,
      capacity: ((((a.peak * normal + a.high * winter) * 7) / 30) * peak) / 100,
      transfer: a.grid.reduce(
        (s, g, t) => s + (g * (w.high[t] ? high : off)) / 4,
        0,
      ),
      reserve: (-a.revenue * rate) / 100,
      wear: c * a.discharge,
    };
  }
  const total = (a: Run, c: number) =>
    Object.values(rescore(a, c)).reduce((s, n) => s + n, 0);
  const breakdown = [
    ["energy", "Net energy", "#3671bd"],
    ["capacity", "Peak", "#759ac8"],
    ["transfer", "Transfer", "#7657ad"],
    ["wear", "Wear", "#df973c"],
    ["interruption", "Interruption", "#be533f"],
    ["reserve", "FCR-D credit", "#008475"],
  ] as const;
  const alt = wears.map((c) => getRuns(b, bess, c)[2]);
  const delta = (c: number) =>
    total(runs[1], c) - Math.min(...alt.map((a) => total(a, c)));
  const sweep = Array.from({ length: 31 }, (_, i) => i / 20);
  return (
    <>
      <section className="panel">
        <h2>Reprice the selected schedules</h2>
        <p>
          Client-side estimates hold dispatch fixed. The controls above select
          solver runs. These local prices affect this page only.
        </p>
        <div className="row econ">
          <label>
            Illustrative tariff
            <select value={preset} onChange={(e) => P(e.target.value)}>
              {Object.keys(meta.tariffs)
                .filter((k) => k !== "reserve")
                .map((k) => (
                  <option key={k}>{k}</option>
                ))}
            </select>
          </label>
          <label>
            Peak fees · {peak}%
            <input
              type="range"
              min="0"
              max="200"
              value={peak}
              onChange={(e) => K(+e.target.value)}
            />
          </label>
          <label>
            FCR-D prices · {rate}%
            <input
              type="range"
              min="0"
              max="200"
              value={rate}
              onChange={(e) => F(+e.target.value)}
            />
          </label>
          <button
            onClick={() => {
              P("Vattenfall-like");
              K(100);
              F(100);
              T(wear);
            }}
          >
            Reset
          </button>
        </div>
        <p>
          Monthly rates after scaling · {fmt((normal * peak) / 100, 1)} SEK/kW
          general + {fmt((winter * peak) / 100, 1)} winter peak. Transfer ·{" "}
          {off} / {high} SEK/kWh.
        </p>
      </section>
      <section className="panel">
        <h2>Weekly cost breakdown</h2>
        <Chart
          title="Weekly cost components"
          height={360}
          option={{
            grid: { left: 76, right: 18, bottom: 48, top: 59 },
            xAxis: {
              type: "category",
              data: names,
              axisLabel: { interval: 0, rotate: 12 },
            },
            yAxis: y("SEK"),
            series: breakdown.map(([k, n, c]) => ({
              name: n,
              type: "bar",
              stack: "cost",
              barMaxWidth: 76,
              itemStyle: { color: c },
              data: runs.map((a) => rescore(a, wear)[k]),
            })),
          }}
        />
        <div className="table">
          <table>
            <thead>
              <tr>
                <th>SEK</th>
                {names.map((n) => (
                  <th key={n}>{n}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {breakdown.map(([k, n]) => (
                <tr key={k}>
                  <td>{n}</td>
                  {runs.map((a) => (
                    <td key={a.mode}>{fmt(rescore(a, wear)[k], 2)}</td>
                  ))}
                </tr>
              ))}
              <tr>
                <th>Total</th>
                {runs.map((a) => (
                  <th key={a.mode}>{fmt(total(a, wear), 2)}</th>
                ))}
              </tr>
            </tbody>
          </table>
        </div>
      </section>
      <section className="panel">
        <h2>How much is bidirectional charging worth?</h2>
        <p>
          Weekly V1G cost less V2G cost
          {bess ? " including stationary storage" : ""}. The solid curve picks
          the cheapest of four saved dispatches at each wear price. Markers use
          the corresponding solved schedule. Below zero, V1G is cheaper.
        </p>
        <label>
          Test wear · {fmt(test, 2)} SEK/kWh
          <input
            type="range"
            min="0"
            max="1.5"
            step=".05"
            value={test}
            onChange={(e) => T(+e.target.value)}
          />
        </label>
        <strong>{fmt(delta(test), 2)} SEK estimated weekly value</strong>
        <Chart
          title="Net V2G value versus degradation cost"
          option={{
            grid: { left: 75, right: 28, top: 58, bottom: 44 },
            xAxis: axis(sweep.map((c) => c.toFixed(2))),
            yAxis: y("SEK"),
            series: [
              {
                type: "line",
                name: "Best saved schedule",
                symbol: "none",
                itemStyle: { color: colors[3] },
                data: sweep.map(delta),
                markLine: {
                  symbol: "none",
                  label: { show: false },
                  data: [{ xAxis: test.toFixed(2) }],
                },
              },
              {
                type: "line",
                name: "Solved presets",
                showAllSymbol: true,
                symbolSize: 9,
                itemStyle: { color: colors[2] },
                data: sweep.map((c) =>
                  wears.includes(c)
                    ? total(runs[1], c) - total(alt[wears.indexOf(c)], c)
                    : null,
                ),
              },
            ],
          }}
        />
        <p>
          Horizontal axis · battery wear in SEK/kWh discharged. No extrapolated
          optimum is assumed.
        </p>
      </section>
    </>
  );
}

export function Resilience({
  w,
  pair,
  bess,
  wear,
  out,
}: {
  w: Week;
  pair: Bundle[];
  bess: boolean;
  wear: number;
  out: boolean;
}) {
  const [normal, event] = pair.map((b) => getRuns(b, bess, wear));
  const forecasts = [w.perfect, ...w.mpc],
    methods = ["Full week", "24 h · exact", "24 h · noisy"];
  return (
    <>
      <section className="panel">
        <h2>Wednesday · 07:00–11:00</h2>
        <p>
          Both grid states are shown. The {out ? "outage" : "connected"} case is
          selected for export. The 75 kW load needs 300 kWh during the outage.
          All trucks are away after 08:15.
        </p>
        <div className="table">
          <table>
            <thead>
              <tr>
                <th>Strategy</th>
                <th>Grid on · SEK</th>
                <th>Outage · SEK</th>
                <th>Unserved kWh</th>
                <th>Load served</th>
                <th>Departures</th>
              </tr>
            </thead>
            <tbody>
              {event.map((r, i) => (
                <tr key={i}>
                  <th>{names[i]}</th>
                  <td>{fmt(normal[i].cost)}</td>
                  <td>{fmt(r.cost)}</td>
                  <td>{fmt(r.lost, 1)}</td>
                  <td>{fmt(100 - r.lost / 3, 1)}%</td>
                  <td>{fmt(r.ready)}%</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <Chart
          title="Critical load served during the outage"
          option={{
            xAxis: axis(labels(w).slice(220, 236)),
            yAxis: { ...y("kW"), max: 75 },
            series: event.map((r, i) =>
              line(
                names[i],
                r.shed.slice(220, 236).map((v) => 75 - v),
                colors[i],
                {
                  lineStyle: { width: 5 - i, type: i % 2 ? "dashed" : "solid" },
                },
              ),
            ),
          }}
        />
        <p>
          The stress test assumes advance warning, island-capable equipment and
          perfect solar forecasts. Overlapping lines indicate equal service.
          Cost includes the interruption penalty.
        </p>
      </section>
      <section className="panel">
        <h2>What does foresight change?</h2>
        <p>
          Separate {w.times[0].slice(0, 10)} benchmark · V1G, 1,000 kW, fleet
          only, grid connected. Only season changes this experiment. Each
          24-hour plan executes one quarter-hour before replanning.
        </p>
        <Chart
          title="Cost penalty relative to full foresight"
          height={255}
          option={{
            grid: { left: 68, right: 20, top: 40, bottom: 48 },
            xAxis: { type: "category", data: methods },
            yAxis: y("Extra SEK"),
            series: [
              {
                type: "bar",
                barMaxWidth: 74,
                data: forecasts.map((a, i) => ({
                  value: a.cost - w.perfect.cost,
                  itemStyle: { color: colors[i + 1] },
                })),
              },
            ],
          }}
        />
        <div className="table">
          <table>
            <thead>
              <tr>
                <th>Controller</th>
                <th>Cost · SEK</th>
                <th>Peak · kW</th>
                <th>Extra · SEK</th>
              </tr>
            </thead>
            <tbody>
              {forecasts.map((a, i) => (
                <tr key={i}>
                  <th>{methods[i]}</th>
                  <td>{fmt(a.cost, 2)}</td>
                  <td>{fmt(a.peak, 1)}</td>
                  <td>{fmt(a.cost - w.perfect.cost, 2)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p>
          With the same 24-hour horizon, ±15% price noise changes cost by{" "}
          {fmt(w.mpc[1].cost - w.mpc[0].cost, 2)} SEK. One seeded experiment
          cannot establish expected forecast losses. The shorter horizon also
          uses immediate-charging terminal targets.
        </p>
      </section>
    </>
  );
}
