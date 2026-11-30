import type {
  DownsampledPoint,
  TelemetryFrame,
  TestRunCriteria,
  TestRunMetrics,
} from '../types/telemetry'

export function computeMetrics(frames: TelemetryFrame[]): TestRunMetrics {
  if (frames.length === 0) {
    return {
      minVelDegS: 0,
      maxVelDegS: 0,
      rmsVelDegS: 0,
      peakAbsTorque: 0,
      faultCount: 0,
      sampleCount: 0,
    }
  }

  let minVel = Infinity
  let maxVel = -Infinity
  let sumSq = 0
  let peakAbs = 0
  let faultCount = 0

  for (const f of frames) {
    minVel = Math.min(minVel, f.velDegS)
    maxVel = Math.max(maxVel, f.velDegS)
    sumSq += f.velDegS * f.velDegS
    const effort = Math.abs(f.uq ?? f.uqTarget ?? 0)
    peakAbs = Math.max(peakAbs, effort)
    if (f.fault) faultCount += 1
  }

  return {
    minVelDegS: minVel,
    maxVelDegS: maxVel,
    rmsVelDegS: Math.sqrt(sumSq / frames.length),
    peakAbsTorque: peakAbs,
    faultCount,
    sampleCount: frames.length,
  }
}

export function evaluatePassFail(
  metrics: TestRunMetrics,
  criteria: TestRunCriteria,
): { passed: boolean; failReasons: string[] } {
  const failReasons: string[] = []
  const maxAbsVel = Math.max(Math.abs(metrics.minVelDegS), Math.abs(metrics.maxVelDegS))
  if (maxAbsVel > criteria.maxAbsVelDegS) {
    failReasons.push(
      `velocity |v|=${maxAbsVel.toFixed(1)} deg/s exceeds ${criteria.maxAbsVelDegS}`,
    )
  }
  if (metrics.peakAbsTorque > criteria.maxAbsEffort) {
    failReasons.push(
      `peak |effort|=${metrics.peakAbsTorque.toFixed(3)} exceeds ${criteria.maxAbsEffort}`,
    )
  }
  if (metrics.faultCount > criteria.maxFaultCount) {
    failReasons.push(
      `fault samples=${metrics.faultCount} exceeds max ${criteria.maxFaultCount}`,
    )
  }
  if (metrics.sampleCount === 0) {
    failReasons.push('no samples captured')
  }
  return { passed: failReasons.length === 0, failReasons }
}

/** Keep ~1 point per `strideMs` for Firestore size control. */
export function downsampleFrames(
  frames: TelemetryFrame[],
  strideMs = 50,
): DownsampledPoint[] {
  if (frames.length === 0) return []
  const out: DownsampledPoint[] = []
  let nextT = frames[0]!.timestampMs
  for (const f of frames) {
    if (f.timestampMs + 0.5 < nextT && out.length > 0) continue
    out.push({
      tMs: f.timestampMs,
      angleDeg: f.angleDeg,
      velDegS: f.velDegS,
      uq: f.uq,
      fault: f.fault,
    })
    nextT = f.timestampMs + strideMs
  }
  const last = frames[frames.length - 1]!
  const lastOut = out[out.length - 1]
  if (!lastOut || lastOut.tMs !== last.timestampMs) {
    out.push({
      tMs: last.timestampMs,
      angleDeg: last.angleDeg,
      velDegS: last.velDegS,
      uq: last.uq,
      fault: last.fault,
    })
  }
  return out
}
