"""
Haptic profile host GUI for BLDC_FOC.

Talks to the Nucleo over USART2 VCP @ 115200 8N1:
  O,<amp>,<omega>                                    — open-loop spin (mode 0)
  P,<type>,<detents>,<kp>,<kd>,<min>,<max>,<center>  — haptic profile (mode 4)
  E,0 / E,1                                          — motor enable
  A,<angle>,<detent>,<vel>,<fault>,<motor_en>        — telemetry (~60 Hz)

Usage (PC / STM32MP157F-DK2 Linux host):
  # OS packages: python3-gi gir1.2-gtk-3.0  (+ python3-serial or pip pyserial)
  pip install -r Frontend/requirements.txt
  python -m Frontend
  python -m Frontend --port COM5
  python -m Frontend --port /dev/ttyACM0
  python -m Frontend --mock
"""

from __future__ import annotations

import argparse
import sys

import gi

gi.require_version("Gtk", "3.0")
from gi.repository import Gtk  # noqa: E402

from .app import HapticGui


def main() -> None:
    ap = argparse.ArgumentParser(description="BLDC_FOC haptic serial GUI (GTK3)")
    ap.add_argument("--port", default="", help="Serial port (e.g. COM5 or /dev/ttyACM0)")
    ap.add_argument("--mock", action="store_true", help="Start in mock telemetry mode")
    args = ap.parse_args()

    # Gtk.init may already have been called; ignore if argv was consumed.
    if not Gtk.init_check(sys.argv)[0]:
        print("GTK could not be initialized (no display?).", file=sys.stderr)
        sys.exit(1)

    window = Gtk.Window(type=Gtk.WindowType.TOPLEVEL)
    window.connect("destroy", Gtk.main_quit)
    HapticGui(window, default_port=args.port, start_mock=args.mock)
    window.show_all()
    Gtk.main()


if __name__ == "__main__":
    main()
