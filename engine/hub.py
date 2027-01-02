"""Matched experiments for the SE3 research dashboard. All power in kW."""

import json
from pathlib import Path
import warnings
import numpy as np
from .inputs import week, DT
from .model_milp import optimize, prepare, score


def validate(w, d):
    a, b, e = d["ch"], d["dis"], d["e"]
    close = lambda x, y: np.testing.assert_allclose(x, y, atol=2e-5, rtol=0)
    close(e[:, 0], w.initial)
    close(e[:, -1], w.end)
    close(np.diff(e), DT * (a * w.eta - b / w.eta) - w.trip)
    close(d["grid"] - d["sell"] + d["pv"], w.base + (a - b).sum(0))
    close(np.minimum(a, b), 0)
    close(np.minimum(d["grid"], d["sell"]), 0)
    assert np.all(a + b <= w.parked * w.power + 1e-5)
    assert np.all(e >= w.lo[:, None] - 1e-5) and np.all(e <= w.hi[:, None] + 1e-5)
    assert np.all((e[:, :-1] >= w.target[:, None] - 1e-5)[w.dep])
    assert np.all(d["grid"] + d["sell"] <= w.grid + 1e-5) and np.all(
        d["pv"] <= w.pv + 1e-5
    )
    assert min(x.min() for x in d.values()) >= -1e-5


def dispatch(w, wear=0.0, bi=False):
    d = optimize(w, wear, bi)
    validate(w, d)
    return d


def bill(w, d):
    return score(w, d, "study", 0)["cost"]


def grid_study(w, ref):
    h = np.arange(len(w.price)) % 96 / 4
    w.external = (
        520
        + 300 * np.exp(-(((h - 18) / 2) ** 2))
        + 480 * np.exp(-(((h - 2) / 2) ** 2))
        + 60 * np.sin(np.arange(len(h)) * np.pi / 336)
    )

    def row(d):
        net = d["grid"] - d["sell"]
        tot = w.external + net
        return dict(
            cost=bill(w, d),
            peak=tot.max(),
            site=d["grid"].max(),
            correlation=np.corrcoef(w.external, net)[0, 1],
            coincident=net[w.external.argmax()],
            net=net,
            total=tot,
        )

    start = row(ref)
    w.ceiling = np.inf
    w.penalty = 1e6
    end = row(dispatch(w))
    rows = [start]
    w.penalty = 0
    for frac in (0.33, 0.67, 1):
        w.ceiling = start["peak"] * (1 - frac) + end["peak"] * frac + 1e-4
        r = row(dispatch(w))
        assert r["peak"] <= w.ceiling + 1e-5
        rows.append(r)
    return dict(external=w.external, rows=rows)


def sharing(src):
    h = np.arange(672) % 96 / 4
    loads = [
        35 + 0 * h,
        40 + 0 * h,
        55 + 100 * ((h >= 7) & (h < 19)) + 25 * (np.arange(672) % 8 < 3),
    ]

    def site(i):
        w = prepare(src, 1000, i == 2, False)
        w.base = loads[i]
        if i < 2:
            w.pv *= 0
        mask = np.arange(len(w.target)) // 5 != i
        w.power[mask] = 0
        w.trip[mask] = 0
        w.dep[mask] = False
        return w

    def solve(w):
        return dispatch(w, 0.35, (np.arange(len(w.target)) == 10)[:, None])

    sites = [site(i) for i in range(3)]
    ds = list(map(solve, sites))
    cost = np.array([bill(w, d) for w, d in zip(sites, ds)])
    w = prepare(src, 1000, True, False)
    w.base = sum(loads)
    nets = np.array([d["grid"] - d["sell"] for d in ds])

    def exchange(x):
        return DT * (np.maximum(x, 0).sum(0) - np.maximum(x.sum(0), 0)).sum()

    # If independent schedules exceed the shared intertie, disclose that separately.
    net = nets.sum(0)
    meter = dict(ds[-1], grid=np.maximum(net, 0), sell=np.maximum(-net, 0))
    d = solve(w)
    flows = np.array(loads, dtype=float)
    for i in range(3):
        flows[i] += (d["ch"] - d["dis"])[5 * i : 5 * i + 5].sum(0)
    flows[2] -= d["pv"]
    np.testing.assert_allclose(flows.sum(0), d["grid"] - d["sell"], atol=1e-5)
    separate = cost.sum() + 0.35 * DT * ds[-1]["dis"].sum()
    pooled = bill(w, d) + 0.35 * DT * d["dis"].sum()
    return dict(
        costs=[separate, bill(w, meter) + 0.35 * DT * ds[-1]["dis"].sum(), pooled],
        exchange=[0, exchange(nets), exchange(flows)],
        peaks=[sum(x["grid"].max() for x in ds), net.max(), d["grid"].max()],
        individual=cost + np.array([0, 0, 0.35 * DT * ds[-1]["dis"].sum()]),
        allocation=(cost + np.array([0, 0, 0.35 * DT * ds[-1]["dis"].sum()]))
        * pooled
        / separate,
        flows=flows,
        independent=net,
        shared=flows.sum(0),
    )


