import { initializeApp, getApps, getApp, FirebaseApp } from 'firebase/app';
import {
  getAuth,
  Auth,
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  RecaptchaVerifier,
  signInWithPhoneNumber,
  ConfirmationResult,
  signOut,
} from 'firebase/auth';

export function isFirebaseConfigured(): boolean {
  return Boolean(
    process.env.NEXT_PUBLIC_FIREBASE_API_KEY &&
      process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN &&
      process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID
  );
}

function getFirebaseApp(): FirebaseApp {
  if (getApps().length > 0) return getApp();
  return initializeApp({
    apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY,
    authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN,
    projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
  });
}

export function getFirebaseAuthClient(): Auth {
  return getAuth(getFirebaseApp());
}

export async function firebaseSignInEmail(email: string, password: string): Promise<string> {
  const auth = getFirebaseAuthClient();
  const cred = await signInWithEmailAndPassword(auth, email, password);
  return await cred.user.getIdToken();
}

export async function firebaseSignUpEmail(email: string, password: string): Promise<string> {
  const auth = getFirebaseAuthClient();
  const cred = await createUserWithEmailAndPassword(auth, email, password);
  return await cred.user.getIdToken();
}

export async function firebaseSendPhoneOtp(
  phoneE164: string,
  recaptchaContainerId: string
): Promise<ConfirmationResult> {
  const auth = getFirebaseAuthClient();
  const verifier = new RecaptchaVerifier(auth, recaptchaContainerId, {
    size: 'invisible',
  });
  return await signInWithPhoneNumber(auth, phoneE164, verifier);
}

export async function firebaseSignOut(): Promise<void> {
  if (!isFirebaseConfigured()) return;
  const auth = getFirebaseAuthClient();
  await signOut(auth);
}
