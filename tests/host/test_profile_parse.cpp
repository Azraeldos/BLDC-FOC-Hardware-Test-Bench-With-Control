#include "profile_parse.h"
#include "user_types.h"

#include <gtest/gtest.h>

static ProfileParams ParseOk(const char *line)
{
  ProfileParams p = {};
  EXPECT_TRUE(profile_parse_line(line, &p)) << line;
  return p;
}

TEST(ProfileParse, AcceptsReadmeExamples)
{
  auto p1 = ParseOk("P,1,12,0.08,0.0005,-45,45,0");
  EXPECT_EQ(p1.type, HAPTIC_DETENTS);
  EXPECT_EQ(p1.detents, 12);
  EXPECT_NEAR(p1.kp, 0.08f, 1e-6f);
  EXPECT_NEAR(p1.kd, 0.0005f, 1e-6f);

  auto p2 = ParseOk("P,2,12,0.08,0.0005,-45,45,0");
  EXPECT_EQ(p2.type, HAPTIC_RANGE);

  auto p3 = ParseOk("P,3,12,0.08,0.0005,-45,45,0");
  EXPECT_EQ(p3.type, HAPTIC_SPRING);

  auto p4 = ParseOk("P,4,12,0,0.0015,-45,45,0");
  EXPECT_EQ(p4.type, HAPTIC_DAMPER);
  EXPECT_NEAR(p4.kd, 0.0015f, 1e-6f);
}

TEST(ProfileParse, CaseAndWhitespace)
{
  auto p = ParseOk("  p , 3 , 12 , 0.08 , 0.0005 , -45 , 45 , 0  ");
  EXPECT_EQ(p.type, HAPTIC_SPRING);
  EXPECT_EQ(p.detents, 12);
}

TEST(ProfileParse, RejectsInvalidTypeAndDetents)
{
  ProfileParams p = {};
  EXPECT_FALSE(profile_parse_line("P,0,12,0.08,0.0005,-45,45,0", &p));
  EXPECT_FALSE(profile_parse_line("P,5,12,0.08,0.0005,-45,45,0", &p));
  EXPECT_FALSE(profile_parse_line("P,3,0,0.08,0.0005,-45,45,0", &p));
  EXPECT_FALSE(profile_parse_line("P,3,73,0.08,0.0005,-45,45,0", &p));
}

TEST(ProfileParse, RejectsGainAndAngleBounds)
{
  ProfileParams p = {};
  EXPECT_FALSE(profile_parse_line("P,3,12,1.01,0.0005,-45,45,0", &p));
  EXPECT_FALSE(profile_parse_line("P,3,12,-0.01,0.0005,-45,45,0", &p));
  EXPECT_FALSE(profile_parse_line("P,3,12,0.08,0.06,-45,45,0", &p));
  EXPECT_FALSE(profile_parse_line("P,3,12,0.08,0.0005,-1081,45,0", &p));
}

TEST(ProfileParse, RejectsNonFiniteAndJunk)
{
  ProfileParams p = {};
  EXPECT_FALSE(profile_parse_line("P,3,12,nan,0.0005,-45,45,0", &p));
  EXPECT_FALSE(profile_parse_line("P,3,12,0.08,inf,-45,45,0", &p));
  EXPECT_FALSE(profile_parse_line("P,3,12,0.08,0.0005,-45,45,0,extra", &p));
  EXPECT_FALSE(profile_parse_line("X,3,12,0.08,0.0005,-45,45,0", &p));
  EXPECT_FALSE(profile_parse_line("", &p));
}

TEST(ProfileParse, RejectsOversizedLineContent)
{
  // Parser itself has no length limit; line assembler discards >95 chars.
  // Still reject incomplete / truncated field sets.
  ProfileParams p = {};
  EXPECT_FALSE(profile_parse_line("P,3,12,0.08", &p));
}

TEST(ProfileParse, DoesNotRequireMotorEnable)
{
  // REQ-ICD-01: valid P sets haptic params conceptually; enable is separate.
  // Pure parser has no g_motor_en — success only fills ProfileParams.
  auto p = ParseOk("P,3,12,0.08,0.0005,-45,45,10");
  EXPECT_EQ(p.type, HAPTIC_SPRING);
  EXPECT_NEAR(p.center_deg, 10.f, 1e-5f);
}
