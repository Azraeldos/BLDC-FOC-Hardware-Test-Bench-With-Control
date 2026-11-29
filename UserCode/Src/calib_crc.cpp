#include "calib_crc.h"

uint32_t crc32_words(const uint32_t *data, uint32_t nwords)
{
  uint32_t crc = 0xFFFFFFFFu;
  for (uint32_t i = 0; i < nwords; ++i) {
    uint32_t w = data[i];
    for (int b = 0; b < 32; ++b) {
      const uint32_t bit = (crc ^ w) & 1u;
      crc >>= 1;
      w >>= 1;
      if (bit) {
        crc ^= 0xEDB88320u;
      }
    }
  }
  return ~crc;
}

uint32_t calib_crc(const UserCalib *c)
{
  return crc32_words(reinterpret_cast<const uint32_t *>(c),
                     (sizeof(UserCalib) / sizeof(uint32_t)) - 1u);
}

uint8_t calib_validate(const UserCalib *src, UserCalib *out)
{
  if (src == nullptr) {
    return 0;
  }
  if (src->magic != CALIB_MAGIC || src->version != CALIB_VER) {
    return 0;
  }
  if (src->crc != calib_crc(src)) {
    return 0;
  }
  if (src->pole_pairs == 0u || src->pole_pairs > 64u) {
    return 0;
  }
  if (out != nullptr) {
    *out = *src;
  }
  return 1;
}
