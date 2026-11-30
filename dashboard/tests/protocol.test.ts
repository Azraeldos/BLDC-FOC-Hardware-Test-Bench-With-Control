import { describe, expect, it } from 'vitest'
import {
  encodeCommand,
  feedLineBuffer,
  parseTelemetryLine,
  validateProfileParams,
} from '../src/services/protocol'

describe('parseTelemetryLine', () => {
  it('parses a full A line', () => {
    const f = parseTelemetryLine('A,12.5,3,-40.0,0,1', {
      timestampMs: 1000,
      hapticProfile: 'spring',
    })
    expect(f).not.toBeNull()
    expect(f!.angleDeg).toBe(12.5)
    expect(f!.detentIndex).toBe(3)
    expect(f!.velDegS).toBe(-40)
    expect(f!.fault).toBe(false)
    expect(f!.motorEn).toBe(true)
    expect(f!.hapticProfile).toBe('spring')
    expect(f!.velocityRpm).toBeCloseTo(-40 * (60 / 360))
  })

  it('defaults motor_en when missing', () => {
    const f = parseTelemetryLine('A,0,0,0,1')
    expect(f!.fault).toBe(true)
    expect(f!.motorEn).toBe(false)
    expect(f!.faultCode).toBe(1)
  })

  it('rejects non-A and short lines', () => {
    expect(parseTelemetryLine('P,1,12,0.1,0.001,-45,45,0')).toBeNull()
    expect(parseTelemetryLine('A,1,2')).toBeNull()
    expect(parseTelemetryLine('')).toBeNull()
  })
})

describe('encodeCommand', () => {
  it('encodes profile / openLoop / enable / estop', () => {
    expect(
      encodeCommand({
        kind: 'profile',
        type: 3,
        detents: 12,
        kp: 0.08,
        kd: 0.0005,
        minDeg: -45,
        maxDeg: 45,
        centerDeg: 0,
      }),
    ).toBe('P,3,12,0.08,0.0005,-45,45,0\n')

    expect(encodeCommand({ kind: 'openLoop', amp: 0.1, omega: 30 })).toBe(
      'O,0.1,30\n',
    )
    expect(encodeCommand({ kind: 'enable', enable: true })).toBe('E,1\n')
    expect(encodeCommand({ kind: 'emergencyStop' })).toBe('E,0\n')
    expect(encodeCommand({ kind: 'faultReset' })).toBeNull()
  })

  it('rejects amp out of range', () => {
    expect(() =>
      encodeCommand({ kind: 'openLoop', amp: 1.2, omega: 10 }),
    ).toThrow(/amp/)
  })
})

describe('validateProfileParams', () => {
  it('accepts firmware defaults', () => {
    const v = validateProfileParams({
      type: 3,
      detents: 12,
      kp: 0.08,
      kd: 0.0005,
      minDeg: -45,
      maxDeg: 45,
      centerDeg: 0,
    })
    expect(v.ok).toBe(true)
  })

  it('rejects kd above firmware max', () => {
    const v = validateProfileParams({
      type: 4,
      detents: 12,
      kp: 0,
      kd: 0.1,
      minDeg: -45,
      maxDeg: 45,
      centerDeg: 0,
    })
    expect(v.ok).toBe(false)
  })
})

describe('feedLineBuffer', () => {
  it('splits CRLF lines without dropping partials', () => {
    let buf = ''
    let r = feedLineBuffer(buf, 'A,1,0,0,0,0\r\nA,2')
    expect(r.lines).toEqual(['A,1,0,0,0,0'])
    buf = r.buffer
    r = feedLineBuffer(buf, ',0,0,0,1\n')
    expect(r.lines).toEqual(['A,2,0,0,0,1'])
    expect(r.buffer).toBe('')
  })
})
