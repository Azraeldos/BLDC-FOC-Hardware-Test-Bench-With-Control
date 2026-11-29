"""
Haptic profile host GUI for BLDC_FOC.

Talks to the Nucleo over USART2 VCP @ 115200 8N1:
  O,<amp>,<omega>                                    — open-loop spin (mode 0)
  P,<type>,<detents>,<kp>,<kd>,<min>,<max>,<center>  — haptic profile (mode 4)
  E,0 / E,1                                          — motor enable
  A,<angle>,<detent>,<vel>,<fault>,<motor_en>        — telemetry (~60 Hz)

Usage:
  pip install -r Frontend/requirements.txt
  python -m Frontend
  python -m Frontend --port COM5
  python -m Frontend --mock
"""

from __future__ import annotations

import argparse
import tkinter as tk

from .app import HapticGui


def main() -> None:
    ap = argparse.ArgumentParser(description="BLDC_FOC haptic serial GUI")
    ap.add_argument("--port", default="", help="Serial port (e.g. COM5 or /dev/ttyACM0)")
    ap.add_argument("--mock", action="store_true", help="Start in mock telemetry mode")
    args = ap.parse_args()

    root = tk.Tk()
    HapticGui(root, default_port=args.port, start_mock=args.mock)
    root.mainloop()


if __name__ == "__main__":
    main()
