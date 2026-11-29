#pragma once

#include "as5600_math.h"

#include <cstdint>

/** Scan I2C1; fills g_i2c_addrs / g_i2c_nfound and sets g_enc_found. */
void as5600_init(void);

/** Read raw angle 0..4095 (keeps last value on I2C error). */
uint16_t as5600_read_raw(void);
