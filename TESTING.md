# BLDC_FOC verification & validation

Traceable V&V for the NUCLEO-F446RE voltage-FOC firmware. Host unit tests run without hardware; HIL procedures use the debugger Watch window and USART2 VCP @ 115200 8N1.

Abort anytime with `g_motor_en = 0`. Keep motor supply ready before enabling.

---

## Requirements

| ID | Requirement | Verification |
|----|-------------|--------------|
| REQ-SAFE-01 | Motor PWM runs only when `g_motor_en==1` and `g_fault==0` | Host boot default; HIL-SAFE; HIL-FLT |
| REQ-SAFE-02 | Drive amplitude is clamped to ≤ 0.95 | `FocMath.AmpClampContract`; control path |
| REQ-SAFE-03 | Valid serial `P` never sets `g_motor_en` | `ProfileParse.DoesNotRequireMotorEnable`; HIL-HAP |
| REQ-ICD-01 | Valid `P,<type>,…` updates haptic params and sets `g_mode=4` | Host `ProfileParse.*`; HIL-HAP |
| REQ-ICD-02 | Invalid `P` lines are rejected (silent ignore) | Host reject cases |
| REQ-FLT-01 | Active nFAULT (PC8 low, `g_fault_en`) latches `g_fault`, stops PWM, clears enable | HIL-FLT |
| REQ-FOC-01 | Inverse Park/Clarke and angle wraps are numerically correct | Host `FocMath.*`, `As5600Math.*` |
| REQ-HAP-01 | Haptic profiles produce restoring / damping `vq` within ±amp | Host `Haptic.*` |
| REQ-CAL-01 | Flash calib accepts magic/version/CRC/pole_pairs only | Host `CalibCrc.*`; HIL-ALN |
| REQ-GUI-01 | Host parses `A` telemetry and formats `O`/`P`/`E` per ICD | `tests/frontend/test_protocol*` |
| REQ-GUI-02 | Host never arms motor via `O`/`P`; `E,1` only after confirm | `tests/frontend/test_gui_safety` |
| REQ-GUI-03 | Window close path disarms (`E,0`) when connected | `tests/frontend/test_gui_safety` |
| REQ-GUI-04 | Open-loop amp outside `[0, 0.95]` rejected in UI | `tests/frontend/test_gui_safety` |

---

## Host unit tests

Standalone CMake project (native toolchain, GoogleTest):

```bash
cmake -S tests/host -B build/host -DCMAKE_BUILD_TYPE=Debug
cmake --build build/host
ctest --test-dir build/host --output-on-failure
```

| Suite | Covers |
|-------|--------|
| `test_foc_math` | wraps, clamp, `foc_dq_to_abc`, amp limit |
| `test_as5600_math` | raw→mech→deg/elec |
| `test_profile_parse` | `P` ICD accept/reject (REQ-ICD-*) |
| `test_haptic_pi` | detents, spring/range/damper, PI anti-windup |
| `test_calib_crc` | calib image validation |
| `test_boot_defaults` | default motor enable off |

### Frontend host GUI (pytest)

Needs GTK3 bindings (`python3-gi`, `gir1.2-gtk-3.0`) and a display (`xvfb-run` on headless CI):

```bash
pip install -r Frontend/requirements.txt -r Frontend/requirements-dev.txt
pytest tests/frontend -q
```

| Suite | Covers |
|-------|--------|
| `test_protocol` | `A` parse accept/reject; `O`/`P` formatters (REQ-GUI-01) |
| `test_mock_worker` | Mock enable/disable; fault blocks `E,1`; telemetry shape |
| `test_gui_safety` | Amp reject; `O`/`P` never arm; confirm→`E,1`; close→`E,0` (REQ-GUI-02..04) |

---

## HIL procedures

### Common preconditions

1. Firmware flashed; ST-Link connected; Mini powered; motor phases attached.
2. Debugger Watch: `g_motor_en`, `g_mode`, `g_fault`, `g_enc_found`, `g_angle_deg`, haptic/`g_amp` as needed.
3. Start each procedure with `g_motor_en = 0` unless noted.

### HIL-ENC — Encoder alive

