"""GTK3 haptic / open-loop host UI (PyGObject)."""

from __future__ import annotations

import queue
from typing import Optional

import gi

gi.require_version("Gtk", "3.0")
from gi.repository import GLib, Gtk  # noqa: E402

from .protocol import (
    BAUD,
    HAPTIC_TYPE_LABELS,
    TELEM_POLL_MS,
    format_open_loop_line,
    format_profile_line,
    label_from_type_id,
    parse_telemetry,
    type_id_from_label,
)
from .workers import MockWorker, SerialWorker, list_serial_ports


def show_error(parent: Optional[Gtk.Window], title: str, message: str) -> None:
    dialog = Gtk.MessageDialog(
        transient_for=parent,
        flags=0,
        message_type=Gtk.MessageType.ERROR,
        buttons=Gtk.ButtonsType.OK,
        text=title,
    )
    dialog.format_secondary_text(message)
    dialog.run()
    dialog.destroy()


def show_warning(parent: Optional[Gtk.Window], title: str, message: str) -> None:
    dialog = Gtk.MessageDialog(
        transient_for=parent,
        flags=0,
        message_type=Gtk.MessageType.WARNING,
        buttons=Gtk.ButtonsType.OK,
        text=title,
    )
    dialog.format_secondary_text(message)
    dialog.run()
    dialog.destroy()


def ask_ok_cancel(parent: Optional[Gtk.Window], title: str, message: str) -> bool:
    dialog = Gtk.MessageDialog(
        transient_for=parent,
        flags=0,
        message_type=Gtk.MessageType.QUESTION,
        buttons=Gtk.ButtonsType.OK_CANCEL,
        text=title,
    )
    dialog.format_secondary_text(message)
    response = dialog.run()
    dialog.destroy()
    return response == Gtk.ResponseType.OK


class _EntryVar:
    def __init__(self, entry: Gtk.Entry) -> None:
        self._entry = entry

    def get(self) -> str:
        return self._entry.get_text()

    def set(self, value: str) -> None:
        self._entry.set_text(value)


class _LabelVar:
    def __init__(self, label: Gtk.Label) -> None:
        self._label = label

    def get(self) -> str:
        return self._label.get_text()

    def set(self, value: str) -> None:
        self._label.set_text(value)


class _ComboVar:
    """Readonly ComboBoxText: get/set by list text."""

    def __init__(self, combo: Gtk.ComboBoxText) -> None:
        self._combo = combo

    def get(self) -> str:
        return self._combo.get_active_text() or ""

    def set(self, value: str) -> None:
        model = self._combo.get_model()
        if model is not None:
            for i, row in enumerate(model):
                if row[0] == value:
                    self._combo.set_active(i)
                    return
        self._combo.append_text(value)
        model = self._combo.get_model()
        if model is None:
            return
        for i, row in enumerate(model):
            if row[0] == value:
                self._combo.set_active(i)
                return


class _PortVar:
    """ComboBoxText-with-entry: typed or selected port string."""

    def __init__(self, combo: Gtk.ComboBoxText) -> None:
        self._combo = combo
        child = combo.get_child()
        self._entry = child if isinstance(child, Gtk.Entry) else None

    def get(self) -> str:
        if self._entry is not None:
            return self._entry.get_text()
        return self._combo.get_active_text() or ""

    def set(self, value: str) -> None:
        if self._entry is not None:
            self._entry.set_text(value)
            return
        model = self._combo.get_model()
        if model is not None:
            for i, row in enumerate(model):
                if row[0] == value:
                    self._combo.set_active(i)
                    return
        self._combo.append_text(value)
        model = self._combo.get_model()
        if model is None:
            return
        for i, row in enumerate(model):
            if row[0] == value:
                self._combo.set_active(i)
                return


class _CheckVar:
    def __init__(self, check: Gtk.CheckButton) -> None:
        self._check = check

    def get(self) -> bool:
        return bool(self._check.get_active())

    def set(self, value: bool) -> None:
        self._check.set_active(bool(value))


