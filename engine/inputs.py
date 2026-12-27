import hashlib
import json
from datetime import UTC, datetime, timedelta
from pathlib import Path
from types import SimpleNamespace
from zoneinfo import ZoneInfo

import numpy as np

from .fetch_data import CACHE, WEEKS

DT = 0.25
TARIFFS = json.loads((Path(__file__).parent / "config/tariffs.json").read_text())


def week(season):
    cfg = json.loads((Path(__file__).parent / "config/depot.json").read_text())
    manifest = json.loads((CACHE / "sources.json").read_text())

    def read(name):
        raw = (CACHE / name).read_bytes()
        if hashlib.sha256(raw).hexdigest() != manifest[name]["sha256"]:
            raise ValueError(f"Cache mismatch in {name}")
        return json.loads(raw)

    start = WEEKS[season]
    rows = [p for i in range(7) for p in read(f"SE3-{start + timedelta(days=i)}.json")]
    times = [datetime.fromisoformat(p["time_start"]) for p in rows]
    local = ZoneInfo("Europe/Stockholm")
    for i, t in enumerate(times):
        expected = datetime.combine(start, datetime.min.time(), local) + timedelta(
            minutes=15 * i
        )
        if (
            t != expected
            or t.utcoffset() != expected.utcoffset()
            or datetime.fromisoformat(rows[i]["time_end"]) - t != timedelta(minutes=15)
        ):
            raise ValueError(f"Unexpected time at {t}")
    solar = read(f"{season}.json")["hourly"]
    gti = dict(zip(solar["time"], solar["global_tilted_irradiance"], strict=True))
    # Hourly radiation is labelled at the end of the averaging interval.
    keys = [
        (t.astimezone(UTC) + timedelta(hours=1)).strftime("%Y-%m-%dT%H:00")
        for t in times
    ]
    pv = np.array([gti[k] for k in keys]) * cfg["pv_kwp"] * 0.86 / 1000
    winter = season == "winter"
    high = np.array([winter and t.weekday() < 5 and 6 <= t.hour < 22 for t in times])
    normal, winter_peak, off, peak = TARIFFS["Vattenfall-like"]
    fee = np.where(high, peak, off)
    clock = np.array([t.strftime("%H:%M") for t in times])
    fleet = cfg["trucks"]
    cap = np.array([v["kwh"] for v in fleet])
    parked = np.array([(clock < v["leave"]) | (clock >= v["return"]) for v in fleet])
    dep = np.array([clock == v["leave"] for v in fleet])
    trip = (
        dep
        * np.array([v["km"] * 1.2 * (1.15 if winter else 1) for v in fleet])[:, None]
    )
    return SimpleNamespace(
        times=times,
        pv=pv,
        base=cfg["depot_kw"],
        high=high,
        price=np.array([p["SEK_per_kWh"] for p in rows]),
        fee=fee,
        peaks=np.array([normal, winter_peak]) * 7 / 30,
        parked=parked,
        dep=dep,
        trip=trip,
        power=np.array([v["kw"] for v in fleet])[:, None],
        target=cap * cfg["target_soc"],
        lo=cap * cfg["min_soc"],
        hi=cap * cfg["max_soc"],
        eta=cfg["efficiency"],
    )
