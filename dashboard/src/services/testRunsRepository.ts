import {
  addDoc,
  collection,
  getDocs,
  limit,
  orderBy,
  query,
  type Firestore,
} from 'firebase/firestore'
import type { TestRunSession } from '../types/telemetry'
import { getFirebase } from './firebase'

const LOCAL_KEY = 'bldc_foc_test_runs_v1'

function readLocal(): TestRunSession[] {
  try {
    const raw = localStorage.getItem(LOCAL_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw) as TestRunSession[]
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

function writeLocal(runs: TestRunSession[]): void {
  localStorage.setItem(LOCAL_KEY, JSON.stringify(runs))
}

function stripUndefined<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T
}

export class TestRunsRepository {
  private db: Firestore | null

  constructor() {
    this.db = getFirebase()?.db ?? null
  }

  get backend(): 'firestore' | 'localStorage' {
    return this.db ? 'firestore' : 'localStorage'
  }

  async save(run: TestRunSession): Promise<TestRunSession> {
    const payload = stripUndefined(run)
    if (this.db) {
      const ref = await addDoc(collection(this.db, 'testRuns'), payload)
      return { ...payload, id: ref.id }
    }
    const runs = readLocal()
    runs.unshift(payload)
    writeLocal(runs.slice(0, 100))
    return payload
  }

  async list(max = 50): Promise<TestRunSession[]> {
    if (this.db) {
      const q = query(
        collection(this.db, 'testRuns'),
        orderBy('createdAtMs', 'desc'),
        limit(max),
      )
      const snap = await getDocs(q)
      return snap.docs.map((d) => {
        const data = d.data() as Omit<TestRunSession, 'id'>
        return { ...data, id: d.id }
      })
    }
    return readLocal().slice(0, max)
  }
}
