#include "user_comm.h"
#include "profile_parse.h"
#include "user_params.h"
#include "main.h"

#include <cmath>
#include <cstdint>
#include <cstdlib>

// ---------------------------------------------------------------------------
// USART2 @ 115200 8N1 — RX via IRQ ring, TX polled from user_loop.
// No HAL_UART (module disabled in CubeMX). PCLK1 = 45 MHz → BRR ≈ 391.
// ---------------------------------------------------------------------------

static constexpr uint32_t USART_BAUD = 115200u;
static constexpr uint32_t USART_PCLK = 45000000u;

static constexpr size_t RX_LINE_MAX  = 96;
static constexpr size_t RX_RING_SIZE = 256;  // IRQ → main
static constexpr size_t TX_RING_SIZE = 256;
static constexpr uint32_t TELEMETRY_PERIOD_MS = 16;  // ~62.5 Hz

static char     g_rx_line[RX_LINE_MAX];
static size_t   g_rx_len = 0;

// Byte ring filled in USART2_IRQHandler; drained in user_comm_poll.
static volatile uint8_t g_rx_ring[RX_RING_SIZE];
static volatile size_t  g_rx_ring_head = 0;  // IRQ write
static volatile size_t  g_rx_ring_tail = 0;  // main read

static char     g_tx_ring[TX_RING_SIZE];
static size_t   g_tx_head = 0;  // write
static size_t   g_tx_tail = 0;  // read
static uint32_t g_telem_last_ms = 0;

/** Push one RX byte from IRQ (drop if ring full). */
static void rx_ring_push_isr(uint8_t b)
{
  const size_t head = g_rx_ring_head;
  const size_t next = (head + 1u) % RX_RING_SIZE;
  if (next == g_rx_ring_tail) {
    return;  // overrun of software ring — drop byte
  }
  g_rx_ring[head] = b;
  g_rx_ring_head = next;
}

/**
 * USART2 RXNE/ORE: stash bytes only — no parsing here.
 * Must be able to preempt TIM1 (see priority setup in usart2_init_regs).
 */
extern "C" void USART2_IRQHandler(void)
{
  const uint32_t sr = USART2->SR;
  // Reading DR clears RXNE and ORE.
  if ((sr & (USART_SR_RXNE | USART_SR_ORE)) != 0u) {
    const uint8_t b = static_cast<uint8_t>(USART2->DR & 0xFFu);
    rx_ring_push_isr(b);
  }
}

static void usart2_init_regs(void)
{
  __HAL_RCC_USART2_CLK_ENABLE();

  // Cube defaults to NVIC_PRIORITYGROUP_0 (no preemption between IRQs).
  // With that, USART RX cannot run during the blocking AS5600 I2C in TIM1,
  // and the 1-byte USART FIFO still overruns. Allow preemption and give
  // USART a higher preempt priority than TIM1 so P-lines survive the tick.
  HAL_NVIC_SetPriorityGrouping(NVIC_PRIORITYGROUP_2);
  HAL_NVIC_SetPriority(SysTick_IRQn, 0, 0);
  HAL_NVIC_SetPriority(TIM1_UP_TIM10_IRQn, 2, 0);
  HAL_NVIC_SetPriority(USART2_IRQn, 1, 0);
  HAL_NVIC_EnableIRQ(USART2_IRQn);

  // Ensure peripheral is off while programming baud / frame.
  USART2->CR1 = 0;
  USART2->CR2 = 0;
  USART2->CR3 = 0;

  // BRR = round(PCLK / baud) for OVER8 = 0 (matches HAL UART_DIV_SAMPLING16).
  USART2->BRR = (USART_PCLK + USART_BAUD / 2u) / USART_BAUD;

  // 8N1, oversampling by 16, TE + RE + RXNEIE + UE.
  USART2->CR1 = USART_CR1_TE | USART_CR1_RE | USART_CR1_RXNEIE | USART_CR1_UE;
}

static size_t tx_used(void)
{
  if (g_tx_head >= g_tx_tail) {
    return g_tx_head - g_tx_tail;
  }
  return TX_RING_SIZE - (g_tx_tail - g_tx_head);
}

static size_t tx_free(void)
{
  // Leave one slot empty so head==tail means empty.
  return (TX_RING_SIZE - 1u) - tx_used();
}

static bool tx_push(char c)
{
  const size_t next = (g_tx_head + 1u) % TX_RING_SIZE;
  if (next == g_tx_tail) {
    return false;
  }
  g_tx_ring[g_tx_head] = c;
  g_tx_head = next;
  return true;
}