def road(km, mass, speed, cold, grade=0.015):
    # Equal uphill and downhill legs with regeneration limited to negative wheel work.
    v = speed / 3.6
    drag = 0.5 * (1.32 if cold else 1.2) * 6.5 * v * v
    rolling = mass * 9.81 * (0.0065 if cold else 0.0055)
    forces = rolling + drag + mass * 9.81 * grade * np.array([1, -1])
    traction = km * np.where(forces > 0, forces / 0.91, forces * 0.68).mean() / 3600
    return traction + (6 if cold else 2) * km / speed


def depth(e, cap):
    # Sum squared depths of contiguous discharge segments, including route use.
    changes = np.diff(e) / cap
    ends = np.split(changes, np.where(changes > 1e-8)[0])
    return sum(np.minimum(s, 0).sum() ** 2 for s in ends)


def vehicles(src, cold):
    trucks = json.loads(
        Path(__file__).with_name("config").joinpath("depot.json").read_text()
    )["trucks"]
    cap = src.target / 0.8
    masses = 18000 + np.arange(10) % 4 * 2000
    speeds = 56 + np.arange(10) % 3 * 4
    energy = np.array(
        [road(t["km"], m, v, cold) for t, m, v in zip(trucks, masses, speeds)]
    )
    w = prepare(src, 1000, False, False)
    solar = (~w.parked) * w.pv * DT * 3 / 250
    w.trip = w.dep * energy[:, None] - solar
    health = np.linspace(0.85, 1, 10)
    rows = []
    for name, wear, bi in [
        ("Smart", 0, False),
        ("Flat", 0.4, True),
        ("Health", (0.4 * (1 + 0.25 * cold) * (1 + 2 * (1 - health)))[:, None], True),
    ]:
        d = dispatch(w, wear, bi)
        output = DT * d["dis"].sum(1)
        efc = (DT * (d["ch"] * w.eta + d["dis"] / w.eta) + np.abs(w.trip)).sum(1) / (
            2 * cap
        )
        stress = (
            np.array([depth(e, c) for e, c in zip(d["e"], cap)])
            * (1 + 0.25 * cold)
            / health
        )
        rows.append(
            dict(
                name=name,
                bill=bill(w, d),
                wear=(output * np.broadcast_to(np.asarray(wear).reshape(-1), 10)).sum(),
                discharge=output.sum(),
                byTruck=output,
                efc=efc.sum(),
                stress=stress.sum(),
            )
        )
    return dict(
        original=src.trip.sum(1) / 7,
        energy=energy,
        solar=solar.sum(1),
        mass=masses,
        speed=speeds,
        rows=rows,
    )


def study(season):
    from .events import envelopes
    from .forecast import trials

    src = week(season)
    w = prepare(src, 1000, False, False)
    ref = dispatch(w)
    result = {}
    for name, run in [
        ("grid", lambda: grid_study(prepare(src, 1000, False, False), ref)),
        ("sharing", lambda: sharing(src)),
        ("vehicles", lambda: vehicles(src, season == "winter")),
        ("events", lambda: envelopes(w, ref)),
        ("trials", lambda: trials(src)),
    ]:
        print(season, name, flush=True)
        result[name] = run()
    return result


if __name__ == "__main__":
    warnings.filterwarnings("ignore", message="Unrecognized options detected.*threads")
    if not __debug__:
        raise RuntimeError("Enable assertions")
    result = {s: study(s) for s in ("winter", "summer")}
    out = Path(__file__).resolve().parents[1] / "web/public/data/hub.json"
    out.write_text(
        json.dumps(
            result,
            default=lambda x: np.round(x, 5).tolist(),
            allow_nan=False,
            separators=(",", ":"),
        )
        + "\n"
    )
