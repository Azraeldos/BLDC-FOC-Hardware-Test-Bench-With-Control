import { describe, expect, it } from 'vitest'
import {
  computeMetrics,
  downsampleFrames,
  evaluatePassFail,
} from '../src/services/validation'
import type { TelemetryFrame } from '../src/types/telemetry'

function frame(partial: Partial<TelemetryFrame> & Pick<TelemetryFrame, 'timestampMs' | 'velDegS'>): TelemetryFrame {
  return {
    angleDeg: 0,
    detentIndex: 0,
    velocityRpm: 0,
    velocityRadS: 0,
    uqTarget: null,
    uq: null,
    ud: null,
    hapticProfile: 'off',
    fault: false,
    faultCode: 0,
    motorEn: false,
    ...partial,
  }
}

describe('computeMetrics / evaluatePassFail', () => {
  it('computes RMS and peak effort', () => {
    const frames = [
      frame({ timestampMs: 0, velDegS: 3, uq: 0.1 }),
      frame({ timestampMs: 10, velDegS: -4, uq: -0.2 }),
      frame({ timestampMs: 20, velDegS: 0, uq: 0.05, fault: true }),
    ]
    const m = computeMetrics(frames)
    expect(m.sampleCount).toBe(3)
    expect(m.minVelDegS).toBe(-4)
    expect(m.maxVelDegS).toBe(3)
    expect(m.rmsVelDegS).toBeCloseTo(Math.sqrt((9 + 16 + 0) / 3))
    expect(m.peakAbsTorque).toBeCloseTo(0.2)
    expect(m.faultCount).toBe(1)

    const pass = evaluatePassFail(m, {
      maxAbsVelDegS: 10,
      maxAbsEffort: 1,
      maxFaultCount: 0,
      durationMs: 1000,
    })
    expect(pass.passed).toBe(false)
    expect(pass.failReasons.some((r) => r.includes('fault'))).toBe(true)

    const ok = evaluatePassFail(
      { ...m, faultCount: 0 },
      {
        maxAbsVelDegS: 10,
        maxAbsEffort: 1,
        maxFaultCount: 0,
        durationMs: 1000,
      },
    )
    expect(ok.passed).toBe(true)
  })

  it('fails empty capture', () => {
    const m = computeMetrics([])
    const r = evaluatePassFail(m, {
      maxAbsVelDegS: 100,
      maxAbsEffort: 1,
      maxFaultCount: 0,
      durationMs: 1000,
    })
    expect(r.passed).toBe(false)
  })
})

describe('downsampleFrames', () => {
  it('keeps stride spacing and last sample', () => {
    const frames = Array.from({ length: 10 }, (_, i) =>
      frame({ timestampMs: i * 10, velDegS: i }),
    )
    const ds = downsampleFrames(frames, 30)
    expect(ds[0]!.tMs).toBe(0)
    expect(ds[ds.length - 1]!.tMs).toBe(90)
    expect(ds.length).toBeLessThan(frames.length)
  })
})
