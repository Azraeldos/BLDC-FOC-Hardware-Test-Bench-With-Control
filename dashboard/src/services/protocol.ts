import {
  HAPTIC_TYPE_TO_NAME,
  LIMITS,
  type HapticCommand,
  type HapticProfileName,
  type HapticProfileParams,
  type TelemetryFrame,
} from '../types/telemetry'

const DEG_TO_RAD = Math.PI / 180
const DEG_S_TO_RPM = 60 / 360

export function velDegSToRpm(velDegS: number): number {
  return velDegS * DEG_S_TO_RPM
}

export function velDegSToRadS(velDegS: number): number {
  return velDegS * DEG_TO_RAD
}

/**
 * Parse one telemetry line:
 * `A,<angle_deg>,<detent_index>,<vel_deg_s>,<fault>[,<motor_en>]`
 */
export function parseTelemetryLine(
  line: string,
  opts: {
    timestampMs?: number
    hapticProfile?: HapticProfileName
    uq?: number | null
    ud?: number | null
    uqTarget?: number | null
  } = {},
): TelemetryFrame | null {
  const trimmed = line.trim()
  if (!trimmed || (trimmed[0] !== 'A' && trimmed[0] !== 'a')) {
    return null
  }
  const parts = trimmed.split(',')
  if (parts.length < 5) {
    return null
  }

  const angleDeg = Number(parts[1])
  const detentIndex = Number(parts[2])
  const velDegS = Number(parts[3])
  const faultNum = Number(parts[4])
  const motorEnNum = parts.length >= 6 ? Number(parts[5]) : 0

  if (
    ![angleDeg, detentIndex, velDegS, faultNum, motorEnNum].every((n) =>
      Number.isFinite(n),
    )
  ) {
    return null
  }

  const fault = faultNum !== 0
  return {
    timestampMs: opts.timestampMs ?? Date.now(),
    angleDeg,
    detentIndex: Math.trunc(detentIndex),
    velDegS,
    velocityRpm: velDegSToRpm(velDegS),
    velocityRadS: velDegSToRadS(velDegS),
    uqTarget: opts.uqTarget ?? null,
    uq: opts.uq ?? null,
    ud: opts.ud ?? null,
    hapticProfile: opts.hapticProfile ?? 'off',
    fault,
    faultCode: fault ? Math.trunc(faultNum) : 0,
    motorEn: motorEnNum !== 0,
  }
}

export function clamp(n: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, n))
}

export function validateProfileParams(
  p: HapticProfileParams,
): { ok: true; value: HapticProfileParams } | { ok: false; error: string } {
  if (![1, 2, 3, 4].includes(p.type)) {
    return { ok: false, error: 'type must be 1..4' }
  }
  if (
    !Number.isFinite(p.detents) ||
    p.detents < LIMITS.detentsMin ||
    p.detents > LIMITS.detentsMax
  ) {
    return { ok: false, error: `detents must be ${LIMITS.detentsMin}..${LIMITS.detentsMax}` }
  }
  if (!Number.isFinite(p.kp) || p.kp < LIMITS.kpMin || p.kp > LIMITS.kpMax) {
    return { ok: false, error: `kp must be ${LIMITS.kpMin}..${LIMITS.kpMax}` }
  }
  if (!Number.isFinite(p.kd) || p.kd < LIMITS.kdMin || p.kd > LIMITS.kdMax) {
    return { ok: false, error: `kd must be ${LIMITS.kdMin}..${LIMITS.kdMax}` }
  }
  for (const [name, v] of [
    ['minDeg', p.minDeg],
    ['maxDeg', p.maxDeg],
    ['centerDeg', p.centerDeg],
  ] as const) {
    if (!Number.isFinite(v) || Math.abs(v) > LIMITS.angleAbsMax) {
      return { ok: false, error: `${name} must be within ±${LIMITS.angleAbsMax}` }
    }
  }
  if (p.type === 2) {
    let span = p.maxDeg - p.minDeg
    while (span <= 0) span += 360
    while (span > 360) span -= 360
    if (span <= 0 || span > 360) {
      return { ok: false, error: 'end_stop span must be in (0, 360]' }
    }
  }
  return {
    ok: true,
    value: {
      type: p.type,
      detents: Math.trunc(clamp(p.detents, LIMITS.detentsMin, LIMITS.detentsMax)),
      kp: clamp(p.kp, LIMITS.kpMin, LIMITS.kpMax),
      kd: clamp(p.kd, LIMITS.kdMin, LIMITS.kdMax),
      minDeg: clamp(p.minDeg, -LIMITS.angleAbsMax, LIMITS.angleAbsMax),
      maxDeg: clamp(p.maxDeg, -LIMITS.angleAbsMax, LIMITS.angleAbsMax),
      centerDeg: clamp(p.centerDeg, -LIMITS.angleAbsMax, LIMITS.angleAbsMax),
    },
  }
}

/** Encode a command to a newline-terminated ASCII line (or null if host-only). */
export function encodeCommand(cmd: HapticCommand): string | null {
  switch (cmd.kind) {
    case 'profile': {
      const v = validateProfileParams(cmd)
      if (!v.ok) {
        throw new Error(v.error)
      }
      const p = v.value
      return `P,${p.type},${p.detents},${p.kp},${p.kd},${p.minDeg},${p.maxDeg},${p.centerDeg}\n`
    }
    case 'openLoop': {
      if (
        !Number.isFinite(cmd.amp) ||
        cmd.amp < LIMITS.ampMin ||
        cmd.amp > LIMITS.ampMax
      ) {
        throw new Error(`amp must be ${LIMITS.ampMin}..${LIMITS.ampMax}`)
      }
      if (!Number.isFinite(cmd.omega)) {
        throw new Error('omega must be finite')
      }
      return `O,${cmd.amp},${cmd.omega}\n`
    }
    case 'enable':
      return `E,${cmd.enable ? 1 : 0}\n`
    case 'emergencyStop':
      return 'E,0\n'
    case 'faultReset':
      // No serial opcode in current firmware; mock handles locally.
      return null
  }
}

export function profileNameFromType(type: number): HapticProfileName {
  if (type === 1 || type === 2 || type === 3 || type === 4) {
    return HAPTIC_TYPE_TO_NAME[type]
  }
  return 'off'
}

/** Append incoming bytes into a line buffer; return complete lines (no CR). */
export function feedLineBuffer(
  buffer: string,
  chunk: string,
): { buffer: string; lines: string[] } {
  let buf = buffer + chunk
  const lines: string[] = []
  while (true) {
    const idx = buf.indexOf('\n')
    if (idx < 0) break
    const raw = buf.slice(0, idx).replace(/\r/g, '')
    buf = buf.slice(idx + 1)
    if (raw.length > 0) lines.push(raw)
  }
  // Cap runaway buffer (corrupted stream)
  if (buf.length > 4096) {
    buf = buf.slice(-512)
  }
  return { buffer: buf, lines }
}
