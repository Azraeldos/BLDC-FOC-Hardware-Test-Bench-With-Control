#pragma once

#ifdef __cplusplus
extern "C" {
#endif

/**
 * Init USART2 @ 115200 8N1 on PA2/PA3 (ST-Link VCP).
 * Enables RXNE IRQ + byte ring so host bytes are not lost during the TIM1/I2C tick.
 */
void user_comm_init(void);

/**
 * Drain RX ring → parse P / O / E lines; queue/drain telemetry TX.
 * Call from user_loop only — never from the TIM1 ISR.
 */
void user_comm_poll(void);

#ifdef __cplusplus
}
#endif
