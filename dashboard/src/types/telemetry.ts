/** Host-side haptic profile names. Wire uses numeric 1..4; `off` is host-only. */
export type HapticProfileName =
  | 'detent'
  | 'end_stop'
  | 'spring'
  | 'damper'
  | 'off'

/** Firmware haptic type id (P command field). */
export type HapticTypeId = 1 | 2 | 3 | 4

export const HAPTIC_TYPE_TO_NAME: Record<HapticTypeId, Exclude<HapticProfileName, 'off'>> = {
  1: 'detent',
  2: 'end_stop',
  3: 'spring',
  4: 'damper',
}

export const HAPTIC_NAME_TO_TYPE: Record<Exclude<HapticProfileName, 'off'>, HapticTypeId> = {
  detent: 1,
  end_stop: 2,
  spring: 3,
  damper: 4,
}

/** One parsed telemetry sample from an `A,...` line (+ host enrichment). */
export interface TelemetryFrame {
  /** Host receive time (ms since epoch). */
  timestampMs: number
  /** Mechanical angle [deg]. */
  angleDeg: number
  detentIndex: number
  /** Filtered mechanical velocity [deg/s]. */
  velDegS: number
  /** Converted RPM from velDegS. */
  velocityRpm: number
  /** Converted rad/s from velDegS. */
  velocityRadS: number
  /** Target voltage effort (host estimate or mock); null on live wire. */
  uqTarget: number | null
  /** Measured / applied Uq; null on live wire (not telemetered). */
  uq: number | null
  /** Measured / applied Ud; null on live wire (always ~0 in haptic). */
  ud: number | null
  /** Active haptic profile known to the host (last applied P, or off). */
  hapticProfile: HapticProfileName
  /** nFAULT latch from firmware (`fault` field). */
  fault: boolean
  faultCode: number
  motorEn: boolean
}

/** Soft-limit constants matching firmware `profile_parse` / open-loop amp. */
export const LIMITS = {
  ampMin: 0,
  ampMax: 0.95,
  detentsMin: 1,
  detentsMax: 72,
  kpMin: 0,
  kpMax: 1,
  kdMin: 0,
  kdMax: 0.05,
  angleAbsMax: 1080,
} as const

export interface HapticProfileParams {
  type: HapticTypeId
  detents: number
  kp: number
  kd: number
  minDeg: number
  maxDeg: number
  centerDeg: number
}

/** Serializable host → MCU commands. */
export type HapticCommand =
  | ({ kind: 'profile' } & HapticProfileParams)
  | { kind: 'openLoop'; amp: number; omega: number }
  | { kind: 'enable'; enable: boolean }
  | { kind: 'emergencyStop' }
  | { kind: 'faultReset' }

export interface TestRunCriteria {
  maxAbsVelDegS: number
  maxAbsEffort: number
  maxFaultCount: number
  durationMs: number
}

export interface TestRunMetrics {
  minVelDegS: number
  maxVelDegS: number
  rmsVelDegS: number
  peakAbsTorque: number
  faultCount: number
  sampleCount: number
}

export interface DownsampledPoint {
  tMs: number
  angleDeg: number
  velDegS: number
  uq: number | null
  fault: boolean
}

export interface TestRunSession {
  id: string
  createdAtMs: number
  label: string
  transportMode: 'live' | 'mock'
  parameters: HapticProfileParams | null
  criteria: TestRunCriteria
  metrics: TestRunMetrics
  passed: boolean
  failReasons: string[]
  series: DownsampledPoint[]
  userId: string | null
}

export const DEFAULT_CRITERIA: TestRunCriteria = {
  maxAbsVelDegS: 500,
  maxAbsEffort: 1,
  maxFaultCount: 0,
  durationMs: 5000,
}

export const DEFAULT_PROFILE: HapticProfileParams = {
  type: 3,
  detents: 12,
  kp: 0.08,
  kd: 0.0005,
  minDeg: -45,
  maxDeg: 45,
  centerDeg: 0,
}
