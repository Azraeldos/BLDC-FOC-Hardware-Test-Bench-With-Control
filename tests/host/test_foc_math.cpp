#include "foc_math.h"

#include <cmath>
#include <gtest/gtest.h>

TEST(FocMath, WrapPmPi)
{
  EXPECT_NEAR(foc_wrap_pm_pi(0.f), 0.f, 1e-5f);
  EXPECT_NEAR(foc_wrap_pm_pi(FOC_PI), FOC_PI, 1e-5f);
  EXPECT_NEAR(foc_wrap_pm_pi(-FOC_PI), -FOC_PI, 1e-5f);
  EXPECT_NEAR(foc_wrap_pm_pi(FOC_PI + 0.1f), -FOC_PI + 0.1f, 1e-4f);
  EXPECT_NEAR(foc_wrap_pm_pi(-FOC_PI - 0.1f), FOC_PI - 0.1f, 1e-4f);
  EXPECT_NEAR(foc_wrap_pm_pi(3.f * FOC_TWO_PI + 0.5f), 0.5f, 1e-3f);
}

TEST(FocMath, Wrap0To2Pi)
{
  EXPECT_NEAR(foc_wrap_0_2pi(0.f), 0.f, 1e-5f);
  EXPECT_NEAR(foc_wrap_0_2pi(FOC_TWO_PI - 0.01f), FOC_TWO_PI - 0.01f, 1e-5f);
  EXPECT_NEAR(foc_wrap_0_2pi(FOC_TWO_PI), 0.f, 1e-5f);
  EXPECT_NEAR(foc_wrap_0_2pi(-0.1f), FOC_TWO_PI - 0.1f, 1e-4f);
}

TEST(FocMath, WrapDegrees)
{
  EXPECT_NEAR(foc_wrap_0_360(0.f), 0.f, 1e-5f);
  EXPECT_NEAR(foc_wrap_0_360(360.f), 0.f, 1e-5f);
  EXPECT_NEAR(foc_wrap_0_360(-10.f), 350.f, 1e-4f);
  EXPECT_NEAR(foc_wrap_0_360(370.f), 10.f, 1e-4f);

  EXPECT_NEAR(foc_wrap_pm_180(0.f), 0.f, 1e-5f);
  EXPECT_NEAR(foc_wrap_pm_180(180.f), 180.f, 1e-5f);
  EXPECT_NEAR(foc_wrap_pm_180(-180.f), 180.f, 1e-5f);  // (-180, 180]
  EXPECT_NEAR(foc_wrap_pm_180(190.f), -170.f, 1e-4f);
  EXPECT_NEAR(foc_wrap_pm_180(-190.f), 170.f, 1e-4f);
}

TEST(FocMath, Clamp)
{
  EXPECT_FLOAT_EQ(foc_clamp(0.5f, 0.f, 1.f), 0.5f);
  EXPECT_FLOAT_EQ(foc_clamp(-1.f, 0.f, 1.f), 0.f);
  EXPECT_FLOAT_EQ(foc_clamp(2.f, 0.f, 1.f), 1.f);
  EXPECT_FLOAT_EQ(foc_clamp01(-0.1f), 0.f);
  EXPECT_FLOAT_EQ(foc_clamp01(1.5f), 1.f);
}

TEST(FocMath, DqToAbcZero)
{
  float va = 1.f, vb = 1.f, vc = 1.f;
  foc_dq_to_abc(0.f, 0.f, 0.f, &va, &vb, &vc);
  EXPECT_NEAR(va, 0.f, 1e-6f);
  EXPECT_NEAR(vb, 0.f, 1e-6f);
  EXPECT_NEAR(vc, 0.f, 1e-6f);
}

TEST(FocMath, DqToAbcKnownTheta)
{
  // vd=1, vq=0, theta=0 → valpha=1, vbeta=0 → va=1, vb=vc=-0.5
  float va, vb, vc;
  foc_dq_to_abc(1.f, 0.f, 0.f, &va, &vb, &vc);
  EXPECT_NEAR(va, 1.f, 1e-5f);
  EXPECT_NEAR(vb, -0.5f, 1e-5f);
  EXPECT_NEAR(vc, -0.5f, 1e-5f);

  // vd=0, vq=1, theta=0 → valpha=0, vbeta=1
  foc_dq_to_abc(0.f, 1.f, 0.f, &va, &vb, &vc);
  EXPECT_NEAR(va, 0.f, 1e-5f);
  EXPECT_NEAR(vb, FOC_SQRT3_2, 1e-5f);
  EXPECT_NEAR(vc, -FOC_SQRT3_2, 1e-5f);
}

TEST(FocMath, AmpClampContract)
{
  // REQ-SAFE-02: drive amplitude limited to ≤ 0.95 in control path.
  EXPECT_FLOAT_EQ(foc_clamp(1.0f, 0.f, 0.95f), 0.95f);
  EXPECT_FLOAT_EQ(foc_clamp(-0.2f, 0.f, 0.95f), 0.f);
}
