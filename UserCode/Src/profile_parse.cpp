#include "profile_parse.h"
#include "user_types.h"

#include <cmath>
#include <cstdlib>

static constexpr float KP_MAX = 1.0f;
static constexpr float KD_MAX = 0.05f;
static constexpr float ANGLE_ABS_MAX = 1080.0f;

static void skip_ws(const char *&p)
{
  while (*p == ' ' || *p == '\t') {
    ++p;
  }
}

static bool parse_i32(const char *&p, int32_t *out)
{
  skip_ws(p);
  char *end = nullptr;
  const long v = strtol(p, &end, 10);
  if (end == p) {
    return false;
  }
  *out = static_cast<int32_t>(v);
  p = end;
  return true;
}

static bool parse_f32(const char *&p, float *out)
{
  skip_ws(p);
  char *end = nullptr;
  const float v = strtof(p, &end);
  if (end == p) {
    return false;
  }
  *out = v;
  p = end;
  return true;
}

static bool expect_comma(const char *&p)
{
  skip_ws(p);
  if (*p != ',') {
    return false;
  }
  ++p;
  return true;
}

bool profile_parse_line(const char *line, ProfileParams *out)
{
  if (line == nullptr || out == nullptr) {
    return false;
  }

  const char *p = line;
  skip_ws(p);
  if (*p != 'P' && *p != 'p') {
    return false;
  }
  ++p;
  if (!expect_comma(p)) {
    return false;
  }

  int32_t type_i = 0;
  int32_t detents_i = 0;
  float kp = 0.f, kd = 0.f, min_d = 0.f, max_d = 0.f, center = 0.f;

  if (!parse_i32(p, &type_i) || !expect_comma(p)) {
    return false;
  }
  if (!parse_i32(p, &detents_i) || !expect_comma(p)) {
    return false;
  }
  if (!parse_f32(p, &kp) || !expect_comma(p)) {
    return false;
  }
  if (!parse_f32(p, &kd) || !expect_comma(p)) {
    return false;
  }
  if (!parse_f32(p, &min_d) || !expect_comma(p)) {
    return false;
  }
  if (!parse_f32(p, &max_d) || !expect_comma(p)) {
    return false;
  }
  if (!parse_f32(p, &center)) {
    return false;
  }

  skip_ws(p);
  if (*p != '\0') {
    return false;
  }

  if (type_i < 1 || type_i > 4) {
    return false;
  }
  if (detents_i < 1 || detents_i > 72) {
    return false;
  }
  if (!std::isfinite(kp) || !std::isfinite(kd) ||
      !std::isfinite(min_d) || !std::isfinite(max_d) || !std::isfinite(center)) {
    return false;
  }
  if (kp < 0.f || kp > KP_MAX || kd < 0.f || kd > KD_MAX) {
    return false;
  }
  if (std::fabs(min_d) > ANGLE_ABS_MAX || std::fabs(max_d) > ANGLE_ABS_MAX ||
      std::fabs(center) > ANGLE_ABS_MAX) {
    return false;
  }

  if (type_i == static_cast<int32_t>(HAPTIC_RANGE)) {
    float span = max_d - min_d;
    while (span <= 0.f) {
      span += 360.f;
    }
    while (span > 360.f) {
      span -= 360.f;
    }
    if (span <= 0.f || span > 360.f) {
      return false;
    }
  }

  out->type       = static_cast<uint8_t>(type_i);
  out->detents    = static_cast<uint8_t>(detents_i);
  out->kp         = kp;
  out->kd         = kd;
  out->min_deg    = min_d;
  out->max_deg    = max_d;
  out->center_deg = center;
  return true;
}
