import { useEffect, useRef, useState } from 'react'
import {
  DEFAULT_CRITERIA,
  DEFAULT_PROFILE,
  type HapticProfileParams,
  type TelemetryFrame,
  type TestRunCriteria,
  type TestRunSession,
} from '../types/telemetry'
import {
  computeMetrics,
  downsampleFrames,
  evaluatePassFail,
} from '../services/validation'
import type { TransportMode } from '../services/serialTransport'

interface Props {
  connected: boolean
  transportMode: TransportMode
  parameters: HapticProfileParams | null
  userId: string | null
  subscribeFrames: (cb: (f: TelemetryFrame) => void) => () => void
  onSave: (run: TestRunSession) => Promise<void>
}

export function TestRunner({
  connected,
  transportMode,
  parameters,
  userId,
  subscribeFrames,
  onSave,
}: Props) {
  const [criteria, setCriteria] = useState<TestRunCriteria>(DEFAULT_CRITERIA)
  const [running, setRunning] = useState(false)
  const [remainingMs, setRemainingMs] = useState(0)
  const [lastResult, setLastResult] = useState<TestRunSession | null>(null)
  const [error, setError] = useState<string | null>(null)
  const capture = useRef<TelemetryFrame[]>([])
  const endAt = useRef(0)

  useEffect(() => {
    if (!running) return
    return subscribeFrames((f) => {
      if (performance.now() <= endAt.current) {
        capture.current.push(f)
      }
    })
  }, [running, subscribeFrames])

  const finishRef = useRef<() => void>(() => undefined)

  finishRef.current = () => {
    setRunning(false)
    const frames = capture.current.slice()
    const metrics = computeMetrics(frames)
    const { passed, failReasons } = evaluatePassFail(metrics, criteria)
    const session: TestRunSession = {
      id: crypto.randomUUID(),
      createdAtMs: Date.now(),
      label: `Validation ${new Date().toISOString()}`,
      transportMode,
      parameters: parameters ?? DEFAULT_PROFILE,
      criteria: { ...criteria },
      metrics,
      passed,
      failReasons,
      series: downsampleFrames(frames, 50),
      userId,
    }
    setLastResult(session)
  }

  useEffect(() => {
    if (!running) return
    const id = setInterval(() => {
      const left = Math.max(0, endAt.current - performance.now())
      setRemainingMs(left)
      if (left <= 0) {
        finishRef.current()
      }
    }, 100)
    return () => clearInterval(id)
  }, [running])

  const start = () => {
    if (!connected) {
      setError('Connect first')
      return
    }
    setError(null)
    setLastResult(null)
    capture.current = []
    endAt.current = performance.now() + criteria.durationMs
    setRemainingMs(criteria.durationMs)
    setRunning(true)
  }

  const stop = () => {
    endAt.current = performance.now()
    finishRef.current()
  }

  const save = async () => {
    if (!lastResult) return
    try {
      await onSave(lastResult)
      setError(null)
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    }
  }

  return (
    <section className="rounded-lg border border-[var(--border)] bg-[var(--panel)] p-4">
      <h2 className="mb-3 text-base font-semibold">Validation Test Runner</h2>

      <div className="grid gap-3 sm:grid-cols-2">
        <label className="text-xs text-[var(--muted)]">
          Duration [ms]
          <input
            type="number"
            className="mt-1 w-full rounded border border-[var(--border)] bg-[var(--bg)] px-2 py-1 text-[var(--text)]"
            value={criteria.durationMs}
            disabled={running}
            onChange={(e) =>
              setCriteria((c) => ({ ...c, durationMs: Number(e.target.value) }))
            }
          />
        </label>
        <label className="text-xs text-[var(--muted)]">
          Max |vel| [deg/s]
          <input
            type="number"
            className="mt-1 w-full rounded border border-[var(--border)] bg-[var(--bg)] px-2 py-1 text-[var(--text)]"
            value={criteria.maxAbsVelDegS}
            disabled={running}
            onChange={(e) =>
              setCriteria((c) => ({
                ...c,
                maxAbsVelDegS: Number(e.target.value),
              }))
            }
          />
        </label>
        <label className="text-xs text-[var(--muted)]">
          Max |effort|
          <input
            type="number"
            step={0.01}
            className="mt-1 w-full rounded border border-[var(--border)] bg-[var(--bg)] px-2 py-1 text-[var(--text)]"
            value={criteria.maxAbsEffort}
            disabled={running}
            onChange={(e) =>
              setCriteria((c) => ({
                ...c,
                maxAbsEffort: Number(e.target.value),
              }))
            }
          />
        </label>
        <label className="text-xs text-[var(--muted)]">
          Max fault samples
          <input
            type="number"
            className="mt-1 w-full rounded border border-[var(--border)] bg-[var(--bg)] px-2 py-1 text-[var(--text)]"
            value={criteria.maxFaultCount}
            disabled={running}
            onChange={(e) =>
              setCriteria((c) => ({
                ...c,
                maxFaultCount: Number(e.target.value),
              }))
            }
          />
        </label>
      </div>

      <div className="mt-4 flex flex-wrap gap-2">
        {!running ? (
          <button
            type="button"
            className="rounded-md bg-[var(--accent)] px-3 py-1.5 text-sm font-medium text-white disabled:opacity-40"
            disabled={!connected}
            onClick={start}
          >
            Start capture
          </button>
        ) : (
          <button
            type="button"
            className="rounded-md bg-[var(--warn)] px-3 py-1.5 text-sm font-medium text-black"
            onClick={stop}
          >
            Stop ({(remainingMs / 1000).toFixed(1)}s)
          </button>
        )}
        <button
          type="button"
          className="rounded-md border border-[var(--border)] px-3 py-1.5 text-sm disabled:opacity-40"
          disabled={!lastResult}
          onClick={() => void save()}
        >
          Save run
        </button>
      </div>

      {error && <p className="mt-2 text-xs text-[var(--danger)]">{error}</p>}

      {lastResult && (
        <div className="mt-4 rounded border border-[var(--border)] bg-[var(--bg)] p-3 text-sm">
          <p
            className={`font-semibold ${lastResult.passed ? 'text-[var(--ok)]' : 'text-[var(--danger)]'}`}
          >
            {lastResult.passed ? 'PASS' : 'FAIL'}
          </p>
          <ul className="mt-2 space-y-1 text-xs text-[var(--muted)]">
            <li>samples: {lastResult.metrics.sampleCount}</li>
            <li>
              vel min/max/RMS:{' '}
              {lastResult.metrics.minVelDegS.toFixed(1)} /{' '}
              {lastResult.metrics.maxVelDegS.toFixed(1)} /{' '}
              {lastResult.metrics.rmsVelDegS.toFixed(1)} deg/s
            </li>
            <li>peak |effort|: {lastResult.metrics.peakAbsTorque.toFixed(3)}</li>
            <li>fault samples: {lastResult.metrics.faultCount}</li>
          </ul>
          {lastResult.failReasons.length > 0 && (
            <ul className="mt-2 list-disc pl-4 text-xs text-[var(--danger)]">
              {lastResult.failReasons.map((r) => (
                <li key={r}>{r}</li>
              ))}
            </ul>
          )}
        </div>
      )}
    </section>
  )
}
