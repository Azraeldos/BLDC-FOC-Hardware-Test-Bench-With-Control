#include "as5600_math.h"
#include "foc_math.h"

#include <gtest/gtest.h>

TEST(As5600Math, RawToMech)
{
  EXPECT_NEAR(as5600_raw_to_mech(0), 0.f, 1e-6f);
  EXPECT_NEAR(as5600_raw_to_mech(2048), FOC_PI, 1e-4f);
  EXPECT_NEAR(as5600_raw_to_mech(4096), FOC_TWO_PI, 1e-4f);  // wraps via float
}

TEST(As5600Math, MechToDeg)
{
  EXPECT_NEAR(as5600_mech_to_deg(0.f), 0.f, 1e-4f);
  EXPECT_NEAR(as5600_mech_to_deg(FOC_PI), 180.f, 1e-3f);
  EXPECT_NEAR(as5600_mech_to_deg(FOC_TWO_PI), 0.f, 1e-3f);
  EXPECT_NEAR(as5600_mech_to_deg(-FOC_PI / 2.f), 270.f, 1e-2f);
}

TEST(As5600Math, MechToElec)
{
  EXPECT_NEAR(as5600_mech_to_elec(0.f, 0.f, 1), 0.f, 1e-6f);
  EXPECT_NEAR(as5600_mech_to_elec(FOC_PI / 7.f, 0.f, 7), FOC_PI, 1e-3f);
  EXPECT_NEAR(as5600_mech_to_elec(0.5f, 0.5f, 7), 0.f, 1e-5f);

  // Offset shifts electrical angle.
  const float e = as5600_mech_to_elec(1.0f, 0.2f, 2);
  EXPECT_NEAR(e, foc_wrap_0_2pi(1.6f), 1e-4f);
}
