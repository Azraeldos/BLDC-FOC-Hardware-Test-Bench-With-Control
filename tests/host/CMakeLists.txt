cmake_minimum_required(VERSION 3.22)

project(BLDC_FOC_host_tests LANGUAGES CXX)

set(CMAKE_CXX_STANDARD 17)
set(CMAKE_CXX_STANDARD_REQUIRED ON)
set(CMAKE_CXX_EXTENSIONS OFF)

include(FetchContent)
FetchContent_Declare(
  googletest
  URL https://github.com/google/googletest/archive/refs/tags/v1.14.0.zip
  DOWNLOAD_EXTRACT_TIMESTAMP TRUE
)
set(gtest_force_shared_crt ON CACHE BOOL "" FORCE)
FetchContent_MakeAvailable(googletest)

set(USERCODE_ROOT "${CMAKE_CURRENT_SOURCE_DIR}/../../UserCode")

add_library(bldc_pure STATIC
  "${USERCODE_ROOT}/Src/foc_math.cpp"
  "${USERCODE_ROOT}/Src/profile_parse.cpp"
  "${USERCODE_ROOT}/Src/control_math.cpp"
  "${USERCODE_ROOT}/Src/calib_crc.cpp"
)
target_include_directories(bldc_pure PUBLIC "${USERCODE_ROOT}/Inc")

enable_testing()

add_executable(bldc_host_tests
  test_foc_math.cpp
  test_as5600_math.cpp
  test_profile_parse.cpp
  test_haptic_pi.cpp
  test_calib_crc.cpp
  test_boot_defaults.cpp
)
target_link_libraries(bldc_host_tests PRIVATE bldc_pure GTest::gtest_main)

include(GoogleTest)
gtest_discover_tests(bldc_host_tests)
