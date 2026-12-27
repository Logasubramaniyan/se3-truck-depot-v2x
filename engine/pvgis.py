"""Check the cached 2026 weather against a separate PVGIS historical year."""

import json
import subprocess
from datetime import UTC, datetime
from hashlib import sha256
from pathlib import Path
from zoneinfo import ZoneInfo

from .inputs import DT, week

URL = (
    "https://re.jrc.ec.europa.eu/api/v5_3/seriescalc?lat=59.86&lon=17.64"
    "&angle=30&aspect=0&pvcalculation=1&peakpower=250&loss=14"
    "&startyear=2023&endyear=2023&outputformat=json"
)
CACHE = Path(__file__).parent / "data_cache" / "pvgis-2023.json"


def compare(rows):
    if len(rows) != 8760:
        raise ValueError("Incomplete PVGIS year")
    local = ZoneInfo("Europe/Stockholm")
    hrs = {}
    for item in rows:
        t = datetime.strptime(item["time"], "%Y%m%d:%H%M").replace(tzinfo=UTC)
        hrs[t.astimezone(local).strftime("%m-%d %H")] = float(item["P"]) / 1000
    for season in ("winter", "summer"):
        w = week(season)
        ref = sum(hrs[t.strftime("%m-%d %H")] for t in w.times) * DT
        print(
            season,
            "kWh: PVGIS 2023",
            round(ref, 1),
            "Open-Meteo 2026",
            round(w.pv.sum() * DT, 1),
        )


if __name__ == "__main__":
    if CACHE.exists():
        raw = CACHE.read_bytes()
        meta = json.loads(CACHE.with_suffix(".meta.json").read_text())
        if sha256(raw).hexdigest() != meta["sha256"]:
            raise ValueError("PVGIS hash mismatch")
        compare(json.loads(raw)["outputs"]["hourly"])
    else:
        try:
            raw = subprocess.check_output(["curl", "-fsSL", "--max-time", "60", URL])
            compare(json.loads(raw)["outputs"]["hourly"])
        except (ValueError, KeyError, subprocess.CalledProcessError) as error:
            raise SystemExit(
                f"PVGIS unavailable or invalid ({error}). Cached model inputs retained."
            )
        CACHE.write_bytes(raw)
        CACHE.with_suffix(".meta.json").write_text(
            json.dumps(
                {
                    "url": URL,
                    "fetched": datetime.now(UTC).isoformat(),
                    "sha256": sha256(raw).hexdigest(),
                },
                indent=2,
            )
        )
