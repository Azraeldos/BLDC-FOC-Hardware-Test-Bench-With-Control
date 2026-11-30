import { useCallback, useMemo, useState } from 'react'
import { ConnectionBar } from './components/ConnectionBar'
import { HapticTuningPanel } from './components/HapticTuningPanel'
import { HistoricalRuns } from './components/HistoricalRuns'
import { TelemetryPlots } from './components/TelemetryPlots'
import { TestRunner } from './components/TestRunner'
import { useAuth } from './hooks/useAuth'
import { useSerial } from './hooks/useSerial'
import { useTelemetryBuffer } from './hooks/useTelemetryBuffer'
import { TestRunsRepository } from './services/testRunsRepository'
import type { HapticProfileParams, TestRunSession } from './types/telemetry'

export default function App() {
  const serial = useSerial('mock')
  const auth = useAuth()
  const [paused, setPaused] = useState(false)
  const [windowMs, setWindowMs] = useState(10000)
  const [historyOpen, setHistoryOpen] = useState(false)
  const [refreshKey, setRefreshKey] = useState(0)
  const [lastParams, setLastParams] = useState<HapticProfileParams | null>(null)

  const { frames } = useTelemetryBuffer(serial.subscribeFrames, windowMs, paused)
  const repo = useMemo(() => new TestRunsRepository(), [])

  const send = useCallback(
    async (cmd: Parameters<typeof serial.send>[0]) => {
      if (cmd.kind === 'profile') {
        setLastParams({
          type: cmd.type,
          detents: cmd.detents,
          kp: cmd.kp,
          kd: cmd.kd,
          minDeg: cmd.minDeg,
          maxDeg: cmd.maxDeg,
          centerDeg: cmd.centerDeg,
        })
      }
      await serial.send(cmd)
    },
    [serial],
  )

  const onSave = useCallback(
    async (run: TestRunSession) => {
      await repo.save(run)
      setRefreshKey((k) => k + 1)
    },
    [repo],
  )

  return (
    <div className="min-h-screen">
      <ConnectionBar
        mode={serial.mode}
        status={serial.status}
        latest={serial.latest}
        onModeChange={(m) => void serial.setMode(m)}
        onConnect={() => void serial.connect()}
        onDisconnect={() => void serial.disconnect()}
        onEstop={() => void serial.send({ kind: 'emergencyStop' })}
        onInjectFault={serial.injectFault}
      />

      <main className="mx-auto grid max-w-7xl gap-4 p-4 lg:grid-cols-[1fr_340px]">
        <div className="space-y-4">
          <TelemetryPlots
            frames={frames}
            paused={paused}
            windowMs={windowMs}
            onPausedChange={setPaused}
            onWindowMsChange={setWindowMs}
          />
          <TestRunner
            connected={serial.status.connected}
            transportMode={serial.mode}
            parameters={lastParams}
            userId={auth.user?.uid ?? null}
            subscribeFrames={serial.subscribeFrames}
            onSave={onSave}
          />
        </div>

        <div className="space-y-4">
          <HapticTuningPanel connected={serial.status.connected} onSend={send} />

          <section className="rounded-lg border border-[var(--border)] bg-[var(--panel)] p-4 text-sm">
            <h2 className="mb-2 font-semibold">Account & History</h2>
            <p className="mb-2 text-xs text-[var(--muted)]">
              Persistence: {repo.backend}
              {!auth.configured && ' (set VITE_FIREBASE_* to enable cloud)'}
            </p>
            {auth.configured ? (
              <div className="mb-3 flex flex-wrap gap-2">
                {!auth.user ? (
                  <>
                    <button
                      type="button"
                      className="rounded border border-[var(--border)] px-2 py-1 text-xs"
                      onClick={() => void auth.loginAnonymous()}
                    >
                      Anonymous sign-in
                    </button>
                    <button
                      type="button"
                      className="rounded border border-[var(--border)] px-2 py-1 text-xs"
                      onClick={() => void auth.loginGoogle()}
                    >
                      Google sign-in
                    </button>
                  </>
                ) : (
                  <>
                    <span className="text-xs text-[var(--muted)]">
                      {auth.user.isAnonymous
                        ? 'Anonymous'
                        : auth.user.email ?? auth.user.uid}
                    </span>
                    <button
                      type="button"
                      className="rounded border border-[var(--border)] px-2 py-1 text-xs"
                      onClick={() => void auth.logout()}
                    >
                      Sign out
                    </button>
                  </>
                )}
              </div>
            ) : (
              <p className="mb-3 text-xs text-[var(--muted)]">
                Runs save to localStorage until Firebase env vars are configured.
              </p>
            )}
            <button
              type="button"
              className="rounded-md bg-[var(--accent)] px-3 py-1.5 text-sm text-white"
              onClick={() => setHistoryOpen(true)}
            >
              Open historical runs
            </button>
          </section>

          <section className="rounded-lg border border-[var(--border)] bg-[var(--panel)] p-4 text-xs text-[var(--muted)]">
            <h2 className="mb-1 text-sm font-semibold text-[var(--text)]">Live readout</h2>
            {serial.latest ? (
              <ul className="space-y-1 font-mono">
                <li>angle: {serial.latest.angleDeg.toFixed(1)}°</li>
                <li>vel: {serial.latest.velDegS.toFixed(1)} deg/s</li>
                <li>RPM: {serial.latest.velocityRpm.toFixed(2)}</li>
                <li>detent: {serial.latest.detentIndex}</li>
                <li>
                  Uq/Ud:{' '}
                  {serial.latest.uq == null ? 'n/a' : serial.latest.uq.toFixed(3)} /{' '}
                  {serial.latest.ud == null ? 'n/a' : serial.latest.ud.toFixed(3)}
                </li>
              </ul>
            ) : (
              <p>Connect to stream telemetry.</p>
            )}
          </section>
        </div>
      </main>

      <HistoricalRuns
        open={historyOpen}
        onClose={() => setHistoryOpen(false)}
        refreshKey={refreshKey}
      />
    </div>
  )
}
