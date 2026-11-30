import type { TelemetryFrame } from '../types/telemetry'
import type { TransportMode, TransportStatus } from '../services/serialTransport'

interface Props {
  mode: TransportMode
  status: TransportStatus
  latest: TelemetryFrame | null
  onModeChange: (mode: TransportMode) => void
  onConnect: () => void
  onDisconnect: () => void
  onEstop: () => void
  onInjectFault?: (asserted: boolean) => void
}

export function ConnectionBar({
  mode,
  status,
  latest,
  onModeChange,
  onConnect,
  onDisconnect,
  onEstop,
  onInjectFault,
}: Props) {
  const fault = latest?.fault ?? false

  return (
    <header className="border-b border-[var(--border)] bg-[var(--panel)]/90 px-4 py-3 backdrop-blur">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-3">
        <div>
          <h1 className="text-lg font-semibold tracking-tight">BLDC FOC Telemetry and Control</h1>
          <p className="text-xs text-[var(--muted)]">
            Voltage FOC · haptic ICD · V&amp;V · NUCLEO-F446RE · 115200 · ~60 Hz
          </p>
        </div>

        <div className="ml-auto flex flex-wrap items-center gap-2">
          <div className="flex rounded-md border border-[var(--border)] p-0.5 text-sm">
            <button
              type="button"
              className={`rounded px-3 py-1 ${mode === 'mock' ? 'bg-[var(--accent)] text-white' : 'text-[var(--muted)]'}`}
              onClick={() => onModeChange('mock')}
              disabled={status.connected}
            >
              Mock
            </button>
            <button
              type="button"
              className={`rounded px-3 py-1 ${mode === 'live' ? 'bg-[var(--accent)] text-white' : 'text-[var(--muted)]'}`}
              onClick={() => onModeChange('live')}
              disabled={status.connected}
            >
              Live
            </button>
          </div>

          {!status.connected ? (
            <button
              type="button"
              className="rounded-md bg-[var(--ok)] px-3 py-1.5 text-sm font-medium text-black"
              onClick={onConnect}
            >
              Connect
            </button>
          ) : (
            <button
              type="button"
              className="rounded-md border border-[var(--border)] px-3 py-1.5 text-sm"
              onClick={onDisconnect}
            >
              Disconnect
            </button>
          )}

          <button
            type="button"
            className="rounded-md bg-[var(--danger)] px-3 py-1.5 text-sm font-semibold text-white"
            onClick={onEstop}
            title="Emergency stop / zero torque (E,0)"
          >
            E-STOP
          </button>

          {mode === 'mock' && onInjectFault && (
            <button
              type="button"
              className="rounded-md border border-[var(--warn)] px-3 py-1.5 text-sm text-[var(--warn)]"
              onClick={() => onInjectFault(!fault)}
            >
              {fault ? 'Clear mock fault' : 'Inject nFAULT'}
            </button>
          )}
        </div>
      </div>

      <div className="mx-auto mt-2 flex max-w-7xl flex-wrap gap-4 text-xs text-[var(--muted)]">
        <span>
          Status:{' '}
          <strong className={status.connected ? 'text-[var(--ok)]' : 'text-[var(--muted)]'}>
            {status.connected ? 'connected' : 'idle'}
          </strong>
        </span>
        <span>Baud: {status.baud}</span>
        <span>FPS: {status.fps}</span>
        <span>Motor: {latest?.motorEn ? 'ON' : 'OFF'}</span>
        <span>Profile: {latest?.hapticProfile ?? '—'}</span>
        {status.lastFaultHint && (
          <span className="min-w-0 break-words text-[var(--warn)]">{status.lastFaultHint}</span>
        )}
      </div>
      {status.error && (
        <div className="mx-auto mt-2 max-w-7xl break-words text-xs text-[var(--danger)]">
          Error: {status.error}
        </div>
      )}

      {fault && (
        <div className="mx-auto mt-3 max-w-7xl rounded-md border border-[var(--danger)] bg-[var(--danger)]/15 px-4 py-2 text-sm font-semibold text-[var(--danger)]">
          nFAULT asserted (code {latest?.faultCode ?? 1}) — motor disarmed. Live clear requires
          Watch <code>g_fault_clr=1</code> after the pin releases
          {mode === 'mock' ? '; mock can clear via the button above.' : '.'}
        </div>
      )}
    </header>
  )
}
