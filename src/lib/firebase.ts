import { getApp, getApps, initializeApp } from 'firebase/app'
import { getAuth } from 'firebase/auth'
import { getDatabase } from 'firebase/database'

const env = import.meta.env
// Firebase Web App config is public client configuration. Database security rules—not this
// config—must protect private records. Never add a service-account private key here.
const config = {
  apiKey: env.VITE_FIREBASE_API_KEY || 'AIzaSyBFwj7TeGVwoN3w-45P1NpMeg15tR7uAh4',
  authDomain: env.VITE_FIREBASE_AUTH_DOMAIN || 'puzzels-57c58.firebaseapp.com',
  databaseURL: env.VITE_FIREBASE_DATABASE_URL || 'https://puzzels-57c58-default-rtdb.firebaseio.com',
  projectId: env.VITE_FIREBASE_PROJECT_ID || 'puzzels-57c58',
  appId: env.VITE_FIREBASE_APP_ID || '1:1029270912227:web:f8f60504b901696e4459d6',
}

export const firebaseConfigured = Object.values(config).every((value) => Boolean(value && !value.startsWith('replace-') && !value.includes('your-project')))
const app = firebaseConfigured ? (getApps().length ? getApp() : initializeApp(config)) : null
export const auth = app ? getAuth(app) : null
export const database = app ? getDatabase(app) : null
