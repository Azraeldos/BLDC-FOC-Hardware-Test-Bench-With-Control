#include "control_math.h"
#include "foc_math.h"

#include <cmath>
#include <gtest/gtest.h>

static HapticInput MakeSpring(float center = 0.f, float kp = 0.08f, float kd = 0.f)
{
  HapticInput in = {};
  in.type = HAPTIC_SPRING;
  in.detents = 12;
  in.kp = kp;
  in.kd = kd;
  in.center_deg = center;
  in.vel_deg_s = 0.f;
  return in;
}

TEST(DetentIndex, Edges)
{
  EXPECT_EQ(detent_index_from_angle(0.f, 0), 0);
  EXPECT_EQ(detent_index_from_angle(0.f, 12), 0);
  EXPECT_EQ(detent_index_from_angle(14.f, 12), 0);   // sector=30, round half-up
  EXPECT_EQ(detent_index_from_angle(15.f, 12), 1);
  EXPECT_EQ(detent_index_from_angle(359.f, 12), 0);   // wraps to first
}

TEST(Haptic, SpringRestoresTowardCenter)
{
  auto in = MakeSpring(0.f, 0.1f, 0.f);
  const float vq_pos = haptic_compute_vq(in, 20.f, 0.5f);  // center - angle < 0
  const float vq_neg = haptic_compute_vq(in, -20.f, 0.5f);
  EXPECT_LT(vq_pos, 0.f);
  EXPECT_GT(vq_neg, 0.f);
}

TEST(Haptic, DamperOpposesVelocity)
{
  HapticInput in = {};
  in.type = HAPTIC_DAMPER;
  in.kd = 0.01f;
  in.vel_deg_s = 50.f;
  const float vq = haptic_compute_vq(in, 0.f, 0.5f);
  EXPECT_NEAR(vq, -0.5f, 1e-5f);  // clamped by amp
}

TEST(Haptic, ClampsToAmp)
{
  auto in = MakeSpring(0.f, 1.0f, 0.f);
  const float vq = haptic_compute_vq(in, 180.f, 0.2f);
  EXPECT_NEAR(std::fabs(vq), 0.2f, 1e-5f);
}

TEST(Haptic, RangeWallsPushInward)
{
  HapticInput in = {};
  in.type = HAPTIC_RANGE;
  in.kp = 0.1f;
  in.kd = 0.f;
  in.min_deg = -45.f;
  in.max_deg = 45.f;
  in.vel_deg_s = 0.f;

  // Inside free range → ~0
  EXPECT_NEAR(haptic_compute_vq(in, 0.f, 0.5f), 0.f, 1e-5f);

  // Past +max → negative vq
  EXPECT_LT(haptic_compute_vq(in, 60.f, 0.5f), 0.f);
  // Past -min → positive vq
  EXPECT_GT(haptic_compute_vq(in, -60.f, 0.5f), 0.f);
}

TEST(Haptic, DetentsPullToNearest)
{
  HapticInput in = {};
  in.type = HAPTIC_DETENTS;
  in.detents = 12;  // 30° sectors
  in.kp = 0.1f;
  in.kd = 0.f;
  in.capture_deg = 0.f;  // auto half sector
  in.vel_deg_s = 0.f;

  // Near 0° detent but slightly positive → restore negative
  EXPECT_LT(haptic_compute_vq(in, 5.f, 0.5f), 0.f);
  EXPECT_GT(haptic_compute_vq(in, -5.f, 0.5f), 0.f);
}

TEST(SpeedPi, ProportionalAndAntiWindup)
{
  PiState st = {0.f};
  const float vq = speed_pi_step(&st, 5.f, 0.f, 0.1f, 0.f, CONTROL_MATH_DT, 1.f);
  EXPECT_NEAR(vq, 0.5f, 1e-5f);  // 0.1*5 = 0.5, unsaturated
  // Integrator still advances; ki=0 so it does not affect vq.
  EXPECT_NEAR(st.i, 5.f * CONTROL_MATH_DT, 1e-6f);

  // Saturate with integral: rewind undoes the step that hit the rail.
  st.i = 0.f;
  const float before = st.i;
  const float sat = speed_pi_step(&st, 100.f, 0.f, 0.0f, 10.f, CONTROL_MATH_DT, 0.05f);
  EXPECT_NEAR(sat, 0.05f, 1e-5f);
  EXPECT_NEAR(st.i, before, 1e-5f);
}

TEST(PositionPi, ScalesByPolePairsAndSaturates)
{
  PiState st = {0.f};
  const float w_e = position_pi_step(&st, 1.f, 0.f, 10.f, 0.f,
                                     CONTROL_MATH_DT, 2.f, 7);
  // err=1 → w_mech = min(10, 2) = 2 → elec = 14
  EXPECT_NEAR(w_e, 14.f, 1e-4f);
}
