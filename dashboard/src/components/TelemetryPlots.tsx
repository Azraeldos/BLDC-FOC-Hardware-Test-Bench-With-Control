import { useEffect, useRef } from 'react'
import uPlot from 'uplot'
import type { TelemetryFrame } from '../types/telemetry'

interface Props {
  frames: TelemetryFrame[]
  paused: boolean
  windowMs: number
  onPausedChange: (paused: boolean) => void
  onWindowMsChange: (ms: number) => void
}

function buildOpts(title: string, color: string, height = 160): uPlot.Options {
  return {
    title,
    width: 600,
    height,
    scales: {
      x: { time: false },
    },
    axes: [
      {
        stroke: '#8fa3b8',
        grid: { stroke: '#2a3a4f' },
        ticks: { stroke: '#2a3a4f' },
        values: (_u, vals) => vals.map((v) => `${(v / 1000).toFixed(1)}s`),
      },
      {
        stroke: '#8fa3b8',
        grid: { stroke: '#2a3a4f' },
        ticks: { stroke: '#2a3a4f' },
      },
    ],
    series: [
      {},
      {
        label: title,
        stroke: color,
        width: 1.5,
      },
    ],
  }
}

function Plot({
  frames,
  pick,
  title,
  color,
}: {
  frames: TelemetryFrame[]
  pick: (f: TelemetryFrame) => number
  title: string
  color: string
}) {
  const rootRef = useRef<HTMLDivElement>(null)
  const plotRef = useRef<uPlot | null>(null)

  useEffect(() => {
    if (!rootRef.current) return
    const plot = new uPlot(buildOpts(title, color), [[], []], rootRef.current)
    plotRef.current = plot

    const ro = new ResizeObserver(() => {
      if (!rootRef.current) return
      plot.setSize({
        width: rootRef.current.clientWidth,
        height: 160,
      })
    })
    ro.observe(rootRef.current)

    return () => {
      ro.disconnect()
      plot.destroy()
      plotRef.current = null
    }
  }, [title, color])

  useEffect(() => {
    const plot = plotRef.current
    if (!plot || frames.length === 0) return
    const t0 = frames[0]!.timestampMs
    const xs = frames.map((f) => f.timestampMs - t0)
    const ys = frames.map(pick)
    plot.setData([xs, ys])
  }, [frames, pick])

  return <div ref={rootRef} className="w-full min-w-0" />
}

export function TelemetryPlots({
  frames,
  paused,
  windowMs,
  onPausedChange,
  onWindowMsChange,
}: Props) {
  return (
    <section className="rounded-lg border border-[var(--border)] bg-[var(--panel)] p-4">
      <div className="mb-3 flex flex-wrap items-center gap-3">
        <h2 className="text-base font-semibold">Live Telemetry</h2>
        <button
          type="button"
          className="rounded border border-[var(--border)] px-2 py-1 text-xs"
          onClick={() => onPausedChange(!paused)}
        >
          {paused ? 'Resume' : 'Pause'}
        </button>
        <label className="flex items-center gap-2 text-xs text-[var(--muted)]">
          Window
          <select
            className="rounded border border-[var(--border)] bg-[var(--bg)] px-2 py-1 text-[var(--text)]"
            value={windowMs}
            onChange={(e) => onWindowMsChange(Number(e.target.value))}
          >
            <option value={5000}>5 s</option>
            <option value={10000}>10 s</option>
            <option value={20000}>20 s</option>
            <option value={30000}>30 s</option>
          </select>
        </label>
        <span className="text-xs text-[var(--muted)]">{frames.length} pts</span>
      </div>

      <div className="space-y-2">
        <Plot
          frames={frames}
          title="Position [deg]"
          color="#3d9cf0"
          pick={(f) => f.angleDeg}
        />
        <Plot
          frames={frames}
          title="Velocity [deg/s]"
          color="#3ecf8e"
          pick={(f) => f.velDegS}
        />
        <Plot
          frames={frames}
          title="Effort Uq (mock / null on live)"
          color="#e8b84a"
          pick={(f) => f.uq ?? 0}
        />
      </div>
    </section>
  )
}
