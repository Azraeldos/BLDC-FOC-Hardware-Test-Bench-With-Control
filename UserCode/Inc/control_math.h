#pragma once

#include "user_types.h"

#include <cstdint>

/** Control-loop sample period used by PI / haptic (~2 kHz). */
constexpr float CONTROL_MATH_DT = 1.0f / 2000.0f;

struct HapticInput {
  uint8_t type;
  uint8_t detents;
  float   kp;
  float   kd;
  float   min_deg;
  float   max_deg;
  float   center_deg;
  float   capture_deg;  // <=0 → auto (half sector)
  float   vel_deg_s;
};

struct PiState {
  float i;
};

/** Nearest detent index for telemetry. */
int16_t detent_index_from_angle(float angle_deg, uint8_t num_detents);

/**
 * Haptic voltage FOC: vd = 0, vq from profile PD laws.
 * Positive vq increases mechanical angle.
 */
float haptic_compute_vq(const HapticInput &in, float angle_deg, float amp);

/** Speed PI with integrator rewind on saturate. */
float speed_pi_step(PiState *st, float omega_ref, float omega_meas,
                    float kp, float ki, float dt, float amp);

/**
 * Position PI → electrical speed command (mech ω × pole_pairs),
 * with integrator rewind on saturate.
 */
float position_pi_step(PiState *st, float pos_ref, float pos_meas,
                       float kp, float ki, float dt, float amp_omega,
                       uint8_t pole_pairs);
