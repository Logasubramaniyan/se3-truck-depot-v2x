"""Rolling V1G benchmark with feasible terminal states from immediate charging."""

from copy import copy

import numpy as np

from .model_milp import immediate, optimize, prepare, score


def rolling(source, noise=0.15):
    w = prepare(source, 1000, False, False)
    baseline = immediate(w)
    d = {k: a.copy() for k, a in baseline.items()}
    rng = np.random.default_rng(2027)
    for t in range(len(w.price)):
        stop = min(t + 96, len(w.price))
        part = copy(w)
        for key in ("price", "fee", "high", "pv", "grid", "dep", "trip", "parked"):
            setattr(part, key, getattr(w, key)[..., t:stop].copy())
        part.price[1:] *= rng.uniform(1 - noise, 1 + noise, len(part.price) - 1)
        part.initial = d["e"][:, t]
        part.end = baseline["e"][:, stop]
        part.floor = np.array(
            [d["grid"][:t].max(initial=0), d["grid"][:t][w.high[:t]].max(initial=0)]
        )
        solution = optimize(part, 0, False)
        for key, actual in d.items():
            offset = int(key == "e")
            actual[..., t + offset] = solution[key][..., offset]
    return score(w, d, "MPC", 0)
