# AERODASH v1.0 🚀 [Tech Preview]

**Hardware-in-the-Loop (HIL) Telemetry Pipeline & Avionics Dashboard**

A high-frequency, full-stack IoT dashboard engineered for real-time drone telemetry visualization. This system abandons static client-side timers in favor of a robust, self-healing WebSocket pipeline that streams realistic MAVLink-shaped flight logs at 50Hz directly into a GPU-accelerated React frontend.

## 🏗️ System Architecture

1. **The Data Source:** A Python-based replay engine parsing thousands of rows of high-frequency drone flight data.
2. **The Gateway:** An asynchronous FastAPI/Uvicorn backend broadcasting binary-structured telemetry packets at 50Hz.
3. **The Client:** A React frontend using custom SVG avionics (pitch/roll indicators) and localized state interpolation (lerping) to render 60 FPS UI updates without dropping frames or layout thrashing.

---

## ⚙️ Quick Start Setup

You must run both the backend and the frontend simultaneously in separate terminal windows.

### 1. Start the Backend (Telemetry Server)
Navigate to the `backend` directory, install the Python dependencies, and spin up the Uvicorn WebSocket server.

```bash
cd backend
python -m venv .venv
# Activate venv (Windows: .\.venv\Scripts\activate | Mac/Linux: source .venv/bin/activate)
pip install "uvicorn[standard]" websockets fastapi
uvicorn server:app --host 127.0.0.1 --port 8080 --reload
```

### 2. Start the Frontend (React UI)
Open a new terminal at the project root, install Node dependencies, and start the Vite development server.

```bash
npm install
npm run dev
```
Navigate to `http://localhost:5173` to view the live dashboard.

---

## 📡 WebSocket Payload Shape

The backend broadcasts data over `ws://localhost:8080/ws/telemetry`. The frontend automatically connects and handles packet bursts. The payload mimics a standard MAVLink shape:

```json
{
  "seq": 12345,
  "timestamp_ms": 1710000000000,
  "attitude": { "pitch": 0.041, "roll": -0.183, "yaw": 1.57 },
  "vfr_hud": {
    "altitude": 400.0,
    "groundspeed": 24.1,
    "airspeed": 24.1,
    "heading": 89,
    "throttle": 44,
    "climb": 0.12
  },
  "battery": {
    "voltages_mv": [3721, 3742, 3791, 3768, 3730, 3728],
    "current_battery_ma": 2410,
    "battery_remaining": 84,
    "temperature_c": 38.7
  }
}
```
*Note: Attitude values are transmitted in radians (MAVLink convention) and converted to degrees dynamically by the React frontend.*