static bool tx_push_str(const char *s)
{
  while (*s) {
    if (!tx_push(*s++)) {
      return false;
    }
  }
  return true;
}

/** Drain TX ring into USART2 DR when TXE is set (non-blocking). */
static void tx_drain(void)
{
  while (g_tx_tail != g_tx_head) {
    if ((USART2->SR & USART_SR_TXE) == 0u) {
      break;
    }
    USART2->DR = static_cast<uint8_t>(g_tx_ring[g_tx_tail]);
    g_tx_tail = (g_tx_tail + 1u) % TX_RING_SIZE;
  }
}

/** Append integer (signed) without printf. */
static bool fmt_i32(char *dst, size_t dst_sz, size_t *pos, int32_t v)
{
  char tmp[12];
  size_t n = 0;
  uint32_t u;

  if (v < 0) {
    if (*pos + 1u >= dst_sz) {
      return false;
    }
    dst[(*pos)++] = '-';
    u = static_cast<uint32_t>(-v);
  } else {
    u = static_cast<uint32_t>(v);
  }

  if (u == 0u) {
    tmp[n++] = '0';
  } else {
    while (u > 0u && n < sizeof(tmp)) {
      tmp[n++] = static_cast<char>('0' + (u % 10u));
      u /= 10u;
    }
  }

  if (*pos + n >= dst_sz) {
    return false;
  }
  while (n > 0u) {
    dst[(*pos)++] = tmp[--n];
  }
  return true;
}

/**
 * Fixed-point float: one decimal place (e.g. 123.4).
 * Enough for angle/velocity telemetry; avoids nano.specs float printf.
 */
static bool fmt_f1(char *dst, size_t dst_sz, size_t *pos, float v)
{
  if (!std::isfinite(v)) {
    v = 0.f;
  }
  // Round to 0.1
  if (v >= 0.f) {
    v += 0.05f;
  } else {
    v -= 0.05f;
  }
  const int32_t scaled = static_cast<int32_t>(v * 10.f);
  int32_t whole = scaled / 10;
  int32_t frac = scaled % 10;
  if (frac < 0) {
    frac = -frac;
  }

  if (!fmt_i32(dst, dst_sz, pos, whole)) {
    return false;
  }
  if (*pos + 2u >= dst_sz) {
    return false;
  }
  dst[(*pos)++] = '.';
  dst[(*pos)++] = static_cast<char>('0' + frac);
  return true;
}

/**
 * P,<type>,<num_detents>,<kp>,<kd>,<min_deg>,<max_deg>,<center_deg>
 * On success: atomically update haptic params and set g_mode = MODE_HAPTIC.
 * Does NOT set g_motor_en (enable remains a separate safety interlock).
 */
static bool handle_profile_line(const char *line)
{
  ProfileParams params = {};
  if (!profile_parse_line(line, &params)) {
    return false;
  }

  // Atomic commit (TIM1 tick must not see a half-written profile).
  __disable_irq();
  g_haptic_type       = params.type;
  g_haptic_detents    = params.detents;
  g_haptic_kp         = params.kp;
  g_haptic_kd         = params.kd;
  g_haptic_min_deg    = params.min_deg;
  g_haptic_max_deg    = params.max_deg;
  g_haptic_center_deg = params.center_deg;
  g_mode              = MODE_HAPTIC;
  __enable_irq();

  return true;
}

/**
 * O,<amp>,<omega> — select open-loop spin (mode 0).
 * Does NOT set g_motor_en.
 */
static bool handle_open_loop_line(const char *line)
{
  if (line == nullptr) {
    return false;
  }

  const char *p = line;
  while (*p == ' ' || *p == '\t') {
    ++p;
  }
  if (*p != 'O' && *p != 'o') {
    return false;
  }
  ++p;
  while (*p == ' ' || *p == '\t') {
    ++p;
  }
  if (*p != ',') {
    return false;
  }
  ++p;

  char *end = nullptr;
  const float amp = strtof(p, &end);
  if (end == p) {
    return false;
  }
  p = end;
  while (*p == ' ' || *p == '\t') {
    ++p;
  }
  if (*p != ',') {
    return false;
  }
  ++p;

  const float omega = strtof(p, &end);
  if (end == p) {
    return false;
  }
  p = end;
  while (*p == ' ' || *p == '\t') {
    ++p;
  }
  if (*p != '\0') {
    return false;
  }

  if (!std::isfinite(amp) || !std::isfinite(omega)) {
    return false;
  }
  if (amp < 0.f || amp > 0.95f) {
    return false;
  }

  __disable_irq();
  g_amp   = amp;
  g_omega = omega;
  g_mode  = MODE_OPEN_LOOP;
  __enable_irq();
  return true;
}

