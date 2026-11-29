#pragma once

#include "user_flash.h"

#include <cstdint>

constexpr uint32_t CALIB_MAGIC = 0x464F4342u;  // 'FOCB'
constexpr uint32_t CALIB_VER   = 1u;

uint32_t crc32_words(const uint32_t *data, uint32_t nwords);
uint32_t calib_crc(const UserCalib *c);

/**
 * Validate a calib image in RAM (magic, version, CRC, pole_pairs).
 * On success copies into *out (if non-null) and returns 1.
 */
uint8_t calib_validate(const UserCalib *src, UserCalib *out);
