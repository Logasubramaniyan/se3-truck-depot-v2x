import { lazy, Suspense, useState, useEffect } from "react";
import { createRoot } from "react-dom/client";
import {
  LayoutDashboard,
  ChartNoAxesCombined,
  Wallet,
  ShieldCheck,
  BookOpen,
  Download,
  ArrowUpRight,
  MapPin,
  CalendarDays,
  Truck,
  SlidersHorizontal,
  BatteryCharging,
  PlugZap,
  CheckCircle2,
  ChevronRight,
  Sun,
  Snowflake,
} from "lucide-react";
import "@fontsource-variable/inter";
import "./style.css";
import { Chart, line, axis, y, shade, zoom } from "./Chart";
import { names, colors, getRuns, fmt, csv, labels, wears } from "./types";
import type { Manifest, Bundle, Season } from "./types";
import { Economics, Resilience, Dispatch } from "./Views";
const Method = lazy(() => import("./Method"));
const Hub = lazy(() => import("./Hub"));
const paths = [
  "/",
  "/dispatch",
  "/economics",
  "/resilience",
  "/methodology",
  "/hub",
];
const titles = [
  "Overview",
  "Dispatch",
  "Economics",
  "Resilience & MPC",
  "Methodology",
  "Research lab",
];
const icons = [
  LayoutDashboard,
  ChartNoAxesCombined,
  Wallet,
  ShieldCheck,
  BookOpen,
  SlidersHorizontal,
];
const repo = "https://github.com/Logasubramaniyan/se3-truck-depot-v2x";
const page = () =>
  Math.max(0, paths.indexOf(location.pathname.replace(/\/$/, "") || "/"));
