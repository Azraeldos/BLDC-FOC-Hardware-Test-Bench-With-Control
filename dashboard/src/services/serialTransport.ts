import type { HapticCommand, HapticProfileName, TelemetryFrame } from '../types/telemetry'
import {
  encodeCommand,
  feedLineBuffer,
  parseTelemetryLine,
  profileNameFromType,
} from './protocol'

export type TransportMode = 'live' | 'mock'
export type FrameListener = (frame: TelemetryFrame) => void
export type StatusListener = (status: TransportStatus) => void

export interface TransportStatus {
  connected: boolean
  mode: TransportMode
  baud: number
  fps: number
  error: string | null
  lastFaultHint: string | null
}

export interface SerialTransport {
  readonly mode: TransportMode
  connect(): Promise<void>
  disconnect(): Promise<void>
  send(cmd: HapticCommand): Promise<void>
  onFrame(cb: FrameListener): () => void
  onStatus(cb: StatusListener): () => void
  getStatus(): TransportStatus
  /** Inject fault for mock; no-op on live. */
  injectFault?(asserted: boolean): void
}

const BAUD = 115200

abstract class BaseTransport implements SerialTransport {
  abstract readonly mode: TransportMode
  protected frameListeners = new Set<FrameListener>()
  protected statusListeners = new Set<StatusListener>()
  protected hapticProfile: HapticProfileName = 'off'
  protected connected = false
  protected error: string | null = null
  protected lastFaultHint: string | null = null
  protected fps = 0
  private frameTimes: number[] = []

  onFrame(cb: FrameListener): () => void {
    this.frameListeners.add(cb)
    return () => this.frameListeners.delete(cb)
  }

  onStatus(cb: StatusListener): () => void {
    this.statusListeners.add(cb)
    cb(this.getStatus())
    return () => this.statusListeners.delete(cb)
  }

  getStatus(): TransportStatus {
    return {
      connected: this.connected,
      mode: this.mode,
      baud: BAUD,
      fps: this.fps,
      error: this.error,
      lastFaultHint: this.lastFaultHint,
    }
  }

  protected emitStatus(): void {
    const s = this.getStatus()
    for (const cb of this.statusListeners) cb(s)
  }

  protected emitFrame(frame: TelemetryFrame): void {
    const now = performance.now()
    this.frameTimes.push(now)
    while (this.frameTimes.length > 0 && now - this.frameTimes[0]! > 1000) {
      this.frameTimes.shift()
    }
    this.fps = this.frameTimes.length
    for (const cb of this.frameListeners) cb(frame)
  }

  protected noteFrame(): void {
    this.emitStatus()
  }

  abstract connect(): Promise<void>
  abstract disconnect(): Promise<void>
  abstract send(cmd: HapticCommand): Promise<void>
}

export class WebSerialTransport extends BaseTransport {
  readonly mode: TransportMode = 'live'
  private port: SerialPort | null = null
  private reader: ReadableStreamDefaultReader<Uint8Array> | null = null
  private readAbort = false
  private lineBuf = ''
  private decoder = new TextDecoder()
  private fpsTimer: ReturnType<typeof setInterval> | null = null

  async connect(): Promise<void> {
    if (!navigator.serial) {
      throw new Error('Web Serial API not available (use Chrome/Edge over HTTPS or localhost)')
    }
    await this.disconnect()
    const port = await navigator.serial.requestPort()
    await port.open({ baudRate: BAUD })
    this.port = port
    this.connected = true
    this.error = null
    this.readAbort = false
    this.lineBuf = ''
    this.emitStatus()
    this.fpsTimer = setInterval(() => this.emitStatus(), 500)
    void this.readLoop()
  }

  async disconnect(): Promise<void> {
    this.readAbort = true
    if (this.fpsTimer) {
      clearInterval(this.fpsTimer)
      this.fpsTimer = null
    }
    try {
      await this.reader?.cancel()
    } catch {
      /* ignore */
    }
    this.reader = null
    try {
      await this.port?.close()
    } catch {
      /* ignore */
    }
    this.port = null
    this.connected = false
    this.fps = 0
    this.emitStatus()
  }

  async send(cmd: HapticCommand): Promise<void> {
    if (cmd.kind === 'faultReset') {
      this.lastFaultHint =
        'Firmware has no serial fault-clear; set g_fault_clr=1 in Watch after nFAULT releases'
      this.emitStatus()
      return
    }
    const line = encodeCommand(cmd)
    if (line == null) return
    if (!this.port?.writable) throw new Error('not connected')

    if (cmd.kind === 'profile') {
      this.hapticProfile = profileNameFromType(cmd.type)
    }
    if (cmd.kind === 'emergencyStop' || (cmd.kind === 'enable' && !cmd.enable)) {
      /* disarm */
    }

    const writer = this.port.writable.getWriter()
    try {
      await writer.write(new TextEncoder().encode(line))
    } finally {
      writer.releaseLock()
    }
  }

