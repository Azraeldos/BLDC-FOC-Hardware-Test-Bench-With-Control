"""Tkinter haptic / open-loop host UI."""

from __future__ import annotations

import queue
import tkinter as tk
from tkinter import messagebox, ttk
from typing import Optional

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


class HapticGui:
    PROFILE_PRESETS = {
        "1 Detents": (1, 12, 0.08, 0.0005, -45.0, 45.0, 0.0),
        "2 Range ±45": (2, 12, 0.08, 0.0005, -45.0, 45.0, 0.0),
        "2 Range ±90": (2, 12, 0.08, 0.0005, -90.0, 90.0, 0.0),
        "3 Spring": (3, 12, 0.08, 0.0005, -45.0, 45.0, 0.0),
        "4 Damper mild": (4, 12, 0.0, 0.0015, -45.0, 45.0, 0.0),
        "4 Damper thick": (4, 12, 0.0, 0.005, -45.0, 45.0, 0.0),
    }

    def __init__(self, root: tk.Tk, default_port: str = "", start_mock: bool = False):
        self.root = root
        self.root.title("BLDC_FOC Host GUI")
        self.root.minsize(440, 520)

        self._q: queue.Queue = queue.Queue()
        self._serial = SerialWorker(self._q)
        self._mock = MockWorker(self._q)
        self._worker = self._serial
        self._last_telem: Optional[dict] = None

        self.port_var = tk.StringVar(value=default_port)
        self.mock_var = tk.BooleanVar(value=start_mock)
        self.status_var = tk.StringVar(value="Disconnected")
        self.preset_var = tk.StringVar(value="3 Spring")
        self.type_label_var = tk.StringVar(value=label_from_type_id(3))

        self.detents_var = tk.StringVar(value="12")
        self.kp_var = tk.StringVar(value="0.08")
        self.kd_var = tk.StringVar(value="0.0005")
        self.min_var = tk.StringVar(value="-45")
        self.max_var = tk.StringVar(value="45")
        self.center_var = tk.StringVar(value="0")

        self.ol_amp_var = tk.StringVar(value="0.08")
        self.ol_omega_var = tk.StringVar(value="30")

        self.angle_var = tk.StringVar(value="—")
        self.detent_var = tk.StringVar(value="—")
        self.vel_var = tk.StringVar(value="—")
        self.fault_var = tk.StringVar(value="—")
        self.motor_en_var = tk.StringVar(value="—")

        self._build()
        self._apply_preset()
        self._refresh_ports()
        if start_mock:
            self.root.after(100, self._connect)
        self.root.after(TELEM_POLL_MS, self._poll_queue)
        self.root.protocol("WM_DELETE_WINDOW", self._on_close)

    def _build(self) -> None:
        pad = {"padx": 6, "pady": 4}
        frm = ttk.Frame(self.root, padding=8)
        frm.grid(row=0, column=0, sticky="nsew")
        self.root.columnconfigure(0, weight=1)
        self.root.rowconfigure(0, weight=1)

        conn = ttk.LabelFrame(frm, text="Connection", padding=6)
        conn.grid(row=0, column=0, sticky="ew", **pad)
        conn.columnconfigure(1, weight=1)

        ttk.Label(conn, text="Port").grid(row=0, column=0, sticky="w")
        self.port_combo = ttk.Combobox(conn, textvariable=self.port_var, width=18)
        self.port_combo.grid(row=0, column=1, sticky="ew", padx=4)
        ttk.Button(conn, text="Refresh", command=self._refresh_ports).grid(row=0, column=2)
        ttk.Checkbutton(
            conn, text="Mock (no hardware)", variable=self.mock_var, command=self._on_mock_toggle
        ).grid(row=1, column=0, columnspan=2, sticky="w", pady=(4, 0))
        btns = ttk.Frame(conn)
        btns.grid(row=1, column=2, sticky="e")
        ttk.Button(btns, text="Connect", command=self._connect).pack(side=tk.LEFT, padx=2)
        ttk.Button(btns, text="Disconnect", command=self._disconnect).pack(side=tk.LEFT, padx=2)

        ol = ttk.LabelFrame(frm, text="Open-loop spin (O line, mode 0)", padding=6)
        ol.grid(row=1, column=0, sticky="ew", **pad)
        ttk.Label(ol, text="amp").grid(row=0, column=0, sticky="w")
        ttk.Entry(ol, textvariable=self.ol_amp_var, width=10).grid(row=0, column=1, sticky="w", padx=4)
        ttk.Label(ol, text="omega (elec rad/s)").grid(row=0, column=2, sticky="w", padx=(8, 0))
        ttk.Entry(ol, textvariable=self.ol_omega_var, width=10).grid(row=0, column=3, sticky="w", padx=4)
        ttk.Button(ol, text="Apply open-loop", command=self._apply_open_loop).grid(
            row=0, column=4, sticky="e", padx=4
        )
        ttk.Label(
            ol, text="Then Motor ON. Does not arm by itself."
        ).grid(row=1, column=0, columnspan=5, sticky="w", pady=(4, 0))

        prof = ttk.LabelFrame(frm, text="Haptic profile (P line, mode 4)", padding=6)
        prof.grid(row=2, column=0, sticky="ew", **pad)
        for c in range(4):
            prof.columnconfigure(c, weight=1)

        ttk.Label(prof, text="Preset").grid(row=0, column=0, sticky="w")
        preset = ttk.Combobox(
            prof,
            textvariable=self.preset_var,
            values=list(self.PROFILE_PRESETS.keys()),
            state="readonly",
            width=16,
        )
        preset.grid(row=0, column=1, columnspan=2, sticky="ew", padx=4)
        preset.bind("<<ComboboxSelected>>", lambda _e: self._apply_preset())
        ttk.Button(prof, text="Apply haptic", command=self._apply_profile).grid(
            row=0, column=3, sticky="e"
        )

        ttk.Label(prof, text="Type").grid(row=1, column=0, sticky="w", pady=2)
        type_combo = ttk.Combobox(
            prof,
            textvariable=self.type_label_var,
            values=list(HAPTIC_TYPE_LABELS.keys()),
            state="readonly",
            width=28,
        )
        type_combo.grid(row=1, column=1, columnspan=3, sticky="ew", padx=4, pady=2)

        fields = [
            ("Detents", self.detents_var),
            ("kp", self.kp_var),
            ("kd", self.kd_var),
            ("min_deg", self.min_var),
            ("max_deg", self.max_var),
            ("center_deg", self.center_var),
        ]
        for i, (label, var) in enumerate(fields):
            r, c = 2 + i // 2, (i % 2) * 2
            ttk.Label(prof, text=label).grid(row=r, column=c, sticky="w", pady=2)
            ttk.Entry(prof, textvariable=var, width=12).grid(
                row=r, column=c + 1, sticky="ew", padx=4, pady=2
            )

        mot = ttk.LabelFrame(frm, text="Motor enable (E line)", padding=6)
        mot.grid(row=3, column=0, sticky="ew", **pad)
        ttk.Button(mot, text="Motor ON (E,1)", command=self._motor_on).pack(side=tk.LEFT, padx=4)
        ttk.Button(mot, text="Motor OFF (E,0)", command=self._motor_off).pack(side=tk.LEFT, padx=4)
        ttk.Label(mot, text="Apply does not arm the motor.").pack(side=tk.LEFT, padx=8)

        tel = ttk.LabelFrame(frm, text="Telemetry (A line)", padding=6)
        tel.grid(row=4, column=0, sticky="ew", **pad)
        for i, (label, var) in enumerate(
            [
                ("angle_deg", self.angle_var),
                ("detent", self.detent_var),
                ("vel_deg_s", self.vel_var),
                ("fault", self.fault_var),
                ("motor_en", self.motor_en_var),
            ]
        ):
            ttk.Label(tel, text=label).grid(row=0, column=i, sticky="w", padx=4)
            ttk.Label(tel, textvariable=var, width=10).grid(row=1, column=i, sticky="w", padx=4)

        ttk.Label(frm, textvariable=self.status_var).grid(row=5, column=0, sticky="ew", **pad)

    def _active_worker(self):
        return self._mock if self.mock_var.get() else self._serial

    def _refresh_ports(self) -> None:
        ports = list_serial_ports()
        self.port_combo["values"] = ports
        if ports and not self.port_var.get():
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
                    messagebox.showerror("Connect", "Select a serial port.")
                    return
                self._worker.connect(port)
                self.status_var.set(f"Connected ({port} @ {BAUD})")
        except Exception as exc:
            self.status_var.set(f"Connect failed: {exc}")
            messagebox.showerror("Connect", str(exc))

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
            messagebox.showwarning("Serial", "Not connected.")
            return False
        try:
            self._worker.write_line(line)
            return True
        except Exception as exc:
            self.status_var.set(f"Write failed: {exc}")
            messagebox.showerror("Serial", str(exc))
            return False

    def _apply_open_loop(self) -> None:
        try:
            amp = float(self.ol_amp_var.get())
            omega = float(self.ol_omega_var.get())
        except ValueError:
            messagebox.showerror("Open-loop", "Invalid amp / omega.")
            return
        if amp < 0.0 or amp > 0.95:
            messagebox.showerror("Open-loop", "amp must be in [0, 0.95].")
            return
        line = format_open_loop_line(amp, omega)
        if self._send(line):
            self.status_var.set(f"Sent {line} (mode 0) — then Motor ON to spin")

    def _apply_profile(self) -> None:
        t = type_id_from_label(self.type_label_var.get())
        if t is None:
            messagebox.showerror("Profile", "Select a haptic type.")
            return
        try:
            d = int(self.detents_var.get())
            kp = float(self.kp_var.get())
            kd = float(self.kd_var.get())
            mn = float(self.min_var.get())
            mx = float(self.max_var.get())
            c = float(self.center_var.get())
        except ValueError:
            messagebox.showerror("Profile", "Invalid numeric field.")
            return
        line = format_profile_line(t, d, kp, kd, mn, mx, c)
        if self._send(line):
            self.status_var.set(f"Sent {line}")

    def _motor_on(self) -> None:
        if not messagebox.askokcancel(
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

    def _poll_queue(self) -> None:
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
        self.root.after(TELEM_POLL_MS, self._poll_queue)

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

    def _on_close(self) -> None:
        try:
            if self._worker.connected:
                self._worker.write_line("E,0")
        except Exception:
            pass
        self._disconnect()
        self.root.destroy()
