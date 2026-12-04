import { initializeApp } from 'firebase/app';
import {
  GoogleAuthProvider,
  type MultiFactorError,
  type MultiFactorInfo,
  type MultiFactorResolver,
  PhoneAuthProvider,
  type PhoneMultiFactorInfo,
  PhoneMultiFactorGenerator,
  RecaptchaVerifier,
  TotpMultiFactorGenerator,
  type UserCredential,
  getAuth,
  getMultiFactorResolver,
  signInWithPopup,
  signOut,
} from 'firebase/auth';
import { doc, getDocFromServer, getFirestore } from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';

const app = initializeApp(firebaseConfig);

export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export {
  PhoneAuthProvider,
  PhoneMultiFactorGenerator,
  RecaptchaVerifier,
  TotpMultiFactorGenerator,
};
export type { MultiFactorError, MultiFactorInfo, MultiFactorResolver, PhoneMultiFactorInfo };

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid ?? null,
      email: auth.currentUser?.email ?? null,
      emailVerified: auth.currentUser?.emailVerified ?? null,
      isAnonymous: auth.currentUser?.isAnonymous ?? null,
      tenantId: auth.currentUser?.tenantId ?? null,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export function getFirebaseErrorCode(error: unknown): string {
  if (typeof error === 'object' && error !== null && 'code' in error) {
    const code = (error as { code?: unknown }).code;
    if (typeof code === 'string') return code;
  }
  return '';
}

export function isMultiFactorAuthError(error: unknown): error is MultiFactorError {
  return getFirebaseErrorCode(error) === 'auth/multi-factor-auth-required';
}

export function resolveMultiFactorError(error: MultiFactorError): MultiFactorResolver {
  return getMultiFactorResolver(auth, error);
}

export type EnrolledFactorKind = 'phone' | 'totp' | 'unsupported';

export function getEnrolledFactorKind(hint: MultiFactorInfo): EnrolledFactorKind {
  if (hint.factorId === PhoneMultiFactorGenerator.FACTOR_ID) {
    return 'phone';
  }
  if (hint.factorId === TotpMultiFactorGenerator.FACTOR_ID) {
    return 'totp';
  }
  return 'unsupported';
}

export function formatEnrolledFactorLabel(hint: MultiFactorInfo): string {
  const kind = getEnrolledFactorKind(hint);
  if (kind === 'phone') {
    const phoneHint = hint as PhoneMultiFactorInfo;
    const suffix = phoneHint.phoneNumber ? ` (${phoneHint.phoneNumber})` : '';
    return hint.displayName ? `${hint.displayName}${suffix}` : `SMS Verification${suffix}`;
  }
  if (kind === 'totp') {
    return hint.displayName
      ? `${hint.displayName} (Authenticator App)`
      : 'Authenticator App (TOTP)';
  }
  return hint.displayName || `Factor (${hint.factorId})`;
}

export async function sendSmsMfaVerificationCode(
  resolver: MultiFactorResolver,
  hint: MultiFactorInfo,
  verifier: RecaptchaVerifier
): Promise<string> {
  const phoneAuthProvider = new PhoneAuthProvider(auth);
  return phoneAuthProvider.verifyPhoneNumber(
    {
      multiFactorHint: hint,
      session: resolver.session,
    },
    verifier
  );
}

export async function completeSmsMfaSignIn(
  resolver: MultiFactorResolver,
  verificationId: string,
  verificationCode: string
): Promise<UserCredential> {
  const cred = PhoneAuthProvider.credential(verificationId, verificationCode.trim());
  const assertion = PhoneMultiFactorGenerator.assertion(cred);
  return resolver.resolveSignIn(assertion);
}

export async function completeTotpMfaSignIn(
  resolver: MultiFactorResolver,
  hint: MultiFactorInfo,
  verificationCode: string
): Promise<UserCredential> {
  const assertion = TotpMultiFactorGenerator.assertionForSignIn(hint.uid, verificationCode.trim());
  return resolver.resolveSignIn(assertion);
}

export function formatFirebaseAuthError(error: unknown): string {
  const code = getFirebaseErrorCode(error);
  switch (code) {
    case 'auth/popup-closed-by-user':
    case 'auth/cancelled-popup-request':
      return 'Sign-in window was closed before completing authentication. Please try again.';
    case 'auth/popup-blocked':
      return 'Your browser blocked the Google sign-in popup. Allow popups for this site and try again.';
    case 'auth/invalid-verification-code':
      return 'The verification code is incorrect. Please check the 6-digit code and try again.';
    case 'auth/missing-verification-code':
      return 'Please enter the 6-digit verification code to continue.';
    case 'auth/code-expired':
      return 'That verification code has expired. Request a new code to continue.';
    case 'auth/session-expired':
    case 'auth/user-token-expired':
      return 'Your multi-factor sign-in session expired. Please cancel and sign in with Google again.';
    case 'auth/too-many-requests':
      return 'Too many verification attempts. Please wait a moment before trying again.';
    case 'auth/captcha-check-failed':
    case 'auth/invalid-app-credential':
      return 'Security verification (reCAPTCHA) could not be completed. Please retry sending the code.';
    case 'auth/network-request-failed':
      return 'Network connection was interrupted. Check your connection and retry.';
    case 'auth/quota-exceeded':
      return 'SMS verification quota for this Firebase project was exceeded. Please try again later.';
    case 'auth/operation-not-allowed':
      return 'This verification method is not enabled in the Firebase project settings.';
    default:
      return error instanceof Error ? error.message : 'Unable to complete authentication right now.';
  }
}

export async function signInWithGoogle() {
  return signInWithPopup(auth, googleProvider);
}

export async function signOutUser() {
  return signOut(auth);
}

async function testConnection() {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}

void testConnection();
