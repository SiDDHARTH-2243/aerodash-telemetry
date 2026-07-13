import { useEffect, useRef, useState } from "react";

export interface TelemetryFrame {
  altitude: number;
  speed: number;
  discharge: number;
  pitch: number;
  roll: number;
}

export interface TelemetryHistory {
  altitude: number[];
  speed: number[];
  discharge: number[];
  pitch: number[];
  roll: number[];
}

export type ConnectionStatus = "connecting" | "open" | "reconnecting" | "closed";

export interface TelemetryState extends TelemetryFrame {
  history: TelemetryHistory;
  status: ConnectionStatus;
}

const WS_URL = "ws://localhost:8080/ws/telemetry";
const RECONNECT_INTERVAL_MS = 3000;
const HISTORY_SIZE = 50;
const RAD_TO_DEG = 180 / Math.PI;

const INITIAL_FRAME: TelemetryFrame = {
  altitude: 0,
  speed: 0,
  discharge: 0,
  pitch: 0,
  roll: 0,
};

function initialState(): TelemetryState {
  return {
    ...INITIAL_FRAME,
    history: {
      altitude: [],
      speed: [],
      discharge: [],
      pitch: [],
      roll: [],
    },
    status: "connecting",
  };
}

function pushBounded(arr: number[], v: number, max: number): number[] {
  const next = arr.length >= max ? arr.slice(1) : arr.slice();
  next.push(v);
  return next;
}

interface MavlinkPayload {
  attitude?: { pitch?: number; roll?: number; yaw?: number };
  vfr_hud?: { altitude?: number; groundspeed?: number };
  battery?: { current_battery_ma?: number };
}

function mapPayload(raw: MavlinkPayload): TelemetryFrame {
  const att = raw.attitude ?? {};
  const hud = raw.vfr_hud ?? {};
  const bat = raw.battery ?? {};
  return {
    altitude: typeof hud.altitude === "number" ? hud.altitude : 0,
    speed: typeof hud.groundspeed === "number" ? hud.groundspeed : 0,
    discharge:
      typeof bat.current_battery_ma === "number" ? bat.current_battery_ma / 1000 : 0,
    pitch: typeof att.pitch === "number" ? att.pitch * RAD_TO_DEG : 0,
    roll: typeof att.roll === "number" ? att.roll * RAD_TO_DEG : 0,
  };
}

export function useTelemetryStream(): TelemetryState {
  const [state, setState] = useState<TelemetryState>(initialState);

  const wsRef = useRef<WebSocket | null>(null);
  const reconnectTimerRef = useRef<number | null>(null);
  const mountedRef = useRef(true);
  const historyRef = useRef<TelemetryHistory>({
    altitude: [],
    speed: [],
    discharge: [],
    pitch: [],
    roll: [],
  });

  useEffect(() => {
    mountedRef.current = true;

    const setStatus = (status: ConnectionStatus) => {
      if (!mountedRef.current) return;
      setState((prev) => (prev.status === status ? prev : { ...prev, status }));
    };

    const scheduleReconnect = () => {
      if (!mountedRef.current) return;
      if (reconnectTimerRef.current !== null) return;
      setStatus("reconnecting");
      reconnectTimerRef.current = window.setTimeout(() => {
        reconnectTimerRef.current = null;
        connect();
      }, RECONNECT_INTERVAL_MS);
    };

    const connect = () => {
      if (!mountedRef.current) return;
      setStatus("connecting");

      let ws: WebSocket;
      try {
        ws = new WebSocket(WS_URL);
      } catch {
        scheduleReconnect();
        return;
      }
      wsRef.current = ws;

      ws.onopen = () => {
        if (!mountedRef.current) return;
        setStatus("open");
      };

      ws.onmessage = (event) => {
        if (!mountedRef.current) return;
        let raw: MavlinkPayload;
        try {
          raw = JSON.parse(event.data as string);
        } catch {
          return;
        }
        const frame = mapPayload(raw);

        const hist = historyRef.current;
        const nextHist: TelemetryHistory = {
          altitude: pushBounded(hist.altitude, frame.altitude, HISTORY_SIZE),
          speed: pushBounded(hist.speed, frame.speed, HISTORY_SIZE),
          discharge: pushBounded(hist.discharge, frame.discharge, HISTORY_SIZE),
          pitch: pushBounded(hist.pitch, frame.pitch, HISTORY_SIZE),
          roll: pushBounded(hist.roll, frame.roll, HISTORY_SIZE),
        };
        historyRef.current = nextHist;

        setState({ ...frame, history: nextHist, status: "open" });
      };

      ws.onerror = () => {
        // onclose will follow; handle reconnection there.
      };

      ws.onclose = () => {
        if (wsRef.current === ws) wsRef.current = null;
        if (!mountedRef.current) return;
        scheduleReconnect();
      };
    };

    connect();

    return () => {
      mountedRef.current = false;

      if (reconnectTimerRef.current !== null) {
        window.clearTimeout(reconnectTimerRef.current);
        reconnectTimerRef.current = null;
      }

      const ws = wsRef.current;
      if (ws) {
        ws.onopen = null;
        ws.onmessage = null;
        ws.onerror = null;
        ws.onclose = null;
        if (
          ws.readyState === WebSocket.OPEN ||
          ws.readyState === WebSocket.CONNECTING
        ) {
          ws.close();
        }
        wsRef.current = null;
      }
    };
  }, []);

  return state;
}
