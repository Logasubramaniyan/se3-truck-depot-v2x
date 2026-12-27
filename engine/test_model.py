import numpy as np
import pytest

from .inputs import week
from .model_milp import run
from .verify import check


@pytest.mark.parametrize("season", ["winter", "summer"])
def test_week(season):
    w = week(season)
    assert w.pv.sum() > 0
    for mode in ("Immediate", "V1G", "V2G"):
        r = run(w, mode)
        check(w, r, 1000)
        print(
            season,
            mode,
            round(r["cost"], 2),
            round(r["peak"], 2),
            round(r["discharge"], 2),
        )
    costs = []
    for mode in ("Immediate", "V1G", "V2G"):
        r = run(w, mode, limit=600, wear=0)
        check(w, r, 600)
        costs.append(r["cost"])
    assert np.all(np.diff(costs) <= 1e-4)


def test_flat():
    w = week("winter")
    w.price.fill(1.0)
    w.fee.fill(0.1)
    w.peaks.fill(0.0)
    w.pv.fill(0.0)
    r = run(w, "V2G")
    check(w, r, 1000)
    assert r["discharge"] < 1e-6


@pytest.mark.parametrize("bess", [False, True])
def test_island(bess):
    w = week("winter")
    r = run(w, "Reserve", 600, 0.8, bess, True)
    check(w, r, 600, True)
    assert r["revenue"] > 0
    assert (r["lost"] < 1e-4) == bess
    base = run(w, "Immediate", 600, 0.8, False, True)
    check(w, base, 600, True)
    assert base["lost"] > r["lost"]


def test_rolling():
    from .model_mpc import rolling

    w = week("summer")
    r = rolling(w)
    check(w, r, 1000)
    assert r["cost"] >= run(w, "V1G")["cost"] - 1e-4
