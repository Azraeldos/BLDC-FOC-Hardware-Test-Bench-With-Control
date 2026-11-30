# BLDC_FOC

STM32 firmware for BLDC motor bring-up and sensor-aligned **voltage FOC** on a **NUCLEO-F446RE** with a **SimpleFOC Mini v1.0** (DRV8313) power stage and an **AS5600** magnetic encoder.

## Hardware

| Piece | Role |
|-------|------|
| NUCLEO-F446RE | MCU |
| SimpleFOC Mini v1.0 (DRV8313) | 3-PWM + EN gate driver |
| AS5600 | Magnetic angle sensor (I2C @ 400 kHz) |
| BLDC motor | 3-phase load |

### Pin map

| Function | MCU pin | Mini / sensor |
|----------|---------|---------------|
| Phase U PWM | PA8 (TIM1_CH1) | IN1 |
| Phase V PWM | PA9 (TIM1_CH2) | IN2 |
| Phase W PWM | PA10 (TIM1_CH3) | IN3 |
| Driver enable | PC7 | EN |
| Driver fault (optional) | PC8 | nFAULT (active-low) |
| I2C1 SCL | PB6 | AS5600 SCL |
| I2C1 SDA | PB7 | AS5600 SDA |
| USART2 TX (VCP) | PA2 | ST-Link virtual COM |
| USART2 RX (VCP) | PA3 | ST-Link virtual COM |

Motor phases → Mini **M1 / M2 / M3**. Motor supply goes to the Mini (not USB alone). Share GND with the Nucleo.

---

## Workflow

Do these in order. Use the debugger **Watch** window for `g_*` variables. Keep `g_motor_en = 0` until a step says to enable. Kill the motor anytime with `g_motor_en = 0`.

### 0) Build & flash

1. Build the CMake target for NUCLEO-F446RE.
2. Flash over ST-Link.
3. Power the Mini supply and connect the motor.

### 1) Encoder

| Setting | Value |
|---------|-------|
| `g_motor_en` | `0` |

- `g_enc_found` should be `1`.
- Turn the shaft → `g_enc_raw` / `g_angle_deg` move.

If the encoder looks dead after a button reset, **unplug USB** (full power cycle) — I2C can stick when reset alone does not clear it.

### 2) Open-loop spin (optional)

| Setting | Value |
|---------|-------|
| `g_mode` | `0` |
| `g_amp` | `0.08` |
| `g_omega` | `30` |
| `g_motor_en` | `1` |

Motor should spin. Then set `g_motor_en = 0`.

### 3) Align (required once before modes 1–4)

| Setting | Value |
|---------|-------|
| `g_pole_pairs` | your motor |
| `g_motor_en` | `0` (align drives itself) |
| `g_align_req` | `1` |

Wait until `g_align_done == 1`. Optional: `g_save_req = 1` → `g_save_ok == 1` (keeps offset across reboot).

### 4) Torque FOC (optional check)

| Setting | Value |
|---------|-------|
| `g_mode` | `1` |
| `g_vd` | `0` |
| `g_vq` | `0.05` (small) |
| `g_amp` | `0.08` … `0.15` |
| `g_motor_en` | `1` |

Shaft should push; flip `g_vq` sign → other way. Then `g_motor_en = 0`.

### 5) Speed (optional)

| Setting | Value |
|---------|-------|
| `g_mode` | `2` |
| `g_omega` | speed ref [elec rad/s] |
| `g_kp_speed` / `g_ki_speed` | tune |
| `g_motor_en` | `1` |

### 6) Position (optional)

| Setting | Value |
|---------|-------|
| `g_pos_ref` | near `g_mech_unwrapped` first |
| `g_mode` | `3` |
| `g_amp` / `g_omega_max` | modest |
| `g_motor_en` | `1` |

Step `g_pos_ref` in small amounts (±0.5 rad) while tuning `g_kp_pos`.

### 7) Haptics (mode 4)

Needs a successful align (step 3).

**A. Pick a profile** — either set Watch vars, or open the ST-Link COM port @ **115200 8N1** and send one line (Enter at end):