/**
 * E,0 / E,1 — motor enable interlock over serial.
 * E,0 always clears g_motor_en. E,1 is rejected while g_fault != 0.
 */
static bool handle_enable_line(const char *line)
{
  if (line == nullptr) {
    return false;
  }

  const char *p = line;
  while (*p == ' ' || *p == '\t') {
    ++p;
  }
  if (*p != 'E' && *p != 'e') {
    return false;
  }
  ++p;
  while (*p == ' ' || *p == '\t') {
    ++p;
  }
  if (*p != ',') {
    return false;
  }
  ++p;
  while (*p == ' ' || *p == '\t') {
    ++p;
  }

  uint8_t en = 0;
  if (*p == '0') {
    en = 0;
  } else if (*p == '1') {
    en = 1;
  } else {
    return false;
  }
  ++p;
  while (*p == ' ' || *p == '\t') {
    ++p;
  }
  if (*p != '\0') {
    return false;
  }

  if (en != 0u && g_fault != 0u) {
    g_motor_en = 0;
    return false;
  }

  g_motor_en = en;
  return true;
}

/** Dispatch one complete RX line: P / O / E. */
static void handle_rx_line(const char *line)
{
  if (line == nullptr || line[0] == '\0') {
    return;
  }

  const char *p = line;
  while (*p == ' ' || *p == '\t') {
    ++p;
  }

  if (*p == 'P' || *p == 'p') {
    (void)handle_profile_line(line);
  } else if (*p == 'O' || *p == 'o') {
    (void)handle_open_loop_line(line);
  } else if (*p == 'E' || *p == 'e') {
    (void)handle_enable_line(line);
  }
}

static void rx_feed_byte(char c)
{
  if (c == '\r') {
    return;  // ignore CR; wait for LF
  }
  if (c == '\n') {
    if (g_rx_len > 0u) {
      g_rx_line[g_rx_len] = '\0';
      handle_rx_line(g_rx_line);
    }
    g_rx_len = 0;
    return;
  }

  if (g_rx_len + 1u >= RX_LINE_MAX) {
    // Overflow: discard line.
    g_rx_len = 0;
    return;
  }
  g_rx_line[g_rx_len++] = c;
}

/** Move IRQ-captured bytes into the line assembler / P|E parser. */
static void rx_drain_ring(void)
{
  while (g_rx_ring_tail != g_rx_ring_head) {
    const char c = static_cast<char>(g_rx_ring[g_rx_ring_tail]);
    g_rx_ring_tail = (g_rx_ring_tail + 1u) % RX_RING_SIZE;
    rx_feed_byte(c);
  }
}

static void telemetry_maybe_queue(void)
{
  const uint32_t now = HAL_GetTick();
  if ((now - g_telem_last_ms) < TELEMETRY_PERIOD_MS) {
    return;
  }
  g_telem_last_ms = now;

  // Snapshot volatiles once (may tear slightly; telemetry is soft).
  const float angle = g_angle_deg;
  const int16_t detent = g_detent_index;
  const float vel = g_vel_deg_s;
  const uint8_t fault = g_fault;
  const uint8_t motor_en = g_motor_en;

  char line[64];
  size_t pos = 0;
  line[pos++] = 'A';
  line[pos++] = ',';
  if (!fmt_f1(line, sizeof(line), &pos, angle)) {
    return;
  }
  line[pos++] = ',';
  if (!fmt_i32(line, sizeof(line), &pos, detent)) {
    return;
  }
  line[pos++] = ',';
  if (!fmt_f1(line, sizeof(line), &pos, vel)) {
    return;
  }
  line[pos++] = ',';
  if (!fmt_i32(line, sizeof(line), &pos, fault)) {
    return;
  }
  line[pos++] = ',';
  if (!fmt_i32(line, sizeof(line), &pos, motor_en)) {
    return;
  }
  line[pos++] = '\n';
  line[pos] = '\0';

  // Drop frame if TX ring cannot take the whole line (never block).
  if (tx_free() < pos) {
    return;
  }
  (void)tx_push_str(line);
}

void user_comm_init(void)
{
  g_rx_len = 0;
  g_rx_ring_head = 0;
  g_rx_ring_tail = 0;
  g_tx_head = 0;
  g_tx_tail = 0;
  g_telem_last_ms = HAL_GetTick();
  usart2_init_regs();
}

void user_comm_poll(void)
{
  rx_drain_ring();
  telemetry_maybe_queue();
  tx_drain();
}
