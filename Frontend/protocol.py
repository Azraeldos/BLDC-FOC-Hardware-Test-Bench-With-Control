"""Serial ICD helpers shared by the GUI and workers."""

from __future__ import annotations

from typing import Optional

BAUD = 115200
TELEM_POLL_MS = 50
MOCK_PERIOD_S = 1.0 / 60.0


def parse_telemetry(line: str) -> Optional[dict]:
    """Parse A,<angle>,<detent>,<vel>,<fault>[,<motor_en>]."""
    line = line.strip()
    if not line or (line[0] != "A" and line[0] != "a"):
        return None
    parts = line.split(",")
    if len(parts) < 5:
        return None
    try:
        angle = float(parts[1])
        detent = int(float(parts[2]))
        vel = float(parts[3])
        fault = int(float(parts[4]))
        motor_en = int(float(parts[5])) if len(parts) >= 6 else 0
    except ValueError:
        return None
    return {
        "angle": angle,
        "detent": detent,
        "vel": vel,
        "fault": fault,
        "motor_en": motor_en,
    }


def format_profile_line(
    type_: int,
    detents: int,
    kp: float,
    kd: float,
    min_deg: float,
    max_deg: float,
    center_deg: float,
) -> str:
    return f"P,{type_},{detents},{kp},{kd},{min_deg},{max_deg},{center_deg}"


def format_open_loop_line(amp: float, omega: float) -> str:
    return f"O,{amp},{omega}"


# Display label → haptic type id (serial P field).
HAPTIC_TYPE_LABELS = {
    "1 — Detents": 1,
    "2 — Range / end-stops": 2,
    "3 — Return-to-center spring": 3,
    "4 — Viscous damper": 4,
}


def type_id_from_label(label: str) -> Optional[int]:
    return HAPTIC_TYPE_LABELS.get(label)


def label_from_type_id(type_id: int) -> str:
    for label, tid in HAPTIC_TYPE_LABELS.items():
        if tid == type_id:
            return label
    return list(HAPTIC_TYPE_LABELS.keys())[0]
