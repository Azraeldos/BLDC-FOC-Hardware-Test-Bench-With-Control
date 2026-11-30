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
  const configured = isFirebaseConfigured()

  useEffect(() => {
    return subscribeAuth(setUser)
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

  return { user, configured, loginAnonymous, loginGoogle, logout }
}