  private async readLoop(): Promise<void> {
    if (!this.port?.readable) return
    this.reader = this.port.readable.getReader()
    try {
      while (!this.readAbort) {
        const { value, done } = await this.reader.read()
        if (done) break
        if (!value) continue
        const text = this.decoder.decode(value, { stream: true })
        const fed = feedLineBuffer(this.lineBuf, text)
        this.lineBuf = fed.buffer
        for (const raw of fed.lines) {
          const frame = parseTelemetryLine(raw, {
            hapticProfile: this.hapticProfile,
          })
          if (frame) {
            this.emitFrame(frame)
          }
        }
      }
    } catch (err) {
      if (!this.readAbort) {
        this.error = err instanceof Error ? err.message : String(err)
        this.connected = false
        this.emitStatus()
      }
    } finally {
      try {
        this.reader?.releaseLock()
      } catch {
        /* ignore */
      }
      this.reader = null
    }
  }
}

export class MockTransport extends BaseTransport {
  readonly mode: TransportMode = 'mock'
  private timer: ReturnType<typeof setInterval> | null = null
  private t0 = 0
  private motorEn = false
  private fault = false
  private angle = 0
  private vel = 0
  private profile: {
    type: number
    detents: number
    kp: number
    kd: number
    minDeg: number
    maxDeg: number
    centerDeg: number
  } | null = null
  private openLoop: { amp: number; omega: number } | null = null

  async connect(): Promise<void> {
    await this.disconnect()
    this.t0 = performance.now()
    this.connected = true
    this.error = null
    this.emitStatus()
    this.timer = setInterval(() => this.tick(), 1000 / 60)
  }

  async disconnect(): Promise<void> {
    if (this.timer) {
      clearInterval(this.timer)
      this.timer = null
    }
    this.connected = false
    this.fps = 0
    this.emitStatus()
  }

  injectFault(asserted: boolean): void {
    this.fault = asserted
    if (asserted) this.motorEn = false
  }

  async send(cmd: HapticCommand): Promise<void> {
    if (!this.connected) throw new Error('not connected')
    switch (cmd.kind) {
      case 'profile':
        this.profile = { ...cmd }
        this.hapticProfile = profileNameFromType(cmd.type)
        this.openLoop = null
        break
      case 'openLoop':
        this.openLoop = { amp: cmd.amp, omega: cmd.omega }
        this.profile = null
        this.hapticProfile = 'off'
        break
      case 'enable':
        if (cmd.enable && this.fault) {
          this.motorEn = false
          this.lastFaultHint = 'Enable rejected while faulted (clear fault first)'
          this.emitStatus()
          return
        }
        this.motorEn = cmd.enable
        break
      case 'emergencyStop':
        this.motorEn = false
        break
      case 'faultReset':
        this.fault = false
        this.lastFaultHint = 'Mock fault cleared'
        this.emitStatus()
        break
    }
  }

  private tick(): void {
    const t = (performance.now() - this.t0) / 1000
    let uq = 0
    const ud = 0

    if (this.motorEn && this.openLoop) {
      this.vel = this.openLoop.omega * (180 / Math.PI) * 0.2
      this.angle += this.vel / 60
      uq = this.openLoop.amp * 0.5
    } else if (this.motorEn && this.profile) {
      const p = this.profile
      // Soft spring/detent-ish motion
      const target =
        p.type === 1
          ? (360 / p.detents) * Math.round(this.angle / (360 / p.detents))
          : p.type === 3
            ? p.centerDeg
            : this.angle
      const err = target - this.angle
      uq = p.kp * err - p.kd * this.vel
      this.vel += uq * 40
      this.vel *= 0.92
      this.angle += this.vel / 60
      if (p.type === 2) {
        this.angle = Math.min(p.maxDeg, Math.max(p.minDeg, this.angle))
      }
    } else {
      // Idle: gentle hand-turn simulation
      this.angle = 25 * Math.sin(t * 0.7)
      this.vel = 25 * 0.7 * Math.cos(t * 0.7) * (180 / Math.PI) * 0.05
      uq = 0
    }

    if (this.fault) {
      this.motorEn = false
      uq = 0
    }

    const detentIndex =
      this.profile && this.profile.detents > 0
        ? Math.round(((this.angle % 360) + 360) % 360 / (360 / this.profile.detents)) %
          this.profile.detents
        : 0

    const line = `A,${this.angle.toFixed(1)},${detentIndex},${this.vel.toFixed(1)},${this.fault ? 1 : 0},${this.motorEn ? 1 : 0}`
    const frame = parseTelemetryLine(line, {
      hapticProfile: this.hapticProfile,
      uq,
      ud,
      uqTarget: uq,
    })
    if (frame) {
      this.emitFrame(frame)
      this.emitStatus()
    }
  }
}

export function createTransport(mode: TransportMode): SerialTransport {
  return mode === 'live' ? new WebSerialTransport() : new MockTransport()
}
