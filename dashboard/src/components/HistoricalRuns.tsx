import { useEffect, useState } from 'react'
import type { TestRunSession } from '../types/telemetry'
import { TestRunsRepository } from '../services/testRunsRepository'

interface Props {
  open: boolean
  onClose: () => void
  refreshKey: number
}

export function HistoricalRuns({ open, onClose, refreshKey }: Props) {
  const [runs, setRuns] = useState<TestRunSession[]>([])
  const [backend, setBackend] = useState<'firestore' | 'localStorage'>('localStorage')
  const [error, setError] = useState<string | null>(null)
  const [selected, setSelected] = useState<TestRunSession | null>(null)

  useEffect(() => {
    if (!open) return
    const repo = new TestRunsRepository()
    setBackend(repo.backend)
    void repo
      .list(50)
      .then(setRuns)
      .catch((e) => setError(e instanceof Error ? e.message : String(e)))
  }, [open, refreshKey])

  if (!open) return null

  return (
    <div className="fixed inset-0 z-40 flex justify-end bg-black/50">
      <button
        type="button"
        className="flex-1 cursor-default"
        aria-label="Close drawer backdrop"
        onClick={onClose}
      />
      <aside className="flex h-full w-full max-w-md flex-col border-l border-[var(--border)] bg-[var(--panel)] shadow-xl">
        <div className="flex items-center justify-between border-b border-[var(--border)] px-4 py-3">
          <div>
            <h2 className="font-semibold">Historical Runs</h2>
            <p className="text-xs text-[var(--muted)]">Storage: {backend}</p>
          </div>
          <button
            type="button"
            className="rounded border border-[var(--border)] px-2 py-1 text-sm"
            onClick={onClose}
          >
            Close
          </button>
        </div>

        {error && <p className="px-4 py-2 text-xs text-[var(--danger)]">{error}</p>}

        <ul className="flex-1 overflow-y-auto p-2">
          {runs.length === 0 && (
            <li className="px-2 py-4 text-sm text-[var(--muted)]">No saved runs yet.</li>
          )}
          {runs.map((r) => (
            <li key={r.id}>
              <button
                type="button"
                className="mb-1 w-full rounded border border-[var(--border)] px-3 py-2 text-left text-sm hover:border-[var(--accent)]"
                onClick={() => setSelected(r)}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate">{r.label}</span>
                  <span
                    className={
                      r.passed ? 'text-[var(--ok)]' : 'text-[var(--danger)]'
                    }
                  >
                    {r.passed ? 'PASS' : 'FAIL'}
                  </span>
                </div>
                <div className="mt-1 text-xs text-[var(--muted)]">
                  {new Date(r.createdAtMs).toLocaleString()} · {r.transportMode} ·{' '}
                  {r.metrics.sampleCount} samples
                </div>
              </button>
            </li>
          ))}
        </ul>

        {selected && (
          <div className="border-t border-[var(--border)] p-4 text-xs">
            <p className="font-medium">{selected.label}</p>
            <p className="mt-1 text-[var(--muted)]">
              vel RMS {selected.metrics.rmsVelDegS.toFixed(1)} · peak effort{' '}
              {selected.metrics.peakAbsTorque.toFixed(3)} · faults{' '}
              {selected.metrics.faultCount} · series {selected.series.length} pts
            </p>
            {selected.failReasons.length > 0 && (
              <ul className="mt-2 list-disc pl-4 text-[var(--danger)]">
                {selected.failReasons.map((x) => (
                  <li key={x}>{x}</li>
                ))}
              </ul>
            )}
          </div>
        )}
      </aside>
    </div>
  )
}
