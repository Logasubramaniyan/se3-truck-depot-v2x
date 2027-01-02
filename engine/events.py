"""One activation at a time against the cost-optimal V1G trace."""

import numpy as np
from scipy.optimize import linprog
from scipy.sparse import lil_matrix
from .inputs import DT


def event(w, d, start, minutes, up):
    stop = start + (minutes + 14) // 15
    idx = np.arange(start, stop + 32)
    dt = np.full(len(idx), DT)
    k = stop - start
    if minutes % 15:
        idx = np.insert(idx, k, stop - 1)
        dt = np.insert(dt, k, DT - minutes % 15 / 60)
        dt[k - 1] = minutes % 15 / 60
    base = d["ch"][:, idx]
    net = (d["grid"] - d["sell"])[idx]
    power = w.parked[:, idx] * w.power
    v, n = base.shape
    # Signed AC power. During upward calls an idle truck may export.
    # A charging truck may pause. Recovery permits only charging.
    lo = np.zeros_like(base)
    hi = power.astype(float)
    if up:
        idle = base[:, :k] < 1e-8
        lo[:, :k] = np.where(idle, -power[:, :k], 0)
        hi[:, :k] = np.where(idle, 0, base[:, :k])
    else:
        lo[:, :k] = base[:, :k]
    eff = np.where(lo < 0, 1 / w.eta, w.eta)
    first = v * n
    size = 2 * first + 1
    ac = np.arange(first).reshape(v, n)
    state = ac + first
    A = lil_matrix((first + k, size))
    B = lil_matrix((2 * (n - k), size))
    rhs = np.zeros(first + k)
    limits = []
    for i in range(v):
        for t in range(n):
            r = ac[i, t]
            A[r, state[i, t]] = 1
            if t:
                A[r, state[i, t - 1]] = -1
            else:
                rhs[r] = d["e"][i, start]
            A[r, r] = -dt[t] * eff[i, t]
            rhs[r] -= w.trip[i, idx[t]] * dt[t] / DT
    offset = net - base.sum(0)
    for t in range(k):
        A[first + t, ac[:, t]] = 1
        A[first + t, -1] = 1 if up else -1
        rhs[first + t] = base[:, t].sum()
    for t in range(k, n):
        j = 2 * (t - k)
        B[j, ac[:, t]] = 1
        B[j + 1, ac[:, t]] = -1
        limits.extend([w.grid[idx[t]] - offset[t], w.grid[idx[t]] + offset[t]])
    floor = np.where(
        w.dep[:, np.r_[idx[1:], idx[-1] + 1]], w.target[:, None], w.lo[:, None]
    )
    if minutes % 15:
        floor[:, k - 1] = w.lo
    ceiling = np.broadcast_to(w.hi[:, None], base.shape).copy()
    floor[:, -1] = ceiling[:, -1] = d["e"][:, idx[-1] + 1]
    cap = np.min(w.grid[idx[:k]] + (1 if up else -1) * net[:k])
    bounds = np.c_[
        np.r_[lo.ravel(), floor.ravel(), 0], np.r_[hi.ravel(), ceiling.ravel(), cap]
    ]
    res = linprog(
        np.r_[np.zeros(size - 1), -1],
        B.tocsr(),
        limits,
        A.tocsr(),
        rhs,
        bounds,
        options={"threads": 1},
    )
    if not res.success:
        raise RuntimeError((start, minutes, up, res.message))
    p = res.x[ac]
    actual = offset + p.sum(0)
    e = d["e"][:, start, None] + np.cumsum(
        (np.where(p < 0, p / w.eta, p * w.eta) - w.trip[:, idx] / DT) * dt, axis=1
    )
    assert np.all(np.abs(p) <= power + 1e-5) and np.all(
        np.abs(actual) <= w.grid[idx] + 1e-5
    )
    assert np.all(e >= floor - 1e-5) and np.all(e <= ceiling + 1e-5)
    np.testing.assert_allclose(
        actual[:k] - net[:k], res.x[-1] * (-1 if up else 1), atol=1e-5
    )
    # Minimum possible rebound peak at maximum delivery
    delivered = res.x[-1]
    bounds[-1] = [0, w.grid.max()]
    for t in range(k):
        A[first + t, -1] = 0
        rhs[first + t] += delivered * (-1 if up else 1)
    for t in range(k, n):
        B[2 * (t - k), -1] = -1
        limits[2 * (t - k)] = -offset[t]
    recovery = linprog(
        np.r_[np.zeros(size - 1), 1],
        B.tocsr(),
        limits,
        A.tocsr(),
        rhs,
        bounds,
        options={"threads": 1},
    )
    if not recovery.success:
        raise RuntimeError(recovery.message)
    return dict(kw=delivered, recovery=recovery.fun, baseline=max(0, net[k:].max()))


def envelopes(w, d):
    return {
        str(m): {
            direction: [
                event(w, d, t, m, direction == "up") for t in range(192, 288, 4)
            ]
            for direction in ["up", "down"]
        }
        for m in [15, 20, 30, 60, 120, 240]
    }
