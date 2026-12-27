export type Season = "winter" | "summer";
export type Series = number[];
export interface Forecast {
  cost: number;
  peak: number;
  grid: Series;
}
export type Costs = Record<
  "energy" | "transfer" | "capacity" | "wear" | "interruption" | "reserve",
  number
>;
export interface Run extends Forecast {
  mode: string;
  costs: Costs;
  high: number;
  discharge: number;
  truckOut: number;
  revenue: number;
  lost: number;
  ready: number;
  sell: Series;
  pv: Series;
  shed: Series;
  bid: Series;
  charge: Series;
  supply: Series;
  bc: Series;
  bd: Series;
  be: Series;
  soc: Series;
  states: string[];
}
export interface Week {
  times: string[];
  price: Series;
  solar: Series;
  high: boolean[];
  mpc: Forecast[];
  perfect: Run;
}
export interface Manifest {
  winter: Week;
  summer: Week;
  retrieved: string;
  tariffs: Record<string, number[]> & {
    reserve: { up: number; down: number; fx: number; minimum_kw: number };
  };
  settings: {
    trucks: {
      id: string;
      kwh: number;
      kw: number;
      leave: string;
      return: string;
      km: number;
    }[];
    depot_kw: number;
  };
}
export type Bundle = Record<string, Run>;
export const modes = ["Immediate", "V1G", "V2G", "Reserve"];
export const names = ["Immediate", "Smart V1G", "V2G", "V2G + FCR-D"];
export const colors = ["#bc7132", "#3872cc", "#754fbe", "#008475"];
export const wears = [0, 0.4, 0.8, 1.2];
export const fmt = (n: number, d = 0) =>
  n.toLocaleString("en-GB", {
    maximumFractionDigits: d,
    minimumFractionDigits: d,
  });
export const labels = (w: Week) =>
  w.times.map(
    (s, i) =>
      ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"][Math.floor(i / 96)] +
      " " +
      s.slice(11, 16),
  );
export function getRuns(b: Bundle, bess: boolean, wear: number) {
  return modes.map(
    (m, i) => b[[i > 1 ? +bess : 0, m, i > 1 ? wear : 0].join("-")],
  );
}
export function csv(w: Week, r: Run) {
  const fields = [
    "grid",
    "sell",
    "pv",
    "charge",
    "supply",
    "bc",
    "bd",
    "be",
    "shed",
    "bid",
    "soc",
  ] as const;
  return [
    "Stockholm,spot_SEK_kWh,import_kW,export_kW,PV_used_kW,truck_charge_kW,truck_discharge_kW,BESS_charge_kW,BESS_discharge_kW,BESS_kWh,unserved_kW,FCR_each_kW,fleet_SOC_pct," +
      r.states.map((_, i) => "T" + (i + 1)).join(","),
    ...w.times.map((s, i) =>
      [
        s,
        w.price[i],
        ...fields.map((k) => r[k][i]),
        ...r.states.map((a) => a[i]),
      ].join(","),
    ),
  ].join("\n");
}
