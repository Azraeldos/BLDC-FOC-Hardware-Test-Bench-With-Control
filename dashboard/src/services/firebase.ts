import { initializeApp, type FirebaseApp } from 'firebase/app'
import {
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInAnonymously,
  signInWithPopup,
  signOut,
  type Auth,
  type User,
} from 'firebase/auth'
import { getFirestore, type Firestore } from 'firebase/firestore'

export interface FirebaseServices {
  app: FirebaseApp
  auth: Auth
  db: Firestore
}

function readConfig() {
  const apiKey = import.meta.env.VITE_FIREBASE_API_KEY
  const authDomain = import.meta.env.VITE_FIREBASE_AUTH_DOMAIN
  const projectId = import.meta.env.VITE_FIREBASE_PROJECT_ID
  const storageBucket = import.meta.env.VITE_FIREBASE_STORAGE_BUCKET
  const messagingSenderId = import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID
  const appId = import.meta.env.VITE_FIREBASE_APP_ID

  if (!apiKey || !authDomain || !projectId || !appId) {
    return null
  }
  return {
    apiKey,
    authDomain,
    projectId,
    storageBucket: storageBucket ?? '',
    messagingSenderId: messagingSenderId ?? '',
    appId,
  }
}

let cached: FirebaseServices | null | undefined

/** Returns Firebase services when env is configured; otherwise null. */
export function getFirebase(): FirebaseServices | null {
  if (cached !== undefined) return cached
  const config = readConfig()
  if (!config) {
    cached = null
    return null
  }
  const app = initializeApp(config)
  cached = {
    app,
    auth: getAuth(app),
    db: getFirestore(app),
  }
  return cached
}

export function isFirebaseConfigured(): boolean {
  return getFirebase() !== null
}

export function subscribeAuth(cb: (user: User | null) => void): () => void {
  const fb = getFirebase()
  if (!fb) {
    cb(null)
    return () => undefined
  }
  return onAuthStateChanged(fb.auth, cb)
}

export async function signInAnonymous(): Promise<User | null> {
  const fb = getFirebase()
  if (!fb) return null
  const cred = await signInAnonymously(fb.auth)
  return cred.user
}

export async function signInGoogle(): Promise<User | null> {
  const fb = getFirebase()
  if (!fb) return null
  const provider = new GoogleAuthProvider()
  const cred = await signInWithPopup(fb.auth, provider)
  return cred.user
}

export async function signOutUser(): Promise<void> {
  const fb = getFirebase()
  if (!fb) return
  await signOut(fb.auth)
}
