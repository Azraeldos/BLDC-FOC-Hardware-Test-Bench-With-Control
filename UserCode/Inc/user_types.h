#pragma once

#include <cstdint>

enum Mode : uint8_t {
  MODE_OPEN_LOOP = 0,
  MODE_TORQUE    = 1,
  MODE_SPEED     = 2,
  MODE_POSITION  = 3,
  MODE_HAPTIC    = 4,
};

/** Haptic profile ids (serial P line / g_haptic_type). */
enum HapticType : uint8_t {
  HAPTIC_DETENTS = 1,
  HAPTIC_RANGE   = 2,
  HAPTIC_SPRING  = 3,
  HAPTIC_DAMPER  = 4,
};
