"""
AERODASH telemetry broadcast server — Black-Box Replay Engine.

- FastAPI + Uvicorn
- /ws/telemetry WebSocket endpoint, multi-client safe
- 50 Hz async broadcast loop
- Replays rows from flight_log.csv (looping infinitely) in MAVLink shape
- Per-client latency + packet-drop simulation

Run:
    uvicorn server:app --host 127.0.0.1 --port 8080
"""

from __future__ import annotations

import asyncio
import csv
import json
import math
import random
import time
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Set

from fastapi import FastAPI, Query, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware

BROADCAST_HZ = 50
BROADCAST_INTERVAL = 1.0 / BROADCAST_HZ
DEG_TO_RAD = math.pi / 180.0
FLIGHT_LOG_PATH = Path(__file__).parent / "flight_log.csv"

# Loaded once at startup. Read-only during broadcast so no locking needed.
FLIGHT_ROWS: list[dict] = []


class Client:
    """Per-connection state. Latency & drop are tunable at runtime."""
    __slots__ = ("ws", "latency_ms", "drop_rate", "seq")

    def __init__(self, ws: WebSocket, latency_ms: float, drop_rate: float) -> None:
        self.ws = ws
        self.latency_ms = latency_ms
        self.drop_rate = drop_rate
        self.seq = 0


clients: Set[Client] = set()
clients_lock = asyncio.Lock()


def load_flight_log() -> None:
    """Parse the CSV once into memory. Runs at startup, off the hot path."""
    FLIGHT_ROWS.clear()
    with FLIGHT_LOG_PATH.open() as fh:
        reader = csv.DictReader(fh)
        for row in reader:
            FLIGHT_ROWS.append({
                "timestamp": float(row["timestamp"]),
                "pitch": float(row["pitch"]),
                "roll": float(row["roll"]),
                "altitude": float(row["altitude"]),
                "ground_speed": float(row["ground_speed"]),
                "battery_percent": float(row["battery_percent"]),
                "voltage": float(row["voltage"]),
            })


def frame_from_row(row: dict, seq: int) -> dict:
    """Reshape a CSV row into the MAVLink payload the frontend expects."""
    voltage = row["voltage"]
    per_cell = voltage / 6.0
    voltages_mv = [
        int(round((per_cell + math.sin(seq * 0.13 + i) * 0.003) * 1000))
        for i in range(6)
    ]
    # No current column in the log — derive a plausible draw from ground speed
    current_ma = int(round(1800 + row["ground_speed"] * 40 + row["altitude"] * 0.5))
    yaw_rad = (seq * 0.005) % (2.0 * math.pi)
    return {
        "seq": seq,
        "timestamp_us": int(time.time() * 1_000_000),
        "replay_ts": row["timestamp"],
        "attitude": {
            "pitch": row["pitch"] * DEG_TO_RAD,
            "roll": row["roll"] * DEG_TO_RAD,
            "yaw": yaw_rad,
        },
        "vfr_hud": {
            "altitude": row["altitude"],
            "groundspeed": row["ground_speed"],
            "airspeed": row["ground_speed"] + 0.5,
            "heading": int(math.degrees(yaw_rad)) % 360,
            "throttle": max(0, min(100, int(60 + row["ground_speed"]))),
            "climb": 0.0,
        },
        "battery": {
            "voltages_mv": voltages_mv,
            "current_battery_ma": current_ma,
            "battery_remaining": int(round(row["battery_percent"])),
            "temperature_c": 38.0,
        },
    }


async def send_with_sim(client: Client, payload: str) -> None:
    """Fire-and-forget send: apply drop, then latency (with jitter), then send."""
    if client.drop_rate > 0.0 and random.random() < client.drop_rate:
        return
    if client.latency_ms > 0.0:
        jitter = client.latency_ms * (0.75 + random.random() * 0.5)
        await asyncio.sleep(jitter / 1000.0)
    try:
        await client.ws.send_text(payload)
    except Exception:
        # Client vanished mid-flight; the disconnect handler will clean up.
        pass


async def broadcast_loop() -> None:
    """Fixed-cadence CSV replay. Loops back to row 0 forever."""
    if not FLIGHT_ROWS:
        return

    loop = asyncio.get_event_loop()
    next_tick = loop.time()
    seq = 0
    idx = 0
    row_count = len(FLIGHT_ROWS)

    while True:
        seq += 1
        row = FLIGHT_ROWS[idx]
        idx = (idx + 1) % row_count  # seamless wrap for infinite replay

        payload = json.dumps(frame_from_row(row, seq), separators=(",", ":"))

        async with clients_lock:
            targets = list(clients)

        for c in targets:
            c.seq = seq
            asyncio.create_task(send_with_sim(c, payload))

        next_tick += BROADCAST_INTERVAL
        delay = next_tick - loop.time()
        if delay > 0:
            await asyncio.sleep(delay)
        else:
            # Fell behind (heavy load) — resync schedule instead of chasing.
            next_tick = loop.time()


@asynccontextmanager
async def lifespan(_app: FastAPI):
    load_flight_log()
    print(f"[replay] loaded {len(FLIGHT_ROWS)} rows from {FLIGHT_LOG_PATH.name}")
    task = asyncio.create_task(broadcast_loop())
    try:
        yield
    finally:
        task.cancel()
        try:
            await task
        except asyncio.CancelledError:
            pass


app = FastAPI(title="AERODASH Telemetry Replay Engine", lifespan=lifespan)
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/health")
async def health() -> dict:
    return {
        "status": "ok",
        "clients": len(clients),
        "rate_hz": BROADCAST_HZ,
        "replay_rows": len(FLIGHT_ROWS),
        "replay_source": FLIGHT_LOG_PATH.name,
    }


@app.websocket("/ws/telemetry")
async def ws_telemetry(
    ws: WebSocket,
    latency_ms: float = Query(0.0, ge=0.0, le=5000.0, description="Simulated one-way latency in ms (±25% jitter)"),
    drop_rate: float = Query(0.0, ge=0.0, le=1.0, description="Simulated packet drop probability [0,1]"),
) -> None:
    """
    Telemetry replay stream at 50 Hz.

    Query params:
      - latency_ms: artificial delay before every send
      - drop_rate:  probability a given frame is silently dropped

    Runtime control: send JSON like {"latency_ms": 250, "drop_rate": 0.2} on the
    same socket to retune without reconnecting.
    """
    await ws.accept()
    client = Client(ws, latency_ms=latency_ms, drop_rate=drop_rate)
    async with clients_lock:
        clients.add(client)

    try:
        while True:
            msg = await ws.receive_text()
            try:
                cmd = json.loads(msg)
                if isinstance(cmd, dict):
                    if "latency_ms" in cmd:
                        client.latency_ms = max(0.0, min(5000.0, float(cmd["latency_ms"])))
                    if "drop_rate" in cmd:
                        client.drop_rate = max(0.0, min(1.0, float(cmd["drop_rate"])))
            except (ValueError, TypeError):
                pass
    except WebSocketDisconnect:
        pass
    finally:
        async with clients_lock:
            clients.discard(client)
