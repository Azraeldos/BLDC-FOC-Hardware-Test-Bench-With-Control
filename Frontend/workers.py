"""Background serial / mock workers that feed telemetry lines to the UI."""

from __future__ import annotations

import math
import queue
import threading
import time
from typing import Optional

from .protocol import BAUD, MOCK_PERIOD_S

try:
    import serial
    from serial.tools import list_ports
except ImportError:  # pragma: no cover - shown in UI
    serial = None
    list_ports = None


def list_serial_ports() -> list[str]:
    if list_ports is None:
        return []
    return [p.device for p in list_ports.comports()]


class SerialWorker:
    """Background serial reader; posts lines onto a queue for the UI thread."""

    def __init__(self, out_q: queue.Queue):
        self._q = out_q
        self._ser: Optional["serial.Serial"] = None
        self._stop = threading.Event()
        self._thread: Optional[threading.Thread] = None
        self._lock = threading.Lock()
        self._pending_enable: Optional[int] = None

    @property
    def connected(self) -> bool:
        with self._lock:
            return self._ser is not None and self._ser.is_open

    def connect(self, port: str) -> None:
        if serial is None:
            raise RuntimeError("pyserial is not installed (pip install pyserial)")
        self.disconnect()
        ser = serial.Serial(port, BAUD, timeout=0.05)
        with self._lock:
            self._ser = ser
            self._stop.clear()
        self._thread = threading.Thread(target=self._read_loop, daemon=True)
        self._thread.start()

    def disconnect(self) -> None:
        self._stop.set()
        t = self._thread
        if t is not None and t.is_alive():
            t.join(timeout=1.0)
        self._thread = None
        with self._lock:
            if self._ser is not None:
                try:
                    self._ser.close()
                except Exception:
                    pass
                self._ser = None

    def write_line(self, line: str) -> None:
        payload = line if line.endswith("\n") else line + "\n"
        with self._lock:
            if self._ser is None or not self._ser.is_open:
                raise RuntimeError("not connected")
            self._ser.write(payload.encode("ascii", errors="ignore"))
            if payload.startswith("E,") or payload.startswith("e,"):
                try:
                    self._pending_enable = int(payload.strip().split(",")[1])
                except (IndexError, ValueError):
                    self._pending_enable = None

    def take_pending_enable(self) -> Optional[int]:
        with self._lock:
            v = self._pending_enable
            self._pending_enable = None
            return v

    def _read_loop(self) -> None:
        buf = ""
        while not self._stop.is_set():
            with self._lock:
                ser = self._ser
            if ser is None or not ser.is_open:
                break
            try:
                chunk = ser.read(256)
            except Exception as exc:
                self._q.put(("error", str(exc)))
                break
            if not chunk:
                continue
            try:
                buf += chunk.decode("ascii", errors="ignore")
            except Exception:
                continue
            while "\n" in buf:
                raw, buf = buf.split("\n", 1)
                raw = raw.strip("\r")
                if raw:
                    self._q.put(("line", raw))


class MockWorker:
    """Fake telemetry stream for UI bring-up without hardware."""

    def __init__(self, out_q: queue.Queue):
        self._q = out_q
        self._stop = threading.Event()
        self._thread: Optional[threading.Thread] = None
        self._motor_en = 0
        self._fault = 0
        self._t0 = time.monotonic()
        self._lock = threading.Lock()
        self._pending_enable: Optional[int] = None

    @property
    def connected(self) -> bool:
        return self._thread is not None and self._thread.is_alive()

    def connect(self, _port: str = "") -> None:
        self.disconnect()
        self._stop.clear()
        self._t0 = time.monotonic()
        self._thread = threading.Thread(target=self._run, daemon=True)
        self._thread.start()

    def disconnect(self) -> None:
        self._stop.set()
        t = self._thread
        if t is not None and t.is_alive():
            t.join(timeout=1.0)
        self._thread = None

    def write_line(self, line: str) -> None:
        line = line.strip()
        # P / O accepted silently in mock (mode change is host-side only here).
        if line.startswith("E,") or line.startswith("e,"):
            try:
                en = int(line.split(",")[1])
            except (IndexError, ValueError):
                return
            with self._lock:
                self._pending_enable = en
                if en and self._fault:
                    self._motor_en = 0
                else:
                    self._motor_en = 1 if en else 0

    def take_pending_enable(self) -> Optional[int]:
        with self._lock:
            v = self._pending_enable
            self._pending_enable = None
            return v

    def _run(self) -> None:
        while not self._stop.is_set():
            t = time.monotonic() - self._t0
            angle = (t * 40.0) % 360.0
            detent = int(angle // 30.0) % 12
            vel = 40.0 * math.cos(t)
            with self._lock:
                fault = self._fault
                motor_en = self._motor_en
            line = f"A,{angle:.1f},{detent},{vel:.1f},{fault},{motor_en}"
            self._q.put(("line", line))
            time.sleep(MOCK_PERIOD_S)
