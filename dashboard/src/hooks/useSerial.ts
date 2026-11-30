import { useCallback, useEffect, useRef, useState } from 'react'
import type { HapticCommand, TelemetryFrame } from '../types/telemetry'
import {
  createTransport,
  type SerialTransport,
  type TransportMode,
  type TransportStatus,
} from '../services/serialTransport'

const defaultStatus = (mode: TransportMode): TransportStatus => ({
  connected: false,
  mode,
  baud: 115200,
  fps: 0,
  error: null,
  lastFaultHint: null,
})

export function useSerial(initialMode: TransportMode = 'mock') {
  const [mode, setModeState] = useState<TransportMode>(initialMode)
  const [status, setStatus] = useState<TransportStatus>(defaultStatus(initialMode))
  const [latest, setLatest] = useState<TelemetryFrame | null>(null)
  const transportRef = useRef<SerialTransport | null>(null)
  const frameCbs = useRef(new Set<(f: TelemetryFrame) => void>())

  const attach = useCallback((t: SerialTransport) => {
    transportRef.current = t
    const offFrame = t.onFrame((f) => {
      setLatest(f)
      for (const cb of frameCbs.current) cb(f)
    })
    const offStatus = t.onStatus(setStatus)
    return () => {
      offFrame()
      offStatus()
    }
  }, [])

  useEffect(() => {
    const t = createTransport(mode)
    const detach = attach(t)
    return () => {
      detach()
      void t.disconnect()
      if (transportRef.current === t) transportRef.current = null
    }
  }, [mode, attach])

  const setMode = useCallback(async (next: TransportMode) => {
    await transportRef.current?.disconnect()
    setLatest(null)
    setModeState(next)
  }, [])

  const connect = useCallback(async () => {
    await transportRef.current?.connect()
  }, [])

  const disconnect = useCallback(async () => {
    await transportRef.current?.disconnect()
  }, [])

  const send = useCallback(async (cmd: HapticCommand) => {
    await transportRef.current?.send(cmd)
  }, [])

  const injectFault = useCallback((asserted: boolean) => {
    transportRef.current?.injectFault?.(asserted)
  }, [])

  const subscribeFrames = useCallback((cb: (f: TelemetryFrame) => void) => {
    frameCbs.current.add(cb)
    return () => {
      frameCbs.current.delete(cb)
    }
  }, [])

  return {
    mode,
    setMode,
    status,
    latest,
    connect,
    disconnect,
    send,
    injectFault,
    subscribeFrames,
  }
}
