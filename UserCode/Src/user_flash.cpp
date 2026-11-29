#include "user_flash.h"
#include "calib_crc.h"
#include "stm32f4xx_hal.h"

// STM32F446RE sector 7: 128 KB @ 0x08060000 (reserved in linker script)
static constexpr uint32_t CALIB_ADDR   = 0x08060000u;
static constexpr uint32_t CALIB_SECTOR = FLASH_SECTOR_7;

uint8_t user_flash_load(UserCalib *out)
{
  const auto *src = reinterpret_cast<const UserCalib *>(CALIB_ADDR);
  return calib_validate(src, out);
}

uint8_t user_flash_save(const UserCalib *in)
{
  UserCalib tmp = *in;
  tmp.magic   = CALIB_MAGIC;
  tmp.version = CALIB_VER;
  tmp.crc     = calib_crc(&tmp);

  HAL_FLASH_Unlock();

  FLASH_EraseInitTypeDef erase = {};
  erase.TypeErase    = FLASH_TYPEERASE_SECTORS;
  erase.VoltageRange = FLASH_VOLTAGE_RANGE_3;
  erase.Sector       = CALIB_SECTOR;
  erase.NbSectors    = 1;

  uint32_t sector_error = 0;
  if (HAL_FLASHEx_Erase(&erase, &sector_error) != HAL_OK) {
    HAL_FLASH_Lock();
    return 0;
  }

  const uint32_t *words = reinterpret_cast<const uint32_t *>(&tmp);
  const uint32_t nwords = sizeof(UserCalib) / sizeof(uint32_t);
  for (uint32_t i = 0; i < nwords; ++i) {
    if (HAL_FLASH_Program(FLASH_TYPEPROGRAM_WORD,
                          CALIB_ADDR + i * 4u,
                          words[i]) != HAL_OK) {
      HAL_FLASH_Lock();
      return 0;
    }
  }

  HAL_FLASH_Lock();

  UserCalib check = {};
  if (!user_flash_load(&check)) {
    return 0;
  }
  return (check.pole_pairs == tmp.pole_pairs &&
          check.zero_offset == tmp.zero_offset) ? 1u : 0u;
}
