import hashlib
import json
import os
import subprocess
from concurrent.futures import ThreadPoolExecutor
from datetime import UTC, date, datetime, timedelta
from pathlib import Path

CACHE = Path(__file__).parent / "data_cache"
WEEKS = {"winter": date(2026, 1, 12), "summer": date(2026, 7, 13)}


def download(item):
    name, url = item
    raw = subprocess.check_output(
        [
            "curl.exe" if os.name == "nt" else "curl",
            "-fsSL",
            "--retry",
            "2",
            "--max-time",
            "40",
            url,
        ]
    )
    data = json.loads(raw)
    if name.startswith("SE3"):
        assert len(data) == 96 and all("SEK_per_kWh" in p for p in data)
    else:
        assert len(data["hourly"]["global_tilted_irradiance"]) == 216

    return (
        name,
        raw,
        {
            "url": url,
            "fetched": datetime.now(UTC).isoformat(),
            "sha256": hashlib.sha256(raw).hexdigest(),
        },
    )


def sources():
    for season, start in WEEKS.items():
        end = start + timedelta(days=6)
        for i in range(7):
            day = start + timedelta(days=i)
            yield (
                f"SE3-{day}.json",
                f"https://www.elprisetjustnu.se/api/v1/prices/{day:%Y/%m-%d}_SE3.json",
            )
        yield (
            f"{season}.json",
            (
                "https://archive-api.open-meteo.com/v1/archive?"
                f"latitude=59.86&longitude=17.64&start_date={start - timedelta(days=1)}&end_date={end + timedelta(days=1)}"
                "&hourly=global_tilted_irradiance&tilt=30&azimuth=0&timezone=GMT"
            ),
        )


if __name__ == "__main__":
    with ThreadPoolExecutor(4) as pool:
        results = list(pool.map(download, sources()))
    manifest = {}
    for name, raw, meta in results:
        (CACHE / name).write_bytes(raw)
        manifest[name] = meta
    (CACHE / "sources.json").write_text(json.dumps(manifest, indent=2))
