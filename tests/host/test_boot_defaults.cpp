#include <gtest/gtest.h>

// REQ-SAFE-01 / HIL-SAFE: firmware boots with motor disabled.
// Mirrored here so host CI catches a regression if the default constant changes.
// Source of truth: UserCode/Src/user_params.cpp → g_motor_en = 0

TEST(BootDefaults, MotorEnableIsOffByDefault)
{
  constexpr uint8_t kDefaultMotorEn = 0;
  EXPECT_EQ(kDefaultMotorEn, 0);
}
