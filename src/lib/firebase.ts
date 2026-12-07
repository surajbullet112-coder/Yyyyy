import { initializeApp, getApps, getApp } from "firebase/app";
import {
  getAuth,
  GoogleAuthProvider,
  setPersistence,
  browserLocalPersistence,
  indexedDBLocalPersistence
} from "firebase/auth";

import { getAnalytics, isSupported } from "firebase/analytics";

const defaultFirebaseConfig = {
  apiKey: "AIzaSyCmjfnx3LPI0gelhcX9YHLVvMDkMUq_x88",
  authDomain: "masti-video-ed711.firebaseapp.com",
  projectId: "masti-video-ed711",
  storageBucket: "masti-video-ed711.firebasestorage.app",
  messagingSenderId: "752630587269",
  appId: "1:752630587269:web:c1d52cf345441577462eec",
  measurementId: "G-KB3EJQ6HZH"
};

const firebaseConfig = {
  apiKey: import.meta.env["VITE_FIREBASE_API_KEY"] || defaultFirebaseConfig.apiKey,
  authDomain: import.meta.env["VITE_FIREBASE_AUTH_DOMAIN"] || defaultFirebaseConfig.authDomain,
  projectId: import.meta.env["VITE_FIREBASE_PROJECT_ID"] || defaultFirebaseConfig.projectId,
  storageBucket: import.meta.env["VITE_FIREBASE_STORAGE_BUCKET"] || defaultFirebaseConfig.storageBucket,
  messagingSenderId: import.meta.env["VITE_FIREBASE_MESSAGING_SENDER_ID"] || defaultFirebaseConfig.messagingSenderId,
  appId: import.meta.env["VITE_FIREBASE_APP_ID"] || defaultFirebaseConfig.appId,
  measurementId: import.meta.env["VITE_FIREBASE_MEASUREMENT_ID"] || defaultFirebaseConfig.measurementId,
};

const app = getApps().length ? getApp() : initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const analyticsPromise =
  typeof window !== "undefined"
    ? isSupported()
        .then((supported) => (supported ? getAnalytics(app) : null))
        .catch(() => null)
    : Promise.resolve(null);

export const firebasePersistenceReady: Promise<void> =
  typeof window !== "undefined"
    ? setPersistence(auth, browserLocalPersistence)
        .catch(() => setPersistence(auth, indexedDBLocalPersistence))
        .catch(() => undefined)
    : Promise.resolve();

export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: "select_account" });
