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
  type User,
  type UserCredential,
  browserLocalPersistence,
  createUserWithEmailAndPassword,
  getAuth,
  getMultiFactorResolver,
  sendEmailVerification,
  sendPasswordResetEmail,
  setPersistence,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
} from 'firebase/auth';
import { doc, getDocFromServer, getFirestore } from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';

const app = initializeApp(firebaseConfig);

export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

// Ensure persistent authenticated sessions across page reloads
void setPersistence(auth, browserLocalPersistence).catch(() => {
  // Fallback cleanly if browser storage is restricted in embedded preview
});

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
  return hint.displayName || 'Additional Verification Factor';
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
  const rawMessage = error instanceof Error ? error.message.toLowerCase() : '';

  switch (code) {
    case 'auth/invalid-email':
      return 'Please enter a valid email address.';
    case 'auth/user-disabled':
      return 'This account has been disabled. Please contact support for assistance.';
    case 'auth/user-not-found':
    case 'auth/wrong-password':
    case 'auth/invalid-credential':
    case 'auth/invalid-login-credentials':
      return 'Incorrect email or password. Please check your credentials and try again.';
    case 'auth/email-already-in-use':
      return 'An account with this email already exists. Try signing in or resetting your password.';
    case 'auth/weak-password':
      return 'Please choose a stronger password with at least 6 characters.';
    case 'auth/missing-password':
      return 'Please enter your password to continue.';
    case 'auth/account-exists-with-different-credential':
      return 'An account already exists with this email using a different sign-in method. Sign in with that method instead.';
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
      return 'Your verification session expired. Please cancel and sign in again.';
    case 'auth/too-many-requests':
      return 'Too many attempts were made. Please wait a few minutes before trying again.';
    case 'auth/captcha-check-failed':
    case 'auth/invalid-app-credential':
      return 'Security verification (reCAPTCHA) did not complete. Please retry sending the code.';
    case 'auth/network-request-failed':
      return 'Network connection was interrupted. Check your internet connection and retry.';
    case 'auth/quota-exceeded':
      return 'SMS verification quota for this project was reached. Please try again later.';
    case 'auth/billing-not-enabled':
      return 'SMS verification requires billing (Blaze plan) to be enabled on your Firebase project unless you use a configured test phone number.';
    case 'auth/operation-not-allowed':
      if (rawMessage.includes('region')) {
        return 'SMS delivery to this phone number region is currently restricted. Enable your country under Firebase Console → Authentication → Settings → SMS region policy, then try again.';
      }
      return 'SMS verification was rejected by the Firebase project configuration. Confirm that the Phone sign-in provider, SMS region policy for your country, and SMS MFA billing requirements are enabled in Firebase Console.';
    case 'auth/requires-recent-login':
      return 'For your security, please sign in again to complete this action.';
    default:
      return 'Unable to complete authentication right now. Please try again.';
  }
}

export async function signUpWithEmail(email: string, password: string, displayName: string) {
  const credential = await createUserWithEmailAndPassword(auth, email.trim(), password);
  const trimmedName = displayName.trim().slice(0, 120);
  if (trimmedName) {
    await updateProfile(credential.user, { displayName: trimmedName });
  }
  await sendEmailVerification(credential.user);
  return credential;
}

export async function signInWithEmail(email: string, password: string) {
  return signInWithEmailAndPassword(auth, email.trim(), password);
}

export async function sendVerificationEmailToUser(user: User) {
  return sendEmailVerification(user);
}

export async function requestPasswordReset(email: string) {
  return sendPasswordResetEmail(auth, email.trim());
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
