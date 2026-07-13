"""Generate flight_log.csv — 3000 rows @ 50 Hz simulating a 60 s drone flight.

Phases: takeoff (0–10s), hover w/ turbulence (10–25s), forward flight (25–45s),
landing (45–60s). Columns match the black-box schema requested by the
replay engine.
"""

from __future__ import annotations

import csv
import math
import random
from pathlib import Path

OUT = Path(__file__).parent / "flight_log.csv"
DURATION_S = 60.0
HZ = 50
N_ROWS = int(DURATION_S * HZ)   # 3000
DT = 1.0 / HZ

random.seed(42)


def clamp(v: float, lo: float, hi: float) -> float:
    return max(lo, min(hi, v))


def phase(t: float) -> tuple[str, float]:
    """Return (phase_name, progress[0..1] within the phase)."""
    if t < 10.0:
        return "takeoff", t / 10.0
    if t < 25.0:
        return "hover", (t - 10.0) / 15.0
    if t < 45.0:
        return "forward", (t - 25.0) / 20.0
    return "landing", clamp((t - 45.0) / 15.0, 0.0, 1.0)


def voltage_from_pct(pct: float) -> float:
    """Rough 6S LiPo discharge curve — steep top & bottom, flat middle."""
    if pct >= 90.0:
        return 25.2 - (100.0 - pct) * 0.03
    if pct >= 20.0:
        return 24.9 - (90.0 - pct) * 0.024
    return 23.22 - (20.0 - pct) * 0.06


with OUT.open("w", newline="") as fh:
    w = csv.writer(fh)
    w.writerow(
        ["timestamp", "pitch", "roll", "altitude", "ground_speed", "battery_percent", "voltage"]
    )

    for i in range(N_ROWS):
        t = i * DT
        ph, prog = phase(t)

        if ph == "takeoff":
            altitude = prog * 400.0
            pitch = -5.0 + math.sin(t * 4.0) * 0.8         # nose-up climb
            roll = math.sin(t * 3.0) * 1.5
            ground_speed = prog * 5.0
        elif ph == "hover":
            altitude = 400.0 + math.sin(t * 1.7) * 2.0 + math.sin(t * 5.3) * 1.0
            pitch = math.sin(t * 2.1) * 1.5 + math.sin(t * 6.7) * 0.4
            roll = math.sin(t * 1.3) * 3.0 + math.sin(t * 4.9) * 0.8
            ground_speed = 4.0 + math.sin(t * 0.9) * 1.5
        elif ph == "forward":
            altitude = 400.0 + math.sin((t - 25.0) * 0.4) * 8.0
            pitch = -3.0 + math.sin(t * 1.5) * 1.2         # nose-down cruise
            roll = math.sin((t - 25.0) * 0.6) * 15.0 + math.sin(t * 2.3) * 2.0
            ground_speed = clamp(5.0 + prog * 30.0, 5.0, 35.0)
        else:  # landing
            altitude = 400.0 * (1.0 - prog) + math.sin(t * 3.0) * 1.0
            pitch = 2.0 + math.sin(t * 2.0) * 1.0          # slight flare
            roll = math.sin(t * 1.7) * 2.0
            ground_speed = clamp(35.0 * (1.0 - prog) + 2.0, 0.0, 40.0)

        # Micro turbulence
        pitch += random.gauss(0.0, 0.15)
        roll += random.gauss(0.0, 0.25)
        altitude = max(0.0, altitude + random.gauss(0.0, 0.2))
        ground_speed = max(0.0, ground_speed + random.gauss(0.0, 0.1))

        # Battery: baseline drain + extra during forward flight
        pct = 100.0 - t * 0.35
        if ph == "forward":
            pct -= 0.5
        pct = clamp(pct, 0.0, 100.0)

        voltage = voltage_from_pct(pct) + random.gauss(0.0, 0.02)

        w.writerow([
            f"{t:.3f}",
            f"{pitch:.4f}",
            f"{roll:.4f}",
            f"{altitude:.3f}",
            f"{ground_speed:.3f}",
            f"{pct:.3f}",
            f"{voltage:.3f}",
        ])

print(f"Wrote {N_ROWS} rows to {OUT}")