| Type | Feel | Watch | Send this |
|------|------|-------|-----------|
| `1` | Detents (12 steps) | `g_haptic_type = 1` | `P,1,12,0.08,0.0005,-45,45,0` |
| `2` | Range + end-stops (±45°) | `g_haptic_type = 2`, min/max ±45 | `P,2,12,0.08,0.0005,-45,45,0` |
| `2` | Wider range (±90°) | min/max ±90 | `P,2,12,0.08,0.0005,-90,90,0` |
| `3` | Return-to-center spring | `g_haptic_type = 3` | `P,3,12,0.08,0.0005,-45,45,0` |
| `4` | Damper (milder) | `g_haptic_type = 4` | `P,4,12,0,0.0015,-45,45,0` |
| `4` | Damper (thicker; may buzz) | raise `g_haptic_kd` | `P,4,12,0,0.005,-45,45,0` |

A valid `P` line sets `g_mode = 4` and the haptic gains. It does **not** set `g_motor_en`.

**B. Arm**

| Setting | Value |
|---------|-------|
| `g_mode` | `4` (if you used Watch only) |
| `g_amp` | `0.15` (raise if weak) |
| `g_haptic_center_deg` | your home (`g_angle_deg` at the pose you want) |
| `g_motor_en` | `1` (Watch) **or** send `E,1` over serial |

`E,0` always disarms. `E,1` is rejected while `g_fault != 0` (enable stays off).

**C. Tune**

- Spring weak → raise `g_haptic_kp` and/or `g_amp`.
- Oscillates → raise `g_haptic_kd` a little.
- Type 4 uses `kd` + `g_amp` only (`kp` ignored). Slow motion will feel lighter than a fast flick.
- Wider type-2 window → increase span between `g_haptic_min_deg` and `g_haptic_max_deg`.

**Serial commands** (host → board):

```text
O,<amp>,<omega>                                          — open-loop (mode 0); does not arm
P,<type>,<num_detents>,<kp>,<kd>,<min_deg>,<max_deg>,<center_deg>
E,0
E,1
```

`O` sets `g_mode = 0`, `g_amp`, and `g_omega` (`amp` in `[0, 0.95]`). Arm separately with `E,1`.

**Serial telemetry** (board → PC, ~60 Hz):

```text
A,<angle_deg>,<detent_index>,<vel_deg_s>,<fault_flag>,<motor_en>
```

### Host GUI (PC / Linux)

Local tkinter tool over the same VCP protocol (works on Windows `COMx` now; later point `--port` at a Linux tty):

```text
pip install -r Frontend/requirements.txt
python -m Frontend
python -m Frontend --port COM5
python -m Frontend --mock
```

Host GUI unit tests (no hardware):

```text
pip install -r Frontend/requirements.txt -r Frontend/requirements-dev.txt
pytest tests/frontend -q
```

### Web dashboard (React)

Browser dashboard with Web Serial + mock hardware, live plots, haptic tuning, validation test runs, and optional Firebase persistence (falls back to `localStorage`):

```text
cd dashboard
npm install
npm run dev
npm test
npm run build
```

Use **Mock** for UI bring-up without a board. Use **Live** in Chrome/Edge (Web Serial) on the ST-Link VCP @ 115200. Same `A` / `P` / `O` / `E` ICD as the tkinter GUI. See [dashboard/README.md](dashboard/README.md). Optional Firebase: copy `dashboard/.env.example` → `dashboard/.env`.

Apply **open-loop** or a **haptic** profile, then **Motor ON** (`E,1`). Closing the tkinter window sends `E,0`; the web dashboard **E-STOP** button also sends `E,0`.

**GUI safety limits are thin.** The host UI rejects open-loop amp outside `[0, 0.95]`, confirms Motor ON, and disarms on window close — but it does **not** clamp open-loop omega or haptic `kp` / `kd` / detents / angles. Firmware still soft-rejects some bad values (`amp≤0.95`, haptic `kp≤1`, `kd≤0.05`, detents `1…72`, angles ±1080°, `E,1` while faulted), and the control loop amp-limits voltage output. Treat the GUI as a convenience layer, not a hard safety interlock; keep amp modest and the shaft clear. The web dashboard clamps haptic params to those firmware limits before TX.

