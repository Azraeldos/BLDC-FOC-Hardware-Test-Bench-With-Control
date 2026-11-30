import { useCallback, useEffect, useRef, useState } from 'react'
import type { TelemetryFrame } from '../types/telemetry'

export function useTelemetryBuffer(
  subscribe: (cb: (f: TelemetryFrame) => void) => () => void,
  windowMs: number,
  paused: boolean,
) {
  const [frames, setFrames] = useState<TelemetryFrame[]>([])
  const buf = useRef<TelemetryFrame[]>([])
  const pausedRef = useRef(paused)
  pausedRef.current = paused

  useEffect(() => {
    return subscribe((f) => {
      if (pausedRef.current) return
      const cutoff = f.timestampMs - windowMs
      buf.current.push(f)
      while (buf.current.length > 0 && buf.current[0]!.timestampMs < cutoff) {
        buf.current.shift()
      }
      // Cap absolute size (~60 Hz * 30 s)
      if (buf.current.length > 2000) {
        buf.current = buf.current.slice(-1800)
      }
      setFrames(buf.current.slice())
    })
  }, [subscribe, windowMs])

  const clear = useCallback(() => {
    buf.current = []
    setFrames([])
  }, [])

  return { frames, clear }
}
