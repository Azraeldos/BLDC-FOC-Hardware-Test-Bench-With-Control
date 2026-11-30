import { useCallback, useEffect, useState } from 'react'
import type { User } from 'firebase/auth'
import {
  isFirebaseConfigured,
  signInAnonymous,
  signInGoogle,
  signOutUser,
  subscribeAuth,
} from '../services/firebase'

export function useAuth() {
  const [user, setUser] = useState<User | null>(null)
  const [ready, setReady] = useState(false)
  const configured = isFirebaseConfigured()

  useEffect(() => {
    const unsub = subscribeAuth((u) => {
      setUser(u)
      setReady(true)
    })
    return unsub
  }, [])

  const loginAnonymous = useCallback(async () => {
    await signInAnonymous()
  }, [])

  const loginGoogle = useCallback(async () => {
    await signInGoogle()
  }, [])

  const logout = useCallback(async () => {
    await signOutUser()
  }, [])

  return { user, ready, configured, loginAnonymous, loginGoogle, logout }
}
