"""Validate each schedule before packaging any public files."""

import gzip
import json
import subprocess
import sys
import warnings
from concurrent.futures import ProcessPoolExecutor
from itertools import product
from pathlib import Path

import numpy as np

from .inputs import CACHE, TARIFFS, week
from .model_milp import MODES, run
from .model_mpc import rolling
from .verify import check

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "web/public/data"
WEAR = (0, 0.4, 0.8, 1.2)


def arr(a):
    return np.round(a, 3).tolist()


def solve(job):
    warnings.filterwarnings("ignore", message="Unrecognized options detected.*threads")
    season, limit, bess, outage, mode, wear = job
    w = week(season)
    r = rolling(w, wear) if mode == "MPC" else run(w, mode, limit, wear, bess, outage)
    check(w, r, limit, outage)
    d = r.pop("dispatch")
    ch, dis, e = d["ch"], d["dis"], d["e"]
    zeros = np.zeros(len(w.price))
    if mode == "MPC":
        return {"cost": r["cost"], "grid": arr(d["grid"]), "peak": r["peak"]}
    r.update(
        grid=arr(d["grid"]),
        sell=arr(d["sell"]),
        pv=arr(d["pv"]),
        shed=arr(d["shed"]),
        bid=arr(d["bid"].sum(axis=0)),
        charge=arr(ch[:10].sum(axis=0)),
        supply=arr(dis[:10].sum(axis=0)),
        bc=arr(ch[10] if len(ch) > 10 else zeros),
        bd=arr(dis[10] if len(ch) > 10 else zeros),
        be=arr(e[10, :-1] if len(ch) > 10 else zeros),
        soc=arr(e[:10, :-1].sum(axis=0) * 80 / w.target.sum()),
        states=[
            "".join(row)
            for row in np.select(
                [~w.parked, ch[:10] > 1e-5, dis[:10] > 1e-5], ["D", "C", "V"], "P"
            )
        ],
    )
    return r


def build():
    if not __debug__:
        raise RuntimeError("Enable assertions")
    subprocess.run([sys.executable, "-m", "pytest", "-q"], cwd=ROOT, check=True)
    seasons = ("winter", "summer")
    jobs = [(s, 1000, 0, 0, "MPC", noise) for s in seasons for noise in (0, 0.15)]
    for s, k, o in product(seasons, (600, 1000, 1600), (0, 1)):
        jobs.extend((s, k, 0, o, m, 0) for m in MODES[:2])
        jobs.extend((s, k, b, o, m, c) for b, m, c in product((0, 1), MODES[2:], WEAR))
    with ProcessPoolExecutor(max_workers=5) as pool:
        futures = {j: pool.submit(solve, j) for j in jobs}
        results = {}
        for j, f in futures.items():
            results[j] = f.result()
            print(len(results), j, round(results[j]["cost"], 2), flush=True)
    manifest = {
        "tariffs": TARIFFS,
        "settings": json.loads((ROOT / "engine/config/depot.json").read_text()),
        "retrieved": json.loads((CACHE / "sources.json").read_text())["winter.json"][
            "fetched"
        ],
    }
    files = {}
    for s in seasons:
        w = week(s)
        manifest[s] = {
            "times": [t.isoformat() for t in w.times],
            "price": w.price.tolist(),
            "high": w.high.tolist(),
            "solar": arr(w.pv),
            "mpc": [results[s, 1000, 0, 0, "MPC", x] for x in (0, 0.15)],
            "perfect": results[s, 1000, 0, 0, "V1G", 0],
        }
        for k, o in product((600, 1000, 1600), (0, 1)):
            files[f"{s}-{k}-{o}"] = {
                f"{b}-{m}-{c}": v
                for (season, limit, b, outage, m, c), v in results.items()
                if (season, limit, outage) == (s, k, o) and m != "MPC"
            }
    files["manifest"] = manifest
    OUT.mkdir(parents=True, exist_ok=True)
    total = 0
    for name, value in files.items():
        raw = json.dumps(value, separators=(",", ":"), allow_nan=False).encode()
        total += len(gzip.compress(raw))
        (OUT / f"{name}.json").write_bytes(raw)
    print("Combined gzip bytes", total)


if __name__ == "__main__":
    build()
