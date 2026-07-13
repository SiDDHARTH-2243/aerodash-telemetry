# AERODASH Telemetry Backend

FastAPI + Uvicorn broadcast server. Streams a MAVLink-shaped telemetry frame at 50 Hz over WebSocket.

## Setup

```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
```

## Run

```powershell
uvicorn server:app --host 0.0.0.0 --port 8000 --reload
```

Health check: `GET http://localhost:8000/health`

## WebSocket

`ws://localhost:8000/ws/telemetry`

Optional query params for network-condition simulation:

| param        | range     | meaning                                                |
|--------------|-----------|--------------------------------------------------------|
| `latency_ms` | 0 – 5000  | Simulated one-way delay per frame (±25% jitter)        |
| `drop_rate`  | 0.0 – 1.0 | Probability a given frame is silently dropped          |

Examples:

```
ws://localhost:8000/ws/telemetry
ws://localhost:8000/ws/telemetry?latency_ms=250
ws://localhost:8000/ws/telemetry?drop_rate=0.15
ws://localhost:8000/ws/telemetry?latency_ms=500&drop_rate=0.3
```

Send `{"latency_ms": 100, "drop_rate": 0.1}` as a text frame on the same socket to retune live.

## Payload shape

```json
{
  "seq": 12345,
  "timestamp_us": 1720000000000000,
  "attitude": { "pitch": 0.041, "roll": -0.183, "yaw": 1.57 },
  "vfr_hud": {
    "altitude": 400.8,
    "groundspeed": 24.1,
    "airspeed": 24.3,
    "heading": 89,
    "throttle": 66,
    "climb": 0.12
  },
  "battery": {
    "voltages_mv": [3721, 3742, 3735, 3748, 3739, 3728],
    "current_battery_ma": 2418,
    "battery_remaining": 84,
    "temperature_c": 38.7
  }
}
```

Attitude values are radians (MAVLink convention). Convert to degrees on the frontend as needed.
