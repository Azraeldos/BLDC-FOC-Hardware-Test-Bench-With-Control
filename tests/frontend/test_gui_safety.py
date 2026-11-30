"""REQ-GUI-02..04: host GUI enable / amp / disarm safety behaviors."""

from __future__ import annotations

from typing import Optional
from unittest.mock import patch

import pytest

gi = pytest.importorskip("gi")
gi.require_version("Gtk", "3.0")
from gi.repository import Gtk  # noqa: E402

from Frontend.app import HapticGui


class FakeWorker:
    """Records writes; never opens a COM port."""

    def __init__(self) -> None:
        self.writes: list[str] = []
        self._connected = False
        self._pending_enable: Optional[int] = None

    @property
    def connected(self) -> bool:
        return self._connected

    def connect(self, _port: str = "") -> None:
        self._connected = True

    def disconnect(self) -> None:
        self._connected = False

    def write_line(self, line: str) -> None:
        if not self._connected:
            raise RuntimeError("not connected")
        payload = line if line.endswith("\n") else line + "\n"
        self.writes.append(payload.rstrip("\n"))
        if payload.startswith("E,") or payload.startswith("e,"):
            try:
                self._pending_enable = int(payload.strip().split(",")[1])
            except (IndexError, ValueError):
                self._pending_enable = None

    def take_pending_enable(self) -> Optional[int]:
        v = self._pending_enable
        self._pending_enable = None
        return v


@pytest.fixture(scope="module")
def gtk_ready():
    """Ensure GTK can init once for the module (needs display / xvfb)."""
    ok, _argv = Gtk.init_check([])
    if not ok:
        pytest.skip("GTK display unavailable")
    yield


@pytest.fixture
def gui(gtk_ready):
    win = Gtk.Window(type=Gtk.WindowType.TOPLEVEL)
    win.set_default_size(1, 1)
    g = HapticGui(win, start_mock=False)
    fake = FakeWorker()
    g._serial = fake
    g._mock = fake
    g._worker = fake
    fake.connect()
    yield g, fake
    try:
        fake.disconnect()
    except Exception:
        pass
    try:
        g._closing = True
        win.destroy()
    except Exception:
        pass
    while Gtk.events_pending():
        Gtk.main_iteration_do(False)


def test_open_loop_rejects_amp_over_limit(gui):
    g, fake = gui
    fake.writes.clear()
    g.ol_amp_var.set("1.0")
    g.ol_omega_var.set("30")
    with patch("Frontend.app.show_error") as err:
        g._apply_open_loop()
        err.assert_called_once()
    assert fake.writes == []


def test_open_loop_sends_o_not_enable(gui):
    g, fake = gui
    fake.writes.clear()
    g.ol_amp_var.set("0.08")
    g.ol_omega_var.set("30")
    with patch("Frontend.app.show_error"):
        g._apply_open_loop()
    assert fake.writes == ["O,0.08,30.0"]
    assert not any(w.upper().startswith("E,1") for w in fake.writes)


def test_profile_apply_sends_p_not_enable(gui):
    g, fake = gui
    fake.writes.clear()
    g.preset_var.set("3 Spring")
    g._apply_preset()
    with patch("Frontend.app.show_error"):
        g._apply_profile()
    assert len(fake.writes) == 1
    assert fake.writes[0].startswith("P,3,")
    assert not any(w.upper().startswith("E,1") for w in fake.writes)


def test_motor_on_requires_confirm(gui):
    g, fake = gui
    fake.writes.clear()
    with patch("Frontend.app.ask_ok_cancel", return_value=False):
        g._motor_on()
    assert fake.writes == []

    with patch("Frontend.app.ask_ok_cancel", return_value=True):
        g._motor_on()
    assert fake.writes == ["E,1"]


def test_motor_off_sends_e0(gui):
    g, fake = gui
    fake.writes.clear()
    with patch("Frontend.app.show_warning"):
        g._motor_off()
    assert fake.writes == ["E,0"]


def test_close_disarms_when_connected(gui):
    g, fake = gui
    fake.writes.clear()
    with patch.object(g.root, "destroy"):
        g._on_close()
    assert "E,0" in fake.writes
    assert fake.connected is False


def test_faulted_enable_status(gui):
    g, fake = gui
    fake._pending_enable = 1
    g._on_line("A,10.0,0,0.0,1,0")
    assert "fault" in g.status_var.get().lower()
