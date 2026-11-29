"""MockWorker mirrors firmware enable / fault rules for UI bring-up."""

from __future__ import annotations

import queue
import time

from Frontend.protocol import parse_telemetry
from Frontend.workers import MockWorker


def test_mock_telemetry_shape():
    q: queue.Queue = queue.Queue()
    w = MockWorker(q)
    w.connect()
    try:
        kind, line = q.get(timeout=1.0)
        assert kind == "line"
        telem = parse_telemetry(line)
        assert telem is not None
        assert set(telem) == {"angle", "detent", "vel", "fault", "motor_en"}
        assert telem["motor_en"] == 0
        assert telem["fault"] == 0
    finally:
        w.disconnect()


def test_mock_enable_disable():
    q: queue.Queue = queue.Queue()
    w = MockWorker(q)
    w.connect()
    try:
        w.write_line("E,1")
        assert w.take_pending_enable() == 1
        deadline = time.monotonic() + 1.0
        while time.monotonic() < deadline:
            kind, line = q.get(timeout=0.5)
            if kind != "line":
                continue
            telem = parse_telemetry(line)
            if telem and telem["motor_en"] == 1:
                break
        else:
            raise AssertionError("motor_en never became 1")

        w.write_line("E,0")
        assert w.take_pending_enable() == 0
        deadline = time.monotonic() + 1.0
        while time.monotonic() < deadline:
            kind, line = q.get(timeout=0.5)
            if kind != "line":
                continue
            telem = parse_telemetry(line)
            if telem and telem["motor_en"] == 0:
                return
        raise AssertionError("motor_en never cleared")
    finally:
        w.disconnect()


def test_mock_fault_blocks_enable():
    q: queue.Queue = queue.Queue()
    w = MockWorker(q)
    w.connect()
    try:
        with w._lock:
            w._fault = 1
        w.write_line("E,1")
        assert w.take_pending_enable() == 1
        deadline = time.monotonic() + 1.0
        saw_faulted = False
        while time.monotonic() < deadline:
            kind, line = q.get(timeout=0.5)
            if kind != "line":
                continue
            telem = parse_telemetry(line)
            if telem is None:
                continue
            assert telem["motor_en"] == 0
            if telem["fault"] == 1:
                saw_faulted = True
                break
        assert saw_faulted
    finally:
        w.disconnect()


def test_mock_profile_and_open_loop_accepted_silently():
    q: queue.Queue = queue.Queue()
    w = MockWorker(q)
    w.connect()
    try:
        w.write_line("P,3,12,0.08,0.0005,-45,45,0")
        w.write_line("O,0.08,30")
        assert w.take_pending_enable() is None
    finally:
        w.disconnect()