### 8) Fault (if nFAULT → PC8)

- Pin low → `g_fault = 1`, motor off, `g_motor_en` cleared.
- Clear: pin high again, then `g_fault_clr = 1`.

---

## Modes cheat sheet

| `g_mode` | Name |
|----------|------|
| `0` | Open-loop spin |
| `1` | Torque (fixed `vq`) |
| `2` | Speed PI |
| `3` | Position → speed cascade |
| `4` | Haptic profiles |

---

## Project layout

```
Core/              CubeMX HAL (GPIO, I2C1, TIM1)
UserCode/          Application
  user_main        setup / loop / TIM callback
  user_params      Watch globals (g_*)
  as5600           encoder I2C
  motor_pwm        TIM1 duties + EN
  foc_math         Park/Clarke helpers
  control_math     haptic / PI (host-testable)
  profile_parse    serial P ICD parser
  calib_crc        flash calib CRC / validate
  control          modes, align, fault
  user_flash       calib sector R/W
  user_comm        USART2 VCP (P/E RX + A telemetry)
Frontend/          Host haptic GUI (tkinter + pyserial)
dashboard/         Web telemetry dashboard (React + Vite + Web Serial)
tests/host         GoogleTest host suite (no MCU)
```

See [TESTING.md](TESTING.md) for requirements IDs, host tests, and HIL procedures.

---

## Future

- [ ] Current FOC (needs ADC + current sense; Mini is typically voltage-only)
- [ ] Complementary PWM / dead-time for a 6-PWM stage (not required for 
SimpleFOCMiniv1)

---

## Debugging war story: serial `P` commands “did nothing”

### Symptoms
- Nucleo VCP showed live telemetry: `A,<angle>,...` at ~60 Hz (TX looked fine).
- Sending a valid line from a serial terminal, e.g. `P,3,12,0.08,0.0005,-45,45,0\r\n`, did **nothing**.
- Watch window: `g_mode` stayed `0` (open-loop), haptic params did not update.
- Easy to assume the command format was wrong (ints vs enum names, etc.). It wasn’t — the line format was correct.

### What was actually broken
RX was **polled only in `user_loop`**. The ~2 kHz TIM1 control tick does a **blocking I2C** read of the AS5600. While that ISR runs, the main loop cannot drain USART2. Hardware RX holds **one byte**; the next host byte overruns it. Result: corrupted / incomplete `P` lines → parser silently ignores them → mode never becomes 4.

TX still worked because telemetry uses a **software TX ring** filled in the main loop; it doesn’t depend on catching every RX byte in real time.

Also: Cube’s default `NVIC_PRIORITYGROUP_0` means IRQs don’t preempt each other. Even an RX interrupt wouldn’t help during the TIM1/I2C wait until preemption was enabled and USART was given higher priority than TIM1.

### What fixed it
In `user_comm.cpp` (no CubeMX USART regen required; still PA2/PA3 USART2 VCP):

1. **USART2 RXNE IRQ** + a **256-byte software ring** — ISR only stores bytes.
2. **`user_comm_poll()`** drains the ring and runs the same `P` parser / `A` TX as before.
3. **NVIC priority group 2**, USART preempt priority **higher** than TIM1, so RX can run during the blocking encoder read.

### How we worked around it while debugging
Haptic profiles were tested by setting `g_mode = 4` and `g_haptic_*` in the debugger Watch window. That path never needed serial RX. Serial was only required for host/GUI control.

### Takeaway
If `A,...` streams but `P,...` never changes `g_mode`, don’t blame the CSV fields first — check that RX isn’t being starved by a long ISR. IRQ/DMA RX buffering (and IRQ preemption if the control path blocks) is the usual fix. Unplugging USB to power-cycle a stuck I2C bus is also a normal lab step when the reset button alone doesn’t clear the encoder.
