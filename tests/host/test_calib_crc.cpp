#include "calib_crc.h"

#include <cstring>
#include <gtest/gtest.h>

static UserCalib MakeValid(uint32_t poles = 7, float offset = 1.25f)
{
  UserCalib c = {};
  c.magic = CALIB_MAGIC;
  c.version = CALIB_VER;
  c.pole_pairs = poles;
  c.zero_offset = offset;
  c.crc = calib_crc(&c);
  return c;
}

TEST(CalibCrc, AcceptsValidImage)
{
  UserCalib src = MakeValid();
  UserCalib out = {};
  EXPECT_EQ(calib_validate(&src, &out), 1u);
  EXPECT_EQ(out.pole_pairs, 7u);
  EXPECT_FLOAT_EQ(out.zero_offset, 1.25f);
}

TEST(CalibCrc, RejectsBadMagicVersionCrcPoles)
{
  UserCalib out = {};

  UserCalib bad_magic = MakeValid();
  bad_magic.magic = 0;
  EXPECT_EQ(calib_validate(&bad_magic, &out), 0u);

  UserCalib bad_ver = MakeValid();
  bad_ver.version = 99;
  bad_ver.crc = calib_crc(&bad_ver);
  EXPECT_EQ(calib_validate(&bad_ver, &out), 0u);

  UserCalib bad_crc = MakeValid();
  bad_crc.crc ^= 1u;
  EXPECT_EQ(calib_validate(&bad_crc, &out), 0u);

  UserCalib bad_poles = MakeValid(0);
  EXPECT_EQ(calib_validate(&bad_poles, &out), 0u);

  UserCalib too_many = MakeValid(65);
  EXPECT_EQ(calib_validate(&too_many, &out), 0u);
}

TEST(CalibCrc, StableAcrossFields)
{
  UserCalib a = MakeValid(7, 0.5f);
  UserCalib b = MakeValid(7, 0.5f);
  EXPECT_EQ(a.crc, b.crc);

  UserCalib c = MakeValid(7, 0.6f);
  EXPECT_NE(a.crc, c.crc);
}