class HapticGui:
    PROFILE_PRESETS = {
        "1 Detents": (1, 12, 0.08, 0.0005, -45.0, 45.0, 0.0),
        "2 Range ±45": (2, 12, 0.08, 0.0005, -45.0, 45.0, 0.0),
        "2 Range ±90": (2, 12, 0.08, 0.0005, -90.0, 90.0, 0.0),
        "3 Spring": (3, 12, 0.08, 0.0005, -45.0, 45.0, 0.0),
        "4 Damper mild": (4, 12, 0.0, 0.0015, -45.0, 45.0, 0.0),
        "4 Damper thick": (4, 12, 0.0, 0.005, -45.0, 45.0, 0.0),
    }

    def __init__(
        self,
        root: Gtk.Window,
        default_port: str = "",
        start_mock: bool = False,
    ):
        self.root = root
        self.root.set_title("BLDC_FOC Host GUI")
        self.root.set_default_size(480, 560)
        self.root.set_border_width(8)

        self._q: queue.Queue = queue.Queue()
        self._serial = SerialWorker(self._q)
        self._mock = MockWorker(self._q)
        self._worker = self._serial
        self._last_telem: Optional[dict] = None
        self._closing = False

        self._build()

        if default_port:
            self.port_var.set(default_port)
        self.mock_var.set(start_mock)

        self._apply_preset()
        self._refresh_ports()
        if start_mock:
            GLib.timeout_add(100, self._connect_once)
        GLib.timeout_add(TELEM_POLL_MS, self._poll_queue)
        self.root.connect("delete-event", self._on_delete)

    def _connect_once(self) -> bool:
        self._connect()
        return False

    def _frame(self, parent: Gtk.Box, title: str) -> Gtk.Box:
        frame = Gtk.Frame(label=title)
        frame.set_margin_bottom(6)
        inner = Gtk.Box(orientation=Gtk.Orientation.VERTICAL, spacing=4)
        inner.set_margin_start(6)
        inner.set_margin_end(6)
        inner.set_margin_top(6)
        inner.set_margin_bottom(6)
        frame.add(inner)
        parent.pack_start(frame, False, False, 0)
        return inner

    def _labeled_entry(self, parent: Gtk.Box, label: str, width: int = 12) -> _EntryVar:
        row = Gtk.Box(orientation=Gtk.Orientation.HORIZONTAL, spacing=6)
        row.pack_start(Gtk.Label(label=label, xalign=0), False, False, 0)
        entry = Gtk.Entry()
        entry.set_width_chars(width)
        row.pack_start(entry, False, False, 0)
        parent.pack_start(row, False, False, 0)
        return _EntryVar(entry)

    def _build(self) -> None:
        outer = Gtk.Box(orientation=Gtk.Orientation.VERTICAL, spacing=4)
        self.root.add(outer)

        # --- Connection ---
        conn = self._frame(outer, "Connection")
        port_row = Gtk.Box(orientation=Gtk.Orientation.HORIZONTAL, spacing=6)
        port_row.pack_start(Gtk.Label(label="Port", xalign=0), False, False, 0)
        self._port_combo = Gtk.ComboBoxText.new_with_entry()
        self._port_combo.set_hexpand(True)
        port_row.pack_start(self._port_combo, True, True, 0)
        refresh_btn = Gtk.Button(label="Refresh")
        refresh_btn.connect("clicked", lambda _b: self._refresh_ports())
        port_row.pack_start(refresh_btn, False, False, 0)
        conn.pack_start(port_row, False, False, 0)
        self.port_var = _PortVar(self._port_combo)

        mock_row = Gtk.Box(orientation=Gtk.Orientation.HORIZONTAL, spacing=6)
        self._mock_check = Gtk.CheckButton(label="Mock (no hardware)")
        self._mock_check.connect("toggled", lambda _b: self._on_mock_toggle())
        mock_row.pack_start(self._mock_check, False, False, 0)
        self.mock_var = _CheckVar(self._mock_check)

        btn_row = Gtk.Box(orientation=Gtk.Orientation.HORIZONTAL, spacing=6)
        connect_btn = Gtk.Button(label="Connect")
        connect_btn.connect("clicked", lambda _b: self._connect())
        disconnect_btn = Gtk.Button(label="Disconnect")
        disconnect_btn.connect("clicked", lambda _b: self._disconnect())
        btn_row.pack_end(disconnect_btn, False, False, 0)
        btn_row.pack_end(connect_btn, False, False, 0)
        mock_row.pack_end(btn_row, False, False, 0)
        conn.pack_start(mock_row, False, False, 0)

        # --- Open-loop ---
        ol = self._frame(outer, "Open-loop spin (O line, mode 0)")
        ol_row = Gtk.Box(orientation=Gtk.Orientation.HORIZONTAL, spacing=6)
        ol_row.pack_start(Gtk.Label(label="amp", xalign=0), False, False, 0)
        ol_amp = Gtk.Entry()
        ol_amp.set_width_chars(10)
        ol_amp.set_text("0.08")
        ol_row.pack_start(ol_amp, False, False, 0)
        self.ol_amp_var = _EntryVar(ol_amp)

        ol_row.pack_start(Gtk.Label(label="omega (elec rad/s)", xalign=0), False, False, 0)
        ol_omega = Gtk.Entry()
        ol_omega.set_width_chars(10)
        ol_omega.set_text("30")
        ol_row.pack_start(ol_omega, False, False, 0)
        self.ol_omega_var = _EntryVar(ol_omega)

        ol_apply = Gtk.Button(label="Apply open-loop")
        ol_apply.connect("clicked", lambda _b: self._apply_open_loop())
        ol_row.pack_start(ol_apply, False, False, 0)
        ol.pack_start(ol_row, False, False, 0)
        ol.pack_start(
            Gtk.Label(label="Then Motor ON. Does not arm by itself.", xalign=0),
            False,
            False,
            0,
        )

        # --- Motor enable ---
        mot = self._frame(outer, "Motor enable (E line)")
        mot_row = Gtk.Box(orientation=Gtk.Orientation.HORIZONTAL, spacing=6)
        on_btn = Gtk.Button(label="Motor ON (E,1)")
        on_btn.connect("clicked", lambda _b: self._motor_on())
        off_btn = Gtk.Button(label="Motor OFF (E,0)")
        off_btn.connect("clicked", lambda _b: self._motor_off())
        mot_row.pack_start(on_btn, False, False, 0)
        mot_row.pack_start(off_btn, False, False, 0)
        mot_row.pack_start(
            Gtk.Label(label="Apply does not arm the motor.", xalign=0),
            False,
            False,
            0,
        )
        mot.pack_start(mot_row, False, False, 0)

        # --- Haptic profile ---
        prof = self._frame(outer, "Haptic profile (P line, mode 4)")
        preset_row = Gtk.Box(orientation=Gtk.Orientation.HORIZONTAL, spacing=6)
        preset_row.pack_start(Gtk.Label(label="Preset", xalign=0), False, False, 0)
        self._preset_combo = Gtk.ComboBoxText()
        for name in self.PROFILE_PRESETS:
            self._preset_combo.append_text(name)
        self._preset_combo.set_active(3)  # "3 Spring"
        self._preset_combo.connect("changed", lambda _c: self._apply_preset())
        preset_row.pack_start(self._preset_combo, True, True, 0)
        self.preset_var = _ComboVar(self._preset_combo)
        hap_apply = Gtk.Button(label="Apply haptic")
        hap_apply.connect("clicked", lambda _b: self._apply_profile())
        preset_row.pack_start(hap_apply, False, False, 0)
        prof.pack_start(preset_row, False, False, 0)

        type_row = Gtk.Box(orientation=Gtk.Orientation.HORIZONTAL, spacing=6)
        type_row.pack_start(Gtk.Label(label="Type", xalign=0), False, False, 0)
        self._type_combo = Gtk.ComboBoxText()
        for label in HAPTIC_TYPE_LABELS:
            self._type_combo.append_text(label)
        self._type_combo.set_active(2)  # type 3 spring label
        type_row.pack_start(self._type_combo, True, True, 0)
        self.type_label_var = _ComboVar(self._type_combo)
        prof.pack_start(type_row, False, False, 0)

        fields_grid = Gtk.Grid()
        fields_grid.set_column_spacing(8)
        fields_grid.set_row_spacing(4)
        field_defs = [
            ("Detents", "12"),
            ("kp", "0.08"),
            ("kd", "0.0005"),
            ("min_deg", "-45"),
            ("max_deg", "45"),
            ("center_deg", "0"),
        ]
        self._field_entries: dict[str, _EntryVar] = {}
        for i, (label, default) in enumerate(field_defs):
            r, c = i // 2, (i % 2) * 2
            fields_grid.attach(Gtk.Label(label=label, xalign=0), c, r, 1, 1)
            entry = Gtk.Entry()
            entry.set_width_chars(12)
            entry.set_text(default)
            fields_grid.attach(entry, c + 1, r, 1, 1)
            self._field_entries[label] = _EntryVar(entry)
        self.detents_var = self._field_entries["Detents"]
        self.kp_var = self._field_entries["kp"]
        self.kd_var = self._field_entries["kd"]
        self.min_var = self._field_entries["min_deg"]
        self.max_var = self._field_entries["max_deg"]
        self.center_var = self._field_entries["center_deg"]
        prof.pack_start(fields_grid, False, False, 0)

        # --- Telemetry ---
        tel = self._frame(outer, "Telemetry (A line)")
        tel_grid = Gtk.Grid()
        tel_grid.set_column_spacing(12)
        tel_grid.set_row_spacing(2)
        telem_defs = [
            ("angle_deg", "—"),
            ("detent", "—"),
            ("vel_deg_s", "—"),
            ("fault", "—"),
            ("motor_en", "—"),
        ]
        telem_vars: list[_LabelVar] = []
        for i, (label, default) in enumerate(telem_defs):
            tel_grid.attach(Gtk.Label(label=label, xalign=0), i, 0, 1, 1)
            val = Gtk.Label(label=default, xalign=0)
            val.set_width_chars(10)
            tel_grid.attach(val, i, 1, 1, 1)
            telem_vars.append(_LabelVar(val))
        (
            self.angle_var,
            self.detent_var,
            self.vel_var,
            self.fault_var,
            self.motor_en_var,
        ) = telem_vars
        tel.pack_start(tel_grid, False, False, 0)

        status = Gtk.Label(label="Disconnected", xalign=0)
        outer.pack_start(status, False, False, 0)
        self.status_var = _LabelVar(status)

    def _active_worker(self):
        return self._mock if self.mock_var.get() else self._serial

    def _refresh_ports(self) -> None:
        ports = list_serial_ports()
        current = self.port_var.get()
        # Clear existing items from ComboBoxText-with-entry
        self._port_combo.remove_all()
        for p in ports:
            self._port_combo.append_text(p)
        if current:
            self.port_var.set(current)
        elif ports:
            self.port_var.set(ports[0])

    def _on_mock_toggle(self) -> None:
        self._disconnect()
        if self.mock_var.get():
            self.status_var.set("Mock mode — press Connect")
        else:
            self.status_var.set("Disconnected")

    def _connect(self) -> None:
        self._disconnect()
        self._worker = self._active_worker()
        try:
            if self.mock_var.get():
                self._worker.connect("")
                self.status_var.set("Connected (mock)")
            else:
                port = self.port_var.get().strip()
                if not port:
                    show_error(self.root, "Connect", "Select a serial port.")
                    return
                self._worker.connect(port)
                self.status_var.set(f"Connected ({port} @ {BAUD})")
        except Exception as exc:
            self.status_var.set(f"Connect failed: {exc}")
            show_error(self.root, "Connect", str(exc))

    def _disconnect(self) -> None:
        self._serial.disconnect()
        self._mock.disconnect()
        if not self.mock_var.get():
            self.status_var.set("Disconnected")
        self.angle_var.set("—")
        self.detent_var.set("—")
        self.vel_var.set("—")
        self.fault_var.set("—")
        self.motor_en_var.set("—")

    def _apply_preset(self) -> None:
        preset = self.PROFILE_PRESETS.get(self.preset_var.get())
        if not preset:
            return
        t, d, kp, kd, mn, mx, c = preset
        self.type_label_var.set(label_from_type_id(t))
        self.detents_var.set(str(d))
        self.kp_var.set(str(kp))
        self.kd_var.set(str(kd))
        self.min_var.set(str(mn))
        self.max_var.set(str(mx))
        self.center_var.set(str(c))

    def _send(self, line: str) -> bool:
        if not self._worker.connected:
            show_warning(self.root, "Serial", "Not connected.")
            return False
        try:
            self._worker.write_line(line)
            return True
        except Exception as exc:
            self.status_var.set(f"Write failed: {exc}")
            show_error(self.root, "Serial", str(exc))
            return False

    def _apply_open_loop(self) -> None:
        try:
            amp = float(self.ol_amp_var.get())
            omega = float(self.ol_omega_var.get())
        except ValueError:
            show_error(self.root, "Open-loop", "Invalid amp / omega.")
            return
        if amp < 0.0 or amp > 0.95:
            show_error(self.root, "Open-loop", "amp must be in [0, 0.95].")
            return
        line = format_open_loop_line(amp, omega)
        if self._send(line):
            self.status_var.set(f"Sent {line} (mode 0) — then Motor ON to spin")

    def _apply_profile(self) -> None:
        t = type_id_from_label(self.type_label_var.get())
        if t is None:
            show_error(self.root, "Profile", "Select a haptic type.")
            return
        try:
            d = int(self.detents_var.get())
            kp = float(self.kp_var.get())
            kd = float(self.kd_var.get())
            mn = float(self.min_var.get())
            mx = float(self.max_var.get())
            c = float(self.center_var.get())
        except ValueError:
            show_error(self.root, "Profile", "Invalid numeric field.")
            return
        line = format_profile_line(t, d, kp, kd, mn, mx, c)
        if self._send(line):
            self.status_var.set(f"Sent {line}")

    def _motor_on(self) -> None:
        if not ask_ok_cancel(
            self.root,
            "Motor ON",
            "Enable the motor drive (E,1)?\n\n"
            "Ensure open-loop or haptic is applied, amp is modest, and the shaft is clear.",
        ):
            return
        if self._send("E,1"):
            self.status_var.set("Sent E,1 — waiting for telemetry motor_en")

    def _motor_off(self) -> None:
        if self._send("E,0"):
            self.status_var.set("Sent E,0")

    def _poll_queue(self) -> bool:
        if self._closing:
            return False
        try:
            while True:
                kind, payload = self._q.get_nowait()
                if kind == "error":
                    self.status_var.set(f"Serial error: {payload}")
                    self._disconnect()
                elif kind == "line":
                    self._on_line(payload)
        except queue.Empty:
            pass
        return True

    def _on_line(self, line: str) -> None:
        telem = parse_telemetry(line)
        if telem is None:
            return
        self._last_telem = telem
        self.angle_var.set(f"{telem['angle']:.1f}")
        self.detent_var.set(str(telem["detent"]))
        self.vel_var.set(f"{telem['vel']:.1f}")
        self.fault_var.set(str(telem["fault"]))
        self.motor_en_var.set(str(telem["motor_en"]))

        pending = self._worker.take_pending_enable()
        if pending == 1 and telem["motor_en"] == 0 and telem["fault"] != 0:
            self.status_var.set("Enable rejected while faulted (clear fault in Watch first)")

    def _on_delete(self, _widget, _event) -> bool:
        if not self._closing:
            self._on_close()
        return True  # we destroy ourselves in _on_close

    def _on_close(self) -> None:
        self._closing = True
        try:
            if self._worker.connected:
                self._worker.write_line("E,0")
        except Exception:
            pass
        self._disconnect()
        self.root.destroy()
