#pragma once

#include <cstdint>

/** Parsed haptic profile from a serial P line (HAL-free). */
struct ProfileParams {
  uint8_t type;
  uint8_t detents;
  float   kp;
  float   kd;
  float   min_deg;
  float   max_deg;
  float   center_deg;
};

/**
 * Parse: P,<type>,<num_detents>,<kp>,<kd>,<min_deg>,<max_deg>,<center_deg>
 * Returns true and fills *out on accept; false leaves *out unchanged.
 * Does not touch motor enable — that remains a separate safety interlock.
 */
bool profile_parse_line(const char *line, ProfileParams *out);
