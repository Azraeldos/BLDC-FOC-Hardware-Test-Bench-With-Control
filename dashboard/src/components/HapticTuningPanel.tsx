import { useState } from 'react'
import {
  DEFAULT_PROFILE,
  HAPTIC_NAME_TO_TYPE,
  LIMITS,
  type HapticCommand,
  type HapticProfileName,
  type HapticProfileParams,
  type HapticTypeId,
} from '../types/telemetry'
import { clamp, validateProfileParams } from '../services/protocol'
import { SelectMenu } from './SelectMenu'

interface Props {
  connected: boolean
  onSend: (cmd: HapticCommand) => Promise<void>
}

const PRESETS: Array<{ label: string; params: HapticProfileParams }> = [
  {
    label: 'Detents (12)',
    params: { type: 1, detents: 12, kp: 0.08, kd: 0.0005, minDeg: -45, maxDeg: 45, centerDeg: 0 },
  },
  {
    label: 'End-stop ±45°',
    params: { type: 2, detents: 12, kp: 0.08, kd: 0.0005, minDeg: -45, maxDeg: 45, centerDeg: 0 },
  },
  {
    label: 'Spring',
    params: { type: 3, detents: 12, kp: 0.08, kd: 0.0005, minDeg: -45, maxDeg: 45, centerDeg: 0 },
  },
  {
    label: 'Damper',
    params: { type: 4, detents: 12, kp: 0, kd: 0.0015, minDeg: -45, maxDeg: 45, centerDeg: 0 },
  },
]

function stepValue(value: number, step: number, dir: 1 | -1, min: number, max: number) {
  const decimals = String(step).includes('.') ? String(step).split('.')[1]!.length : 0
  const next = Number((value + dir * step).toFixed(decimals))
  return clamp(next, min, max)
}

function NumField({
  label,
  value,
  min,
  max,
  step,
  onChange,
}: {
  label: string
  value: number
  min: number
  max: number
  step: number
  onChange: (v: number) => void
}) {
  return (
    <label className="block text-xs text-[var(--muted)]">
      {label}
      <div className="mt-1 flex gap-2">
        <input
          type="range"
          className="flex-1"
          min={min}
          max={max}
          step={step}
          value={value}
          onChange={(e) => onChange(clamp(Number(e.target.value), min, max))}
        />
        <div className="flex items-stretch overflow-hidden rounded border border-[var(--border)] bg-[var(--bg)]">
          <input
            type="number"
            className="num-no-spin w-20 bg-transparent px-2 py-1 text-[var(--text)]"
            min={min}
            max={max}
            step={step}
            value={value}
            onChange={(e) => onChange(clamp(Number(e.target.value), min, max))}
          />
          <div className="flex flex-col border-l border-[var(--border)]">
            <button
              type="button"
              className="flex h-1/2 items-center justify-center px-1.5 text-[10px] leading-none text-[var(--muted)] hover:bg-[var(--accent)]/30 hover:text-[var(--text)]"
              aria-label={`Increase ${label}`}
              onClick={() => onChange(stepValue(value, step, 1, min, max))}
            >
              ▲
            </button>
            <button
              type="button"
              className="flex h-1/2 items-center justify-center border-t border-[var(--border)] px-1.5 text-[10px] leading-none text-[var(--muted)] hover:bg-[var(--accent)]/30 hover:text-[var(--text)]"
              aria-label={`Decrease ${label}`}
              onClick={() => onChange(stepValue(value, step, -1, min, max))}
            >
              ▼
            </button>
          </div>
        </div>
      </div>
    </label>
  )
}

