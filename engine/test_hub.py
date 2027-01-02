import numpy as np
import pytest
from .events import event
from .forecast import trials
from .hub import dispatch, grid_study, sharing, road, depth, validate
from .inputs import week
from .model_milp import prepare

pytestmark = pytest.mark.filterwarnings("ignore:Unrecognized options detected.*threads")


@pytest.fixture(scope="module")
def winter():
    w = prepare(week("winter"), 1000, False, False)
    return w, dispatch(w)


def test_events(winter):
    w, d = winter
    for t, m in [(216, 20), (208, 120), (268, 15), (268, 240)]:
        for up in (True, False):
            assert event(w, d, t, m, up)["kw"] >= -1e-6
    assert event(w, d, 232, 60, True)["kw"] == pytest.approx(0, abs=1e-5)
    assert event(w, d, 268, 15, True)["kw"] > 0


def test_feeder(winter):
    w, d = winter
    rows = grid_study(prepare(week("winter"), 1000, False, False), d)["rows"]
    assert np.all(np.diff([r["peak"] for r in rows]) <= 1e-4)
    assert np.all(np.diff([r["cost"] for r in rows]) >= -1e-4)
    assert rows[-1]["peak"] < rows[0]["peak"]


def test_meter():
    x = sharing(week("summer"))
    assert x["allocation"].sum() == pytest.approx(x["costs"][2])
    assert x["exchange"][2] > 0
    assert x["costs"][2] <= x["costs"][1] + 1e-4


def test_road():
    assert (
        road(100, 20000, 60, True)
        > road(100, 20000, 60, False)
        > road(100, 16000, 60, False)
    )
    assert depth([1, 0.5, 1, 0.5], 1) == pytest.approx(0.5)


def test_replay():
    a = trials(week("winter"), 2)
    assert a == trials(week("winter"), 2)
    for r in a:
        assert r["Oracle"]["missed"] == 0
        assert r["Buffered"]["peak"] <= 400.0001


def test_reject(winter):
    w, d = winter
    with pytest.raises(AssertionError):
        validate(w, dict(d, grid=d["grid"] + 1))
