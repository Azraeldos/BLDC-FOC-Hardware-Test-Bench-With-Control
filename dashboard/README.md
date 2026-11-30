# BLDC FOC Telemetry Dashboard

React + TypeScript + Vite host GUI for the NUCLEO-F446RE **voltage FOC** firmware: serial haptic ICD, live plots, open-loop/haptic tuning, and V&V test runs with optional cloud history.

Current sensing / current FOC are **not in scope** on this stage (power stage is typically voltage-only). Live `Ud`/`Uq` are not on the wire; mock synthesizes them for UI bring-up.

## Quick start

```bash
cd dashboard
npm install
npm run dev
```

Open the URL Vite prints (usually `http://localhost:5173`).

- **Mock**: click Connect — synthetic ~60 Hz stream, no hardware.
- **Live**: Chrome/Edge + Web Serial, ST-Link VCP @ 115200. Click Connect and pick the COM port.

```bash
npm test
npm run build
```

## Serial ICD (unchanged firmware)

Host ↔ board ASCII CSV over USART2 VCP:

| Direction | Format |
|-----------|--------|
| Telemetry (~60 Hz) | `A,<angle_deg>,<detent_index>,<vel_deg_s>,<fault>,<motor_en>` |
| Haptic profile | `P,<type>,<detents>,<kp>,<kd>,<min_deg>,<max_deg>,<center_deg>` |
| Open-loop | `O,<amp>,<omega>` |
| Enable | `E,0` / `E,1` |

Haptic types: `1` detent, `2` end_stop, `3` spring, `4` damper.

Fault clear over serial is not supported — use Watch `g_fault_clr` (mock can clear locally).

## Firebase (optional)

Copy `.env.example` to `.env` and fill `VITE_FIREBASE_*`. Without them, test runs persist to `localStorage`.

## Safety

E-STOP sends `E,0`. Motor ON confirms first. Host clamps match firmware soft limits; this UI is not a hard safety interlock.
