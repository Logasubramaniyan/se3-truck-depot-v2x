"""Sparse HiGHS formulation. Power is on the AC bus, energy on the battery side."""

from copy import deepcopy

import numpy as np
from scipy.optimize import Bounds, LinearConstraint, milp
from scipy.sparse import coo_matrix

from .inputs import DT, TARIFFS

FCR = TARIFFS["reserve"]
MODES = ("Immediate", "V1G", "V2G", "Reserve")
EVENT = slice(220, 236)  # Wednesday 07:00–11:00
VOLL = 100.0


def prepare(source, limit, bess, outage):
    w = deepcopy(source)
    n = len(w.price)
    w.grid = np.full(n, float(limit))
    if outage:
        w.grid[EVENT] = 0
    if bess:
        w.target = np.r_[w.target, 250.0]
        w.lo = np.r_[w.lo, 50.0]
        w.hi = np.r_[w.hi, 450.0]
        w.power = np.vstack((w.power, [[250.0]]))
        w.parked = np.vstack((w.parked, np.ones(n, bool)))
        w.dep = np.vstack((w.dep, np.zeros(n, bool)))
        w.trip = np.vstack((w.trip, np.zeros(n)))
    w.initial = w.target.copy()
    w.end = w.target.copy()
    w.floor = np.zeros(2)
    return w


def immediate(w):
    v, n = w.trip.shape
    energy = np.zeros((v, n + 1))
    energy[:, 0] = w.initial
    charge = np.zeros_like(w.trip)
    for t in range(n):
        room = max(0, w.grid[t] + w.pv[t] - w.base)
        for i in np.flatnonzero(w.parked[:, t]):
            need = max(0, w.target[i] - energy[i, t]) / (DT * w.eta)
            charge[i, t] = min(room, need, w.power[i, 0])
            room -= charge[i, t]
        energy[:, t + 1] = energy[:, t] + charge[:, t] * DT * w.eta - w.trip[:, t]
    net = w.base + charge.sum(axis=0) - w.pv
    grid = np.minimum(w.grid, np.maximum(net, 0))
    sell = np.minimum(w.grid, np.maximum(-net, 0))
    return {
        "ch": charge,
        "dis": np.zeros_like(charge),
        "e": energy,
        "grid": grid,
        "sell": sell,
        "pv": w.pv - np.maximum(-net - sell, 0),
        "shed": np.maximum(net - grid, 0),
        "bid": np.zeros_like(charge),
    }


