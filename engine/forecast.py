"""Seeded, paired overnight charging trials. Times are local quarter-hours."""

import numpy as np
from scipy.optimize import linprog
from scipy.sparse import lil_matrix
from .inputs import DT

LIMIT = 400


def plan(w, slots, arrive, leave, need, load, peak):
    v, n = len(need), len(slots)
    ids = np.arange(v * n).reshape(v, n)
    # Buy only, with any surplus PV curtailed. Missing battery energy costs 100 SEK/kWh.
    grid = v * n + np.arange(n)
    slack = v * n + n + np.arange(v)
    A = lil_matrix((2 * n, slack[-1] + 2))
    E = lil_matrix((v, slack[-1] + 2))
    for i in range(v):
        E[i, ids[i]] = DT * w.eta
        E[i, slack[i]] = 1
    for j in range(n):
        A[j, ids[:, j]] = 1
        A[j, grid[j]] = -1
        A[n + j, grid[j]] = 1
        A[n + j, -1] = -1
    power = w.power * ((slots >= arrive[:, None]) & (slots < leave[:, None]))
    cost = np.r_[
        np.zeros(v * n),
        DT * np.maximum(0.001, (w.price + w.fee)[slots]),
        np.full(v, 100.0),
        w.peaks[0] / 7,
    ]
    bounds = np.c_[
        np.r_[np.zeros(len(cost) - 1), peak],
        np.r_[power.ravel(), np.full(n, LIMIT), need, LIMIT],
    ]
    sol = linprog(
        cost,
        A.tocsr(),
        np.r_[-load, np.zeros(n)],
        E.tocsr(),
        need,
        bounds,
        options={"threads": 1},
    )
    if not sol.success:
        raise RuntimeError((peak, need, slots[0], sol.message))
    return sol.x[ids]


def trials(w, count=18, seed=3107):
    rng = np.random.default_rng(seed)
    rows = []
    for i in range(count):
        day = 1 + i % 5
        slots = np.arange(day * 96 + 60, day * 96 + 129)
        arrive = day * 96 + 48 + w.parked[:, 48:96].argmax(1)
        leave = (day + 1) * 96 + w.dep[:, :96].argmax(1)
        actual = arrive + rng.integers(0, 17, 10)
        need = w.trip[:, :96].sum(1)
        true = np.minimum(w.target - w.lo, need * rng.uniform(0.85, 1.22, 10))
        load = w.base * rng.uniform(0.8, 1.35, len(slots)) - w.pv[slots] * rng.uniform(
            0.65, 1.1, len(slots)
        )
        pred = w.base - w.pv[slots - 96]
        row = dict(
            loadMAE=np.abs(load - pred).mean(),
            arrivalMAE=15 * np.abs(actual - arrive).mean(),
            energyMAE=np.abs(true - need).mean(),
        )
        for mode in ["Immediate", "Rolling", "Buffered", "Oracle"]:
            remaining = true.copy()
            grid = []
            for j, t in enumerate(slots):
                if mode == "Oracle" and j == 0:
                    action = plan(w, slots, actual, leave, true, load, 0)
                if mode in ("Rolling", "Buffered") and j % 4 == 0:
                    here = actual <= t
                    arrivals = np.where(here, t, np.maximum(t + 1, arrive))
                    forecast = pred[j:].copy()
                    if mode == "Buffered":
                        forecast += 40
                    forecast[0] = load[j]
                    action = plan(
                        w,
                        slots[j:],
                        arrivals,
                        leave - (4 if mode == "Buffered" else 0),
                        np.where(here, remaining, need),
                        forecast,
                        min(LIMIT, max(grid, default=0)),
                    )
                request = (
                    w.power[:, 0]
                    if mode == "Immediate"
                    else action[:, j if mode == "Oracle" else j % 4]
                )
                if mode == "Buffered":
                    request = np.where(t >= leave - 4, w.power[:, 0], request)
                eligible = (t >= actual) & (t < leave)
                p = np.minimum(request, remaining / (DT * w.eta)) * eligible
                p *= min(1, (LIMIT - load[j]) / max(p.sum(), 1e-8))
                remaining = np.maximum(0, remaining - DT * w.eta * p)
                grid.append(max(0, load[j] + p.sum()))
                assert grid[-1] <= LIMIT + 1e-5 and np.all(
                    p <= w.power[:, 0] * eligible + 1e-6
                )
            row[mode] = dict(
                cost=DT * (w.price + w.fee)[slots] @ grid + w.peaks[0] / 7 * max(grid),
                peak=max(grid),
                missed=int((remaining > 1e-4).sum()),
                shortfall=remaining.sum(),
            )
        rows.append(row)
    return rows