function save(file: string, value: string) {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(
    new Blob([value], {
      type: file.endsWith("csv") ? "text/csv" : "application/json",
    }),
  );
  link.download = file;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 3000);
}
async function load(path: string) {
  const response = await fetch("/data/" + path + ".json");
  if (!response.ok) throw Error(path);
  return response.json();
}
function App({ meta }: { meta: Manifest }) {
  const [tab, setTab] = useState(page),
    [season, S] = useState<Season>("winter"),
    [grid, G] = useState(1000),
    [bess, B] = useState(false),
    [out, O] = useState(false),
    [wear, W] = useState(0.8);
  const [index, I] = useState(3),
    [day, D] = useState(-1),
    [error, E] = useState(false);
  const [data, A] = useState<{ key: string; pair: Bundle[] }>();
  const key = season + "-" + grid;
  useEffect(() => {
    let active = true;
    E(false);
    Promise.all([load(key + "-0"), load(key + "-1")])
      .then((pair) => {
        if (active) A({ key, pair });
      })
      .catch(() => {
        if (active) E(true);
      });
    return () => {
      active = false;
    };
  }, [key]);
  useEffect(() => {
    window.onpopstate = () => setTab(page());
    return () => {
      window.onpopstate = null;
    };
  }, []);
  function go(i: number) {
    history.pushState(null, "", paths[i]);
    setTab(i);
    window.scrollTo(0, 0);
  }
  const w = meta[season],
    pair = data?.key === key ? data.pair : null,
    b = pair?.[+out],
    runs = b ? getRuns(b, bess, wear) : [],
    r = runs[index];
  const days = (
    <select
      aria-label="Time range"
      value={day}
      onChange={(e) => D(+e.target.value)}
    >
      {[
        "Full week",
        "Monday",
        "Tuesday",
        "Wednesday",
        "Thursday",
        "Friday",
        "Saturday",
        "Sunday",
      ].map((x, i) => (
        <option key={x} value={i - 1}>
          {x}
        </option>
      ))}
    </select>
  );
  const file =
    "se3-" +
    key +
    "-" +
    (bess ? "hybrid" : "fleet") +
    "-" +
    wear +
    (out ? "-outage" : "") +
    "-" +
    r?.mode;
  return (
    <>
      <aside>
        <div className="brand">
          <img src="/mark.svg" width="36" alt="" />
          SE3 Depot Lab
        </div>
        <small className="navtitle">WORKSPACE</small>
        <nav>
          {titles.map((t, i) => {
            const Icon = icons[i];
            return (
              <a
                key={t}
                aria-current={i === tab ? "page" : undefined}
                href={paths[i]}
                onClick={(e) => {
                  if (!e.ctrlKey && !e.metaKey) {
                    e.preventDefault();
                    go(i);
                  }
                }}
              >
                <Icon size={18} />
                <div className="longnav">{t}</div>
                <div className="shortnav">
                  {
                    [
                      "Overview",
                      "Dispatch",
                      "Economics",
                      "Resilience",
                      "Methods",
                      "Lab",
                    ][i]
                  }
                </div>
              </a>
            );
          })}
        </nav>
        <div className="foot">
          <a href={repo}>
            Source code <ArrowUpRight size={15} />
          </a>
          <a href="https://logasubramaniyan.pages.dev/">
            Portfolio <ArrowUpRight size={15} />
          </a>
          <hr />
          Independent study
          <br />
          Logasubramaniyan R. S.
        </div>
      </aside>
      <main>
        <header>
          <span>
            <MapPin size={16} /> Uppsala, Sweden <i /> SE3
          </span>
          <span className="status">
            <CheckCircle2 size={15} /> Verified schedules
          </span>
        </header>
        {tab === 0 ? (
          <section className="hero">
            <div>
              <small>FLEET ELECTRIFICATION</small>
              <h1>Truck depot flexibility</h1>
              <p>Compare weekly costs, grid demand and outage readiness.</p>
              <div className="row">
                <span>
                  <Truck size={16} />
                  10 trucks
                </span>
                <span>
                  <Sun size={16} />
                  250 kWp PV
                </span>
                <span>
                  <CalendarDays size={16} />
                  {season === "winter" ? "12–18 Jan" : "13–19 Jul"} 2026
                </span>
              </div>
            </div>
          </section>
        ) : (
          <h1>{titles[tab]}</h1>
        )}
        {tab === 0 && (
          <button className="link" onClick={() => go(5)}>
            Explore five research studies <ChevronRight size={16} />
          </button>
        )}
        {tab < 4 && (
          <section className="controls">
            <label>
              <span>
                {season === "winter" ? (
                  <Snowflake size={15} />
                ) : (
                  <Sun size={15} />
                )}
                Season
              </span>
              <select
                value={season}
                onChange={(e) => S(e.target.value as Season)}
              >
                <option value="winter">Winter peak</option>
                <option value="summer">Summer PV</option>
              </select>
            </label>
            <label>
              <span>
                <PlugZap size={15} />
                Grid limit
              </span>
              <select value={grid} onChange={(e) => G(+e.target.value)}>
                {[600, 1000, 1600].map((x) => (
                  <option key={x} value={x}>
                    {fmt(x)} kW
                  </option>
                ))}
              </select>
            </label>
            <label>
              <span>
                <BatteryCharging size={15} />
                Storage · V2G
              </span>
              <select value={+bess} onChange={(e) => B(!!+e.target.value)}>
                <option value="0">Fleet only</option>
                <option value="1">+ 500 kWh</option>
              </select>
            </label>
            <label>
              <span>
                <SlidersHorizontal size={15} />
                Battery wear
              </span>
              <select value={wear} onChange={(e) => W(+e.target.value)}>
                {wears.map((x) => (
                  <option key={x} value={x}>
                    {fmt(x, 2)} SEK/kWh
                  </option>
                ))}
              </select>
            </label>
            <label>
              <span>
                <ShieldCheck size={15} />
                Grid outage
              </span>
              <button
                className="switch"
                role="switch"
                aria-label="Wednesday outage"
                aria-checked={out}
                onClick={() => O(!out)}
              >
                <i />
                {out ? "Wed · 4 h" : "Off"}
              </button>
            </label>
          </section>
        )}
        {tab === 5 ? (
          <Suspense fallback="Loading studies�">
            <Hub season={season} change={S} w={w} />
          </Suspense>
        ) : tab === 4 ? (
          <Suspense fallback="Loading methodology…">
            <Method meta={meta} />
          </Suspense>
        ) : error ? (
          <p role="alert">
            Couldn’t load the schedules.{" "}
            <button onClick={() => location.reload()}>Retry</button>
          </p>
        ) : !b || !r || !pair ? (
          <p>Loading week…</p>
        ) : (
          <>
            {out && (
              <p className="note">
                Wednesday outage · 07:00–11:00. Costs include 100 SEK per
                unserved kWh. Departure readiness and depot load coverage are
                measured separately.
              </p>
            )}
            {tab === 0 && (
              <>
                <div className="row split sectionhead">
                  <h2>Weekly comparison</h2>
                  <small>SE3 spot prices · Synthetic fleet</small>
                </div>
                <div className="cards">
                  {runs.map((a, i) => (
                    <button
                      key={i}
                      style={{ "--ink": colors[i] } as React.CSSProperties}
                      className={index === i ? "card selected" : "card"}
                      aria-pressed={i === index}
                      onClick={() => I(i)}
                    >
                      <span>
                        <i />
                        {names[i]}
                        <ChevronRight size={16} />
                      </span>
                      <strong>
                        {fmt(a.cost)} <em>SEK</em>
                      </strong>
                      <svg
                        viewBox="0 0 220 36"
                        preserveAspectRatio="none"
                        aria-hidden="true"
                      >
                        <path
                          d={
                            "M0 36 " +
                            a.grid
                              .map(
                                (p, j) =>
                                  "L" +
                                  (j * 220) / 671 +
                                  " " +
                                  (35 - (p * 33) / grid),
                              )
                              .join(" ") +
                            "L220 36Z"
                          }
                          fill="currentColor"
                          opacity=".1"
                        />
                        <polyline
                          points={a.grid
                            .map(
                              (p, j) =>
                                (j * 220) / 671 + "," + (35 - (p * 33) / grid),
                            )
                            .join(" ")}
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="1.25"
                        />
                      </svg>
                      <dl>
                        {[
                          ["Peak import", fmt(a.peak) + " kW"],
                          ["FCR-D estimate", fmt(a.revenue) + " SEK"],
                          ["Discharged", fmt(a.discharge, 1) + " kWh"],
                          ["Departures", fmt(a.ready) + "%"],
                        ].map(([k, v]) => (
                          <div key={k}>
                            <dt>{k}</dt>
                            <dd>{v}</dd>
                          </div>
                        ))}
                      </dl>
                    </button>
                  ))}
                </div>
                <section className="panel">
                  <div className="row split">
                    <div>
                      <h2>Grid import</h2>
                      <p>
                        {names[index]} saves {fmt(runs[0].cost - r.cost, 2)} SEK
                        versus immediate charging over the week.
                      </p>
                    </div>
                    {days}
                  </div>
                  <Chart
                    title="Grid import by strategy"
                    option={{
                      grid: { top: 55, left: 56, right: 22, bottom: 63 },
                      xAxis: axis(labels(w)),
                      yAxis: y("kW"),
                      dataZoom: zoom(day),
                      series: runs.map((a, i) =>
                        line(names[i], a.grid, colors[i], {
                          lineStyle: {
                            width: i === index ? 2.3 : 1.4,
                            opacity: i === index ? 1 : 0.74,
                          },
                          z: i === index ? 6 : 2,
                          markArea: out && i === 0 ? shade : undefined,
                        }),
                      ),
                    }}
                  />
                  <button className="link" onClick={() => go(1)}>
                    Explore {names[index]} dispatch <ArrowUpRight size={16} />
                  </button>
                </section>
                <p>
                  Historical spot prices and estimated solar output · Retrieved{" "}
                  {meta.retrieved.slice(0, 10)} · FCR-D uses illustrative rates.{" "}
                  <button className="link" onClick={() => go(4)}>
                    View assumptions
                  </button>
                </p>
              </>
            )}
            {tab === 1 && (
              <Dispatch {...{ w, r, out, day, days, grid, index, I }} />
            )}
            {tab === 2 && <Economics {...{ w, b, runs, bess, meta, wear }} />}
            {tab === 3 && <Resilience {...{ w, pair, bess, wear, out }} />}
            <footer>
              <span>
                <Download size={17} />
                Solver dispatch · 7 days
              </span>
              <select
                aria-label="Export strategy"
                value={index}
                onChange={(e) => I(+e.target.value)}
              >
                {names.map((n, i) => (
                  <option key={n} value={i}>
                    {n}
                  </option>
                ))}
              </select>
              <button onClick={() => save(file + ".csv", csv(w, r))}>
                CSV
              </button>
              <button
                onClick={() =>
                  save(
                    file + ".json",
                    JSON.stringify({
                      season,
                      grid,
                      bess: bess && index > 1,
                      out,
                      wear,
                      times: w.times,
                      price: w.price,
                      solar: w.solar,
                      run: r,
                    }),
                  )
                }
              >
                JSON
              </button>
            </footer>
          </>
        )}
      </main>
    </>
  );
}
const root = createRoot(document.getElementById("root")!);
load("manifest")
  .then((meta) => root.render(<App meta={meta} />))
  .catch(() => root.render(<p>Data unavailable. Reload to try again.</p>));