| Step | Action | Pass |
|------|--------|------|
| 1 | Boot, leave `g_motor_en=0` | `g_enc_found==1` |
| 2 | Rotate shaft by hand | `g_enc_raw` / `g_angle_deg` change |

Abort: if encoder dead after NRST only, unplug USB (full power cycle) — I2C can stick.

### HIL-SAFE — Boot safety (REQ-SAFE-01)

| Step | Action | Pass |
|------|--------|------|
| 1 | Power-cycle / reset after flash | Motor does **not** spin |
| 2 | Confirm Watch | `g_motor_en==0` |

### HIL-OL — Open-loop spin

| Setting | Value |
|---------|-------|
| `g_mode` | `0` |
| `g_amp` | `0.08` |
| `g_omega` | `30` |
| `g_motor_en` | `1` |

Pass: shaft spins. Then `g_motor_en=0` → stops within ~1 s.

### HIL-ALN — Align + optional save (REQ-CAL-01)

**Note:** Align drives with `g_align_amp` while `g_motor_en` is cleared — clear space around the shaft.

| Step | Action | Pass |
|------|--------|------|
| 1 | Set `g_pole_pairs`, `g_align_req=1` | `g_align_busy` then `g_align_done==1` |
| 2 | Optional `g_save_req=1` | `g_save_ok==1` |
| 3 | Reset | `g_calib_loaded==1`, `g_align_done==1` |

### HIL-TQ — Torque both signs

Mode `1`, small `g_vq` (±0.05), `g_amp` 0.08–0.15, `g_motor_en=1`. Pass: shaft effort reverses with `g_vq` sign. Disable after.

### HIL-SPD / HIL-POS — Closed-loop smoke

- Speed (mode 2): modest `g_omega`; no runaway; disable clears PWM.
- Position (mode 3): set `g_pos_ref` near `g_mech_unwrapped`; small steps (±0.5 rad); disable clears PWM.

### HIL-HAP — Haptic + serial ICD (REQ-ICD-01, REQ-SAFE-03)

**A. Watch path:** set `g_mode=4`, profile params, `g_amp=0.15`, `g_motor_en=1` — feel matches type 1–4.

**B. Serial path (RX regression):** with control running, send e.g.

```text
P,3,12,0.08,0.0005,-45,45,0
```

Pass: `g_mode==4` and haptic globals update; **`g_motor_en` unchanged** by the `P` line. Arm with Watch or `E,1` (rejected while faulted). Telemetry `A,<angle>,<detent>,<vel>,<fault>,<motor_en>` continues ~60 Hz.

### HIL-FLT — Fault inject (REQ-FLT-01)

Requires nFAULT wired to PC8.

| Step | Action | Pass |
|------|--------|------|
| 1 | Enable motor in a low-amp mode | Running |
| 2 | Pull nFAULT low | `g_fault==1`, `g_motor_en==0`, EN low; `A` fault field `1` |
| 3 | Release pin, `g_fault_clr=1` | `g_fault==0`; re-enable only after explicit `g_motor_en=1` |

### HIL-GUI — Host GUI serial path (REQ-GUI-*, REQ-SAFE-03)

Preconditions: firmware flashed; ST-Link VCP enumerated; Mini powered; align done if using haptics. Start with motor disabled.

| Step | Action | Pass |
|------|--------|------|
| 1 | `python -m Frontend --port COMx` → Connect | Status Connected; telem fields update |
| 2 | Apply haptic (e.g. Spring) | Watch: `g_mode==4`, haptic params match; **`g_motor_en` unchanged** |
| 3 | Motor ON (confirm dialog) | Telemetry `motor_en=1`; shaft feels profile |
| 4 | Close GUI window | Firmware disarms (`g_motor_en==0` / telem `motor_en=0`) within ~1 s |

Abort: Motor OFF or `g_motor_en=0` anytime. Keep amp modest and shaft clear.

---

## Evidence tips (portfolio / interviews)

- Keep a short log: date, firmware SHA, HIL IDs run, pass/fail.
- Host CI on every PR proves math/ICD/GUI safety without the bench.
- Cite REQ IDs when discussing safety interlocks and serial ICD in interviews.