export function HapticTuningPanel({ connected, onSend }: Props) {
  const [params, setParams] = useState<HapticProfileParams>(DEFAULT_PROFILE)
  const [amp, setAmp] = useState(0.08)
  const [omega, setOmega] = useState(30)
  const [msg, setMsg] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const setType = (name: Exclude<HapticProfileName, 'off'>) => {
    setParams((p) => ({ ...p, type: HAPTIC_NAME_TO_TYPE[name] }))
  }

  const applyProfile = async () => {
    const v = validateProfileParams(params)
    if (!v.ok) {
      setMsg(v.error)
      return
    }
    setBusy(true)
    setMsg(null)
    try {
      await onSend({ kind: 'profile', ...v.value })
      setParams(v.value)
      setMsg(`Sent P (type ${v.value.type}) — motor not armed`)
    } catch (e) {
      setMsg(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }

  const applyOpenLoop = async () => {
    setBusy(true)
    setMsg(null)
    try {
      await onSend({ kind: 'openLoop', amp, omega })
      setMsg('Sent O — motor not armed')
    } catch (e) {
      setMsg(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }

  const typeName = (['detent', 'end_stop', 'spring', 'damper'] as const)[
    (params.type as HapticTypeId) - 1
  ]

  return (
    <section className="rounded-lg border border-[var(--border)] bg-[var(--panel)] p-4">
      <h2 className="mb-3 text-base font-semibold">Haptic & Tuning</h2>

      <div className="mb-4">
        <h3 className="mb-2 text-sm font-medium">Open-loop (O)</h3>
        <div className="space-y-3">
          <NumField
            label="amp"
            value={amp}
            min={LIMITS.ampMin}
            max={LIMITS.ampMax}
            step={0.01}
            onChange={setAmp}
          />
          <NumField
            label="omega [elec rad/s]"
            value={omega}
            min={-200}
            max={200}
            step={1}
            onChange={setOmega}
          />
        </div>
        <button
          type="button"
          disabled={!connected || busy}
          className="mt-3 rounded-md border border-[var(--border)] px-3 py-1.5 text-sm disabled:opacity-40"
          onClick={() => void applyOpenLoop()}
        >
          Apply open-loop
        </button>
      </div>

      <div className="border-t border-[var(--border)] pt-4">
        <h3 className="mb-2 text-sm font-medium">Haptic profiles (P)</h3>

        <div className="mb-3 flex flex-wrap gap-2">
          {PRESETS.map((p) => (
            <button
              key={p.label}
              type="button"
              className="rounded border border-[var(--border)] px-2 py-1 text-xs hover:border-[var(--accent)]"
              onClick={() => setParams(p.params)}
            >
              {p.label}
            </button>
          ))}
        </div>

        <div className="mb-3">
          <span className="text-xs text-[var(--muted)]">Profile</span>
          <SelectMenu
            className="mt-1 block w-full"
            aria-label="Haptic profile"
            value={typeName ?? 'spring'}
            options={[
              { value: 'detent', label: 'detent' },
              { value: 'end_stop', label: 'end_stop' },
              { value: 'spring', label: 'spring' },
              { value: 'damper', label: 'damper' },
            ]}
            onChange={(v) => setType(v)}
          />
        </div>

        <div className="space-y-3">
          <NumField
            label="Detents"
            value={params.detents}
            min={LIMITS.detentsMin}
            max={LIMITS.detentsMax}
            step={1}
            onChange={(detents) => setParams((p) => ({ ...p, detents }))}
          />
          <NumField
            label="kp"
            value={params.kp}
            min={LIMITS.kpMin}
            max={LIMITS.kpMax}
            step={0.001}
            onChange={(kp) => setParams((p) => ({ ...p, kp }))}
          />
          <NumField
            label="kd"
            value={params.kd}
            min={LIMITS.kdMin}
            max={LIMITS.kdMax}
            step={0.0001}
            onChange={(kd) => setParams((p) => ({ ...p, kd }))}
          />
          <NumField
            label="min_deg"
            value={params.minDeg}
            min={-LIMITS.angleAbsMax}
            max={LIMITS.angleAbsMax}
            step={1}
            onChange={(minDeg) => setParams((p) => ({ ...p, minDeg }))}
          />
          <NumField
            label="max_deg"
            value={params.maxDeg}
            min={-LIMITS.angleAbsMax}
            max={LIMITS.angleAbsMax}
            step={1}
            onChange={(maxDeg) => setParams((p) => ({ ...p, maxDeg }))}
          />
          <NumField
            label="center_deg"
            value={params.centerDeg}
            min={-LIMITS.angleAbsMax}
            max={LIMITS.angleAbsMax}
            step={1}
            onChange={(centerDeg) => setParams((p) => ({ ...p, centerDeg }))}
          />
        </div>

        <div className="mt-4 flex flex-wrap gap-2">
          <button
            type="button"
            disabled={!connected || busy}
            className="rounded-md bg-[var(--accent)] px-3 py-1.5 text-sm font-medium text-white disabled:opacity-40"
            onClick={() => void applyProfile()}
          >
            Apply profile (P)
          </button>
        </div>
      </div>

      {msg && <p className="mt-3 text-xs text-[var(--muted)]">{msg}</p>}
    </section>
  )
}