def optimize(w, wear, bidirectional, reserve=False):
    v, n = w.trip.shape
    lower, upper, costs, integer = [], [], [], []

    def var(shape, lo, hi, cost=0, binary=False):
        first = len(costs)
        for dest, vals in zip((lower, upper, costs, integer), (lo, hi, cost, binary)):
            dest.extend(np.broadcast_to(vals, shape).ravel())
        return np.arange(first, len(costs)).reshape(shape)

    grid = var(n, 0, w.grid, (w.price + w.fee) * DT)
    sell = var(n, 0, w.grid, -w.price * DT)
    shed = var(n, 0, np.where(w.grid == 0, np.maximum(0, w.base - w.pv), 0), VOLL * DT)
    pv = var(n, 0, w.pv)
    peak = var(2, w.floor, max(w.grid), w.peaks)
    base = np.broadcast_to(w.base, n)
    if hasattr(w, "external"):
        feeder = var(1, 0, w.ceiling, w.penalty)[0]
    ch = var((v, n), 0, w.power * w.parked)
    dis = var((v, n), 0, w.power * w.parked * bidirectional, wear * DT)
    lo = np.where(w.dep, w.target[:, None], w.lo[:, None])
    hi = np.broadcast_to(w.hi[:, None], (v, n)).copy()
    if np.any(w.initial + 1e-5 < lo[:, 0]):
        raise ValueError("Invalid initial state")
    lo[:, 0] = hi[:, 0] = w.initial
    e = var((v, n + 1), np.column_stack((lo, w.end)), np.column_stack((hi, w.end)))
    row, col, val, lb, ub = [], [], [], [], []

    def constraint(terms, rhs, equality=False):
        for j, a in terms:
            row.append(len(ub))
            col.append(j)
            val.append(a)
        lb.append(rhs if equality else -np.inf)
        ub.append(rhs)

    for t in range(n):
        constraint(
            [(grid[t], 1), (sell[t], -1), (pv[t], 1), (shed[t], 1)]
            + [(j, -1) for j in ch[:, t]]
            + [(j, 1) for j in dis[:, t]],
            base[t],
            True,
        )
        constraint([(grid[t], 1), (peak[0], -1)], 0)
        if hasattr(w, "external"):
            constraint([(grid[t], 1), (sell[t], -1), (feeder, -1)], -w.external[t])
        if w.high[t]:
            constraint([(grid[t], 1), (peak[1], -1)], 0)
        for i in range(v):
            constraint(
                [
                    (e[i, t + 1], 1),
                    (e[i, t], -1),
                    (ch[i, t], -DT * w.eta),
                    (dis[i, t], DT / w.eta),
                ],
                -w.trip[i, t],
                True,
            )

    # Paired hourly up and down offers with an additional 20% margin in each direction.
    offers = {}
    if reserve:
        for h in range(0, n - 5, 4):
            if not w.grid[h : h + 6].all():
                continue
            ids = np.flatnonzero(w.parked[:, h : h + 6].all(axis=1))
            if not len(ids):
                continue
            rate = (FCR["up"] + FCR["down"]) * FCR["fx"] / 1000
            r = var(len(ids), 0, w.power[ids, 0] / 1.2, -rate)
            offers[h] = ids, r
            for t in range(h, h + 6):
                for sign in (-1, 1):
                    constraint(
                        [(j, 1.2) for j in r] + [(grid[t], sign), (sell[t], -sign)],
                        w.grid[t],
                    )
                for i, j in zip(ids, r):
                    for p in (ch, dis):
                        constraint([(j, 1.2), (p[i, t], 1)], w.power[i, 0])
            for i, j in zip(ids, r):
                for t in range(h, h + 7):
                    minimum = w.target[i] if t < n and w.dep[i, t] else w.lo[i]
                    constraint([(j, 1 / (3 * w.eta)), (e[i, t], -1)], -minimum)
                    constraint([(j, 1 / (3 * w.eta)), (e[i, t], 1)], w.hi[i])

    # Exact separation of violated direction constraints. Sub-minimum hourly
    # offers are withdrawn and the dispatch is solved again with those hours off.
    blocked = set()
    while True:
        matrix = coo_matrix((val, (row, col)), shape=(len(ub), len(costs))).tocsc()
        result = milp(
            costs,
            integrality=integer,
            bounds=Bounds(lower, upper),
            constraints=LinearConstraint(matrix, lb, ub),
            options={"mip_rel_gap": 1e-7, "threads": 1},
        )
        if not result.success:
            raise RuntimeError(result.message)
        x = result.x
        small = [
            h
            for h, (_, r) in offers.items()
            if 1e-6 < x[r].sum() < FCR["minimum_kw"] - 1e-6
        ]
        for h in small:
            for j in offers[h][1]:
                upper[j] = 0
        overlap = np.argwhere(x[ch] * x[dis] >= 1e-6)
        if not len(overlap) and not small:
            bids = np.zeros_like(w.trip)
            for h, (ids, r) in offers.items():
                bids[ids, h : h + 4] = x[r, None]
            return {
                "ch": x[ch],
                "dis": x[dis],
                "e": x[e],
                "grid": x[grid],
                "sell": x[sell],
                "pv": x[pv],
                "shed": x[shed],
                "bid": bids,
            }
        for i, t in overlap:
            if (i, t) in blocked:
                raise RuntimeError("Direction tolerance exceeded")
            blocked.add((i, t))
            u = var(1, 0, 1, binary=True)[0]
            p = w.power[i, 0]
            constraint([(ch[i, t], 1), (u, -p)], 0)
            constraint([(dis[i, t], 1), (u, p)], p)


def score(w, d, mode, wear):
    grid = d["grid"]
    peaks = np.array([grid.max(), grid[w.high].max(initial=0)])
    discharged = DT * d["dis"].sum()
    revenue = DT * d["bid"].sum() * (FCR["up"] + FCR["down"]) * FCR["fx"] / 1000
    lost = DT * d["shed"].sum()
    costs = {
        "energy": DT * w.price @ (grid - d["sell"]),
        "transfer": DT * w.fee @ grid,
        "capacity": w.peaks @ peaks,
        "wear": wear * discharged,
        "interruption": VOLL * lost,
        "reserve": -revenue,
    }
    ready = (d["e"][:, :-1] >= w.target[:, None] - 1e-4)[w.dep]
    return {
        "mode": mode,
        "cost": sum(costs.values()),
        "costs": costs,
        "peak": peaks[0],
        "high": peaks[1],
        "discharge": discharged,
        "truckOut": DT * d["dis"][:10].sum(),
        "revenue": revenue,
        "lost": lost,
        "ready": 100 * ready.mean() if ready.size else None,
        "dispatch": d,
    }


def run(source, mode, limit=1000, wear=0.8, bess=False, outage=False):
    if mode not in MODES or limit < source.base or wear < 0:
        raise ValueError("Check strategy, grid capacity and wear price")
    bi = mode in MODES[2:]
    w = prepare(source, limit, bess and bi, outage)
    d = (
        immediate(w)
        if mode == "Immediate"
        else optimize(w, wear, bi, mode == "Reserve")
    )
    return score(w, d, mode, wear)
