import numpy as np

from .inputs import DT
from .model_milp import FCR, prepare


def check(source, result, limit, outage=False):
    d = result["dispatch"]
    ch, dis, e, grid, pv, sell, shed, bid = (
        d[k] for k in ("ch", "dis", "e", "grid", "pv", "sell", "shed", "bid")
    )
    w = prepare(source, limit, len(ch) > len(source.trip), outage)
    assert grid.size == 672 and w.dep.sum() == 70
    assert np.max(abs(grid - sell + pv + shed + (dis - ch).sum(axis=0) - w.base)) < 1e-5
    for p in (grid, sell):
        assert np.all((p >= -1e-6) & (p <= w.grid + 1e-5))
    assert np.max(grid * sell) < 1e-5
    assert np.all((shed >= -1e-6) & (shed <= w.base * (w.grid == 0) + 1e-6))
    assert np.all((pv >= -1e-6) & (pv <= w.pv + 1e-5))
    assert np.max(ch * dis) < 1e-6
    for p in (ch, dis):
        assert np.all((p >= -1e-6) & (p <= w.power * w.parked + 1e-6))
    assert np.max(abs(np.diff(e) - DT * (w.eta * ch - dis / w.eta) + w.trip)) < 1e-5
    assert np.all((e >= w.lo[:, None] - 1e-4) & (e <= w.hi[:, None] + 1e-4))
    assert np.min((e[:, :-1] - w.target[:, None])[w.dep]) >= -1e-4
    np.testing.assert_allclose(e[:, 0], w.target, atol=1e-5)
    np.testing.assert_allclose(e[:, -1], w.target, atol=1e-5)
    if result["mode"] in ("Immediate", "V1G", "MPC"):
        assert result["discharge"] < 1e-6
    if result["mode"] != "Reserve":
        assert not bid.any()
        return
    assert bid.min() >= -1e-6
    for h in range(0, len(grid), 4):
        r = bid[:, h, None]
        assert np.max(abs(bid[:, h : h + 4] - r)) < 1e-6
        if r.sum() < 1e-6:
            continue
        assert r.sum() >= FCR["minimum_kw"] - 1e-5
        sl = slice(h, h + 6)
        assert h + 6 <= len(grid)
        assert np.all(abs(grid[sl] - sell[sl]) + 1.2 * r.sum() <= w.grid[sl] + 1e-5)
        assert np.all(
            np.maximum(ch[:, sl], dis[:, sl]) + 1.2 * r
            <= w.power * w.parked[:, sl] + 1e-5
        )
        energy = e[:, h : h + 7]
        assert np.all(energy + r / (3 * w.eta) <= w.hi[:, None] + 1e-5)
        assert np.all(energy - r / (3 * w.eta) >= w.lo[:, None] - 1e-5)
        for t in range(h, min(h + 7, len(grid))):
            assert np.all(
                (e[:, t] - r[:, 0] / (3 * w.eta) - w.target)[w.dep[:, t]] >= -1e-5
            )
