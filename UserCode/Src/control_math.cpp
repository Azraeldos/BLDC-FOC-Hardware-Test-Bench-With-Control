#include "control_math.h"
#include "foc_math.h"

int16_t detent_index_from_angle(float angle_deg, uint8_t num_detents)
{
  if (num_detents == 0u) {
    return 0;
  }
  const float sector = 360.0f / static_cast<float>(num_detents);
  int idx = static_cast<int>((angle_deg / sector) + 0.5f);
  if (idx >= static_cast<int>(num_detents)) {
    idx = 0;
  }
  if (idx < 0) {
    idx = 0;
  }
  return static_cast<int16_t>(idx);
}

float haptic_compute_vq(const HapticInput &in, float angle_deg, float amp)
{
  const uint8_t type = in.type;
  const float kp = in.kp;
  const float kd = in.kd;
  const float vel = in.vel_deg_s;
  float vq = 0.f;

  switch (type) {
    case HAPTIC_DETENTS: {
      uint8_t n = in.detents;
      if (n < 1u) {
        n = 1u;
      }
      const float sector = 360.0f / static_cast<float>(n);
      const int16_t idx = detent_index_from_angle(angle_deg, n);
      const float center = static_cast<float>(idx) * sector;
      const float error = foc_wrap_pm_180(center - angle_deg);

      float capture = in.capture_deg;
      if (capture <= 0.f) {
        capture = 0.5f * sector;
      }
      if (capture > sector) {
        capture = sector;
      }
      const float half = 0.5f * capture;
      const float abs_err = (error >= 0.f) ? error : -error;

      if (abs_err <= half) {
        vq = kp * error - kd * vel;
      } else {
        vq = -kd * vel;
      }
      break;
    }

    case HAPTIC_RANGE: {
      float min_d = in.min_deg;
      float max_d = in.max_deg;
      float span = foc_wrap_pm_180(max_d - min_d);
      if (span <= 0.f) {
        span += 360.f;
      }
      const float mid = foc_wrap_0_360(min_d + 0.5f * span);
      const float rel = foc_wrap_pm_180(angle_deg - mid);
      const float half = 0.5f * span;

      if (rel > half) {
        const float error = half - rel;
        vq = kp * error - kd * vel;
      } else if (rel < -half) {
        const float error = -half - rel;
        vq = kp * error - kd * vel;
      } else {
        vq = -kd * vel;
      }
      break;
    }

    case HAPTIC_SPRING: {
      const float error = foc_wrap_pm_180(in.center_deg - angle_deg);
      vq = kp * error - kd * vel;
      break;
    }

    case HAPTIC_DAMPER: {
      vq = -kd * vel;
      break;
    }

    default:
      vq = 0.f;
      break;
  }

  return foc_clamp(vq, -amp, amp);
}

float speed_pi_step(PiState *st, float omega_ref, float omega_meas,
                    float kp, float ki, float dt, float amp)
{
  const float err = omega_ref - omega_meas;
  st->i += err * dt;
  float vq = kp * err + ki * st->i;
  if (vq > amp) {
    vq = amp;
    st->i -= err * dt;
  } else if (vq < -amp) {
    vq = -amp;
    st->i -= err * dt;
  }
  return vq;
}

float position_pi_step(PiState *st, float pos_ref, float pos_meas,
                       float kp, float ki, float dt, float amp_omega,
                       uint8_t pole_pairs)
{
  const float err = pos_ref - pos_meas;
  st->i += err * dt;
  float w = kp * err + ki * st->i;
  if (w > amp_omega) {
    w = amp_omega;
    st->i -= err * dt;
  } else if (w < -amp_omega) {
    w = -amp_omega;
    st->i -= err * dt;
  }
  return w * static_cast<float>(pole_pairs);
}
