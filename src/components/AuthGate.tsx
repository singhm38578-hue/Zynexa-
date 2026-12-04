import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  BrainCircuit,
  CheckCircle2,
  CheckSquare,
  Eye,
  EyeOff,
  FilePenLine,
  KeyRound,
  Loader2,
  LogOut,
  Mail,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Smartphone,
  TrendingUp,
  X,
} from 'lucide-react';
import { useZynexa } from '../context/ZynexaContext';
import {
  RecaptchaVerifier,
  auth,
  completeSmsMfaSignIn,
  completeTotpMfaSignIn,
  formatEnrolledFactorLabel,
  formatFirebaseAuthError,
  getEnrolledFactorKind,
  getFirebaseErrorCode,
  isMultiFactorAuthError,
  requestPasswordReset,
  resolveMultiFactorError,
  sendSmsMfaVerificationCode,
  sendVerificationEmailToUser,
  signInWithEmail,
  signInWithGoogle,
  signOutUser,
  signUpWithEmail,
  type MultiFactorInfo,
  type MultiFactorResolver,
  type PhoneMultiFactorInfo,
} from '../lib/firebase';
import { ZynexaLogo } from './ZynexaLogo';

type AuthMode = 'login' | 'signup' | 'reset';

const CORE_PILLARS = [
  {
    name: 'THINK',
    description: 'Contextual AI reasoning and persistent multi-turn conversations.',
    icon: BrainCircuit,
    accent: 'text-cyan-300',
  },
  {
    name: 'PLAN',
    description: 'Structured step-by-step roadmaps for study, work, business, and life.',
    icon: CheckSquare,
    accent: 'text-blue-400',
  },
  {
    name: 'CREATE',
    description: 'Draft, edit, and export polished documents and work deliverables.',
    icon: FilePenLine,
    accent: 'text-purple-400',
  },
  {
    name: 'EXECUTE',
    description: 'Transparent task proposals requiring explicit approval before action.',
    icon: ShieldCheck,
    accent: 'text-sky-300',
  },
  {
    name: 'IMPROVE',
    description: 'Consent-driven insights grounded strictly in your real progress data.',
    icon: TrendingUp,
    accent: 'text-violet-300',
  },
];

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export const AuthGate: React.FC = () => {
  const { user, emailVerificationRequired, refreshEmailVerification } = useZynexa();

  // Primary auth form state
  const [authMode, setAuthMode] = useState<AuthMode>('login');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const [submittingEmailAuth, setSubmittingEmailAuth] = useState(false);
  const [signingInWithGoogle, setSigningInWithGoogle] = useState(false);
  const [sendingReset, setSendingReset] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Email verification gate state
  const [checkingVerification, setCheckingVerification] = useState(false);
  const [resendingVerification, setResendingVerification] = useState(false);
  const [resendCooldown, setResendCooldown] = useState(0);
  const [signingOutUnverified, setSigningOutUnverified] = useState(false);

  // Firebase MFA state (only populated when Firebase returns auth/multi-factor-auth-required)
  const [mfaResolver, setMfaResolver] = useState<MultiFactorResolver | null>(null);
  const [selectedHintIndex, setSelectedHintIndex] = useState(0);
  const [verificationId, setVerificationId] = useState<string | null>(null);
  const [verificationCode, setVerificationCode] = useState('');
  const [sendingCode, setSendingCode] = useState(false);
  const [verifyingCode, setVerifyingCode] = useState(false);
  const [codeExpired, setCodeExpired] = useState(false);
  const [mfaStatusMessage, setMfaStatusMessage] = useState<string | null>(null);
  const [useVisibleRecaptcha, setUseVisibleRecaptcha] = useState(false);

  const recaptchaMountRef = useRef<HTMLDivElement | null>(null);
  const recaptchaVerifierRef = useRef<RecaptchaVerifier | null>(null);

  const clearRecaptcha = () => {
    if (recaptchaVerifierRef.current) {
      try {
        recaptchaVerifierRef.current.clear();
      } catch {
        // Ignore cleanup errors on already-cleared widgets
      }
      recaptchaVerifierRef.current = null;
    }
    if (recaptchaMountRef.current) {
      recaptchaMountRef.current.innerHTML = '';
    }
  };

  useEffect(() => {
    return () => {
      clearRecaptcha();
    };
  }, []);

  useEffect(() => {
    if (resendCooldown <= 0) return;
    const timer = window.setInterval(() => {
      setResendCooldown((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [resendCooldown]);

  const switchAuthMode = (nextMode: AuthMode) => {
    setAuthMode(nextMode);
    setError(null);
    setNotice(null);
    setPassword('');
    setConfirmPassword('');
    setShowPassword(false);
  };

  const resetMfaFlow = (keepError?: string) => {
    clearRecaptcha();
    setMfaResolver(null);
    setSelectedHintIndex(0);
    setVerificationId(null);
    setVerificationCode('');
    setSendingCode(false);
    setVerifyingCode(false);
    setCodeExpired(false);
    setMfaStatusMessage(null);
    setUseVisibleRecaptcha(false);
    setError(keepError ?? null);
  };

  const beginMfaChallenge = (resolver: MultiFactorResolver) => {
    clearRecaptcha();
    setMfaResolver(resolver);
    setSelectedHintIndex(0);
    setVerificationId(null);
    setVerificationCode('');
    setCodeExpired(false);
    setMfaStatusMessage(null);
    setError(null);
    setNotice(null);
  };

  const selectedHint: MultiFactorInfo | null =
    mfaResolver && mfaResolver.hints.length > 0
      ? mfaResolver.hints[selectedHintIndex] ?? mfaResolver.hints[0]
      : null;

  const selectedFactorKind = selectedHint ? getEnrolledFactorKind(selectedHint) : null;

  const handleSelectFactor = (index: number) => {
    if (sendingCode || verifyingCode) return;
    clearRecaptcha();
    setSelectedHintIndex(index);
    setVerificationId(null);
    setVerificationCode('');
    setCodeExpired(false);
    setMfaStatusMessage(null);
    setError(null);
  };

  const handleEmailAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);

    const trimmedEmail = email.trim();
    if (!EMAIL_PATTERN.test(trimmedEmail)) {
      setError('Please enter a valid email address.');
      return;
    }

    if (authMode === 'signup') {
      if (fullName.trim().length < 2) {
        setError('Please enter your name (at least 2 characters).');
        return;
      }
      if (password.length < 6) {
        setError('Please choose a password with at least 6 characters.');
        return;
      }
      if (password !== confirmPassword) {
        setError('Passwords do not match. Please check and try again.');
        return;
      }
    } else if (!password) {
      setError('Please enter your password to sign in.');
      return;
    }

    setSubmittingEmailAuth(true);
    try {
      if (authMode === 'signup') {
        await signUpWithEmail(trimmedEmail, password, fullName);
        setPassword('');
        setConfirmPassword('');
        setNotice(
          'Your account was created and a verification email has been sent. Please verify your email before accessing the dashboard.'
        );
        setResendCooldown(30);
      } else {
        await signInWithEmail(trimmedEmail, password);
        setPassword('');
      }
    } catch (err) {
      if (isMultiFactorAuthError(err)) {
        beginMfaChallenge(resolveMultiFactorError(err));
      } else {
        setError(formatFirebaseAuthError(err));
      }
    } finally {
      setSubmittingEmailAuth(false);
    }
  };

  const handlePasswordResetSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);

    const trimmedEmail = email.trim();
    if (!EMAIL_PATTERN.test(trimmedEmail)) {
      setError('Please enter the valid email address associated with your account.');
      return;
    }

    setSendingReset(true);
    try {
      await requestPasswordReset(trimmedEmail);
      setNotice(
        `If an account is registered for ${trimmedEmail}, a password reset link has been sent. Please check your inbox and spam folder.`
      );
    } catch (err) {
      setError(formatFirebaseAuthError(err));
    } finally {
      setSendingReset(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setSigningInWithGoogle(true);
    setError(null);
    setNotice(null);
    setMfaStatusMessage(null);
    try {
      await signInWithGoogle();
    } catch (err) {
      if (isMultiFactorAuthError(err)) {
        beginMfaChallenge(resolveMultiFactorError(err));
      } else {
        setError(formatFirebaseAuthError(err));
      }
    } finally {
      setSigningInWithGoogle(false);
    }
  };

  const handleCheckEmailVerification = async () => {
    setCheckingVerification(true);
    setError(null);
    setNotice(null);
    try {
      const verified = await refreshEmailVerification();
      if (!verified) {
        setError(
          'Your email is not verified yet. Please click the verification link in your inbox (and check spam), then try again.'
        );
      }
    } catch (err) {
      setError(formatFirebaseAuthError(err));
    } finally {
      setCheckingVerification(false);
    }
  };

  const handleResendVerificationEmail = async () => {
    if (!user || resendCooldown > 0) return;
    setResendingVerification(true);
    setError(null);
    setNotice(null);
    try {
      await sendVerificationEmailToUser(user);
      setResendCooldown(30);
      setNotice(
        `A fresh verification email was sent to ${user.email || 'your email address'}. Please check your inbox and spam folder.`
      );
    } catch (err) {
      setError(formatFirebaseAuthError(err));
    } finally {
      setResendingVerification(false);
    }
  };

  const handleSignOutUnverified = async () => {
    setSigningOutUnverified(true);
    setError(null);
    setNotice(null);
    try {
      await signOutUser();
    } finally {
      setSigningOutUnverified(false);
    }
  };

  const handleSendSmsCode = async (forceVisibleRecaptcha = useVisibleRecaptcha) => {
    if (!mfaResolver || !selectedHint || selectedFactorKind !== 'phone') return;
    if (!recaptchaMountRef.current) {
      setError('Verification container is not ready. Please try again.');
      return;
    }

    setSendingCode(true);
    setError(null);
    setCodeExpired(false);
    setMfaStatusMessage(null);

    try {
      clearRecaptcha();
      const childHost = document.createElement('div');
      recaptchaMountRef.current.appendChild(childHost);

      const verifier = new RecaptchaVerifier(auth, childHost, {
        size: forceVisibleRecaptcha ? 'normal' : 'invisible',
        'expired-callback': () => {
          setError('Security check expired. Please request a new verification code.');
        },
      });
      recaptchaVerifierRef.current = verifier;

      await verifier.render();

      const nextVerificationId = await sendSmsMfaVerificationCode(
        mfaResolver,
        selectedHint,
        verifier
      );
      setVerificationId(nextVerificationId);
      setVerificationCode('');
      const phoneNumber = (selectedHint as PhoneMultiFactorInfo).phoneNumber;
      setMfaStatusMessage(
        phoneNumber
          ? `A 6-digit SMS verification code was sent to ${phoneNumber}.`
          : 'A 6-digit SMS verification code was sent to your enrolled phone.'
      );
    } catch (err) {
      clearRecaptcha();
      const code = getFirebaseErrorCode(err);
      if (code === 'auth/session-expired' || code === 'auth/user-token-expired') {
        resetMfaFlow(formatFirebaseAuthError(err));
      } else if (
        !forceVisibleRecaptcha &&
        (code === 'auth/captcha-check-failed' || code === 'auth/invalid-app-credential')
      ) {
        setUseVisibleRecaptcha(true);
        setError(
          'Automatic security verification could not complete in this browser frame. Click "Send SMS Code" again to complete the visible security check.'
        );
      } else {
        setError(formatFirebaseAuthError(err));
      }
    } finally {
      setSendingCode(false);
    }
  };

  const handleVerifySecondFactor = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!mfaResolver || !selectedHint || !selectedFactorKind) return;

    const cleanCode = verificationCode.replace(/\s+/g, '');
    if (!/^\d{6}$/.test(cleanCode)) {
      setError('Enter the 6-digit numeric verification code to complete sign-in.');
      return;
    }

    if (selectedFactorKind === 'phone' && !verificationId) {
      setError('Request an SMS verification code first before verifying.');
      return;
    }

    setVerifyingCode(true);
    setError(null);

    try {
      if (selectedFactorKind === 'phone' && verificationId) {
        await completeSmsMfaSignIn(mfaResolver, verificationId, cleanCode);
      } else if (selectedFactorKind === 'totp') {
        await completeTotpMfaSignIn(mfaResolver, selectedHint, cleanCode);
      } else {
        setError('This enrolled second-factor method is not supported in this client.');
        return;
      }

      // Sign-in completed; clear sensitive MFA state and let onAuthStateChanged mount the dashboard
      clearRecaptcha();
      setMfaResolver(null);
      setVerificationId(null);
      setVerificationCode('');
      setUseVisibleRecaptcha(false);
    } catch (err) {
      const code = getFirebaseErrorCode(err);
      if (code === 'auth/code-expired') {
        setCodeExpired(true);
        setVerificationId(null);
        setError(formatFirebaseAuthError(err));
      } else if (code === 'auth/session-expired' || code === 'auth/user-token-expired') {
        resetMfaFlow(formatFirebaseAuthError(err));
      } else {
        setError(formatFirebaseAuthError(err));
      }
    } finally {
      setVerifyingCode(false);
    }
  };

  const busy = submittingEmailAuth || signingInWithGoogle || sendingReset;

  return (
    <div className="min-h-screen zynexa-canvas flex flex-col justify-between px-5 py-8 sm:px-8 lg:px-14">
      <header className="max-w-6xl w-full mx-auto flex items-center justify-between gap-8">
        <div className="flex items-center gap-3 whitespace-nowrap shrink-0">
          <ZynexaLogo size={38} />
          <span className="font-display text-lg font-semibold tracking-wide text-white">ZYNEXA</span>
        </div>
        <div className="text-xs sm:text-sm text-slate-400 whitespace-nowrap shrink-0">
          AI LIFE OS · Your Second Brain
        </div>
      </header>

      <main className="max-w-6xl w-full mx-auto my-auto py-10 lg:py-14 grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-center">
        <div className="lg:col-span-7 space-y-6">
          <p className="text-xs font-medium tracking-[0.22em] text-cyan-300">
            YOUR INTELLIGENCE. YOUR WORLD.
          </p>
          <h1 className="text-4xl sm:text-5xl lg:text-6xl font-semibold tracking-tight text-white leading-[1.08]">
            Your second brain, engineered for clarity and action.
          </h1>
          <p className="text-base sm:text-lg text-slate-300 max-w-2xl leading-relaxed">
            ZYNEXA brings thinking, structured planning, document creation, approval-first task
            execution, and grounded self-improvement into one private, persistent AI workspace.
          </p>

          {/* 1. Email Verification Gate (strictly blocks unverified signed-in users from dashboard) */}
          {emailVerificationRequired && user ? (
            <div className="glass-surface rounded-2xl p-5 sm:p-6 max-w-xl border border-cyan-400/25 space-y-4">
              <div className="flex items-start gap-3">
                <div className="mt-0.5 text-cyan-300 shrink-0">
                  <Mail className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <h2 className="text-base font-semibold text-white">Verify Your Email Address</h2>
                  <p className="text-xs text-slate-300 mt-1 leading-relaxed">
                    Before entering your private ZYNEXA workspace, please verify{' '}
                    <span className="font-medium text-cyan-200 break-all">
                      {user.email || 'your account email'}
                    </span>{' '}
                    using the confirmation link we sent to your inbox.
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={() => void handleCheckEmailVerification()}
                  disabled={checkingVerification || resendingVerification || signingOutUnverified}
                  className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-blue-600 to-cyan-500 hover:from-blue-500 hover:to-cyan-400 text-white text-xs font-semibold transition-all cursor-pointer disabled:opacity-50 whitespace-nowrap"
                >
                  {checkingVerification ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Checking Status...</span>
                    </>
                  ) : (
                    <>
                      <RefreshCw className="w-4 h-4" />
                      <span>I&apos;ve Verified My Email</span>
                    </>
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => void handleResendVerificationEmail()}
                  disabled={
                    resendingVerification ||
                    checkingVerification ||
                    signingOutUnverified ||
                    resendCooldown > 0
                  }
                  className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-slate-900/80 hover:bg-slate-800 border border-slate-700/80 text-xs font-medium text-slate-200 hover:text-white transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap"
                >
                  {resendingVerification ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      <span>Sending...</span>
                    </>
                  ) : resendCooldown > 0 ? (
                    <span>Resend in {resendCooldown}s</span>
                  ) : (
                    <>
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>Resend Verification Email</span>
                    </>
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => void handleSignOutUnverified()}
                  disabled={signingOutUnverified || checkingVerification}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-transparent hover:bg-slate-800/60 border border-slate-800 text-xs font-medium text-slate-400 hover:text-slate-200 transition-colors cursor-pointer whitespace-nowrap"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>{signingOutUnverified ? 'Signing out...' : 'Sign Out'}</span>
                </button>
              </div>
            </div>
          ) : mfaResolver ? (
            /* 2. Multi-Factor Authentication Challenge */
            <div className="glass-surface rounded-2xl p-5 sm:p-6 max-w-xl border border-cyan-400/25 space-y-4">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-start gap-3">
                  <div className="mt-0.5 text-cyan-300 shrink-0">
                    {selectedFactorKind === 'totp' ? (
                      <KeyRound className="w-5 h-5" />
                    ) : (
                      <Smartphone className="w-5 h-5" />
                    )}
                  </div>
                  <div>
                    <h2 className="text-base font-semibold text-white">
                      Second-Factor Verification Required
                    </h2>
                    <p className="text-xs text-slate-400 mt-0.5 leading-relaxed">
                      Your account requires multi-factor authentication before ZYNEXA can sign you
                      in.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => resetMfaFlow()}
                  disabled={sendingCode || verifyingCode}
                  aria-label="Cancel multi-factor verification"
                  className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800/70 transition-colors cursor-pointer disabled:opacity-40"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {mfaResolver.hints.length > 0 && (
                <div className="space-y-1.5">
                  <p className="text-xs font-medium text-slate-300">
                    {mfaResolver.hints.length > 1
                      ? 'Choose an enrolled verification method'
                      : 'Enrolled verification method'}
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {mfaResolver.hints.map((hint, idx) => {
                      const active = idx === selectedHintIndex;
                      return (
                        <button
                          key={hint.uid}
                          type="button"
                          onClick={() => handleSelectFactor(idx)}
                          disabled={sendingCode || verifyingCode}
                          className={`px-3 py-2 rounded-xl text-xs font-medium border transition-colors cursor-pointer ${
                            active
                              ? 'bg-cyan-500/15 border-cyan-400/45 text-cyan-100'
                              : 'bg-slate-900/70 border-slate-800 text-slate-400 hover:text-slate-200'
                          }`}
                        >
                          {formatEnrolledFactorLabel(hint)}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Dedicated DOM mount for Firebase RecaptchaVerifier */}
              <div ref={recaptchaMountRef} className={useVisibleRecaptcha ? 'py-1' : ''} />

              {selectedFactorKind === 'phone' && !verificationId && (
                <div className="space-y-3 pt-1">
                  <p className="text-xs text-slate-300 leading-relaxed">
                    {codeExpired
                      ? 'Your previous SMS code expired. Request a fresh verification code to continue.'
                      : 'Send a one-time SMS verification code to your enrolled phone number to complete sign-in.'}
                  </p>
                  <div className="flex flex-wrap items-center gap-3">
                    <button
                      type="button"
                      onClick={() => void handleSendSmsCode()}
                      disabled={sendingCode}
                      className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-blue-600 to-cyan-500 hover:from-blue-500 hover:to-cyan-400 text-white text-xs font-semibold transition-all cursor-pointer disabled:opacity-50 whitespace-nowrap"
                    >
                      {sendingCode ? (
                        <>
                          <Loader2 className="w-4 h-4 animate-spin" />
                          <span>Sending SMS Code...</span>
                        </>
                      ) : (
                        <>
                          <Smartphone className="w-4 h-4" />
                          <span>{codeExpired ? 'Send New SMS Code' : 'Send SMS Code'}</span>
                        </>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => resetMfaFlow()}
                      disabled={sendingCode}
                      className="px-4 py-2.5 rounded-xl bg-slate-900/80 hover:bg-slate-800 border border-slate-700/80 text-xs font-medium text-slate-300 hover:text-white transition-colors cursor-pointer whitespace-nowrap"
                    >
                      Cancel
                    </button>
                  </div>
                  <button
                    type="button"
                    disabled={sendingCode}
                    onClick={() => {
                      const nextMode = !useVisibleRecaptcha;
                      setUseVisibleRecaptcha(nextMode);
                      clearRecaptcha();
                    }}
                    className="text-[11px] text-slate-400 hover:text-cyan-300 transition-colors cursor-pointer"
                  >
                    {useVisibleRecaptcha
                      ? 'Switch back to automatic security verification'
                      : 'Security check blocked in preview? Use visible reCAPTCHA'}
                  </button>
                </div>
              )}

              {((selectedFactorKind === 'phone' && verificationId) ||
                selectedFactorKind === 'totp') && (
                <form onSubmit={handleVerifySecondFactor} className="space-y-3 pt-1">
                  {mfaStatusMessage && (
                    <p className="text-xs text-cyan-200 leading-relaxed">{mfaStatusMessage}</p>
                  )}
                  {selectedFactorKind === 'totp' && (
                    <p className="text-xs text-slate-300 leading-relaxed">
                      Enter the 6-digit code from your authenticator app to finish signing in.
                    </p>
                  )}

                  <div className="space-y-1.5">
                    <label
                      htmlFor="mfa-code-input"
                      className="block text-xs font-medium text-slate-300"
                    >
                      6-Digit Verification Code
                    </label>
                    <input
                      id="mfa-code-input"
                      type="text"
                      inputMode="numeric"
                      autoComplete="one-time-code"
                      maxLength={6}
                      value={verificationCode}
                      onChange={(e) => {
                        setVerificationCode(e.target.value.replace(/[^\d]/g, '').slice(0, 6));
                        if (error) setError(null);
                      }}
                      disabled={verifyingCode || sendingCode}
                      placeholder="000000"
                      className="w-full rounded-xl bg-[#060B18]/90 border border-slate-700/80 focus:border-cyan-400/60 focus:outline-none focus:ring-2 focus:ring-cyan-500/20 px-4 py-3 text-base font-mono tracking-[0.35em] text-white placeholder:text-slate-600 tabular-nums"
                    />
                  </div>

                  <div className="flex flex-wrap items-center gap-2.5 pt-1">
                    <button
                      type="submit"
                      disabled={verifyingCode || sendingCode || verificationCode.length !== 6}
                      className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-blue-600 to-cyan-500 hover:from-blue-500 hover:to-cyan-400 text-white text-xs font-semibold transition-all cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed whitespace-nowrap"
                    >
                      {verifyingCode ? (
                        <>
                          <Loader2 className="w-4 h-4 animate-spin" />
                          <span>Verifying...</span>
                        </>
                      ) : (
                        <>
                          <ShieldCheck className="w-4 h-4" />
                          <span>Verify & Sign In</span>
                        </>
                      )}
                    </button>

                    {selectedFactorKind === 'phone' && (
                      <button
                        type="button"
                        onClick={() => void handleSendSmsCode()}
                        disabled={sendingCode || verifyingCode}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-slate-900/80 hover:bg-slate-800 border border-slate-700/80 text-xs font-medium text-slate-300 hover:text-white transition-colors cursor-pointer disabled:opacity-45 whitespace-nowrap"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>{sendingCode ? 'Resending...' : 'Resend Code'}</span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => resetMfaFlow()}
                      disabled={verifyingCode || sendingCode}
                      className="px-3.5 py-2.5 rounded-xl bg-transparent hover:bg-slate-800/60 border border-slate-800 text-xs font-medium text-slate-400 hover:text-slate-200 transition-colors cursor-pointer whitespace-nowrap"
                    >
                      Cancel
                    </button>
                  </div>
                </form>
              )}

              {selectedFactorKind === 'unsupported' && selectedHint && (
                <div className="space-y-3 pt-1">
                  <p className="text-xs text-amber-200 leading-relaxed">
                    Your account uses an enrolled factor that is not supported in this web flow.
                    Sign-in cannot proceed without completing second-factor verification.
                  </p>
                  <button
                    type="button"
                    onClick={() => resetMfaFlow()}
                    className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs font-medium text-slate-200 cursor-pointer"
                  >
                    Back to Sign In
                  </button>
                </div>
              )}
            </div>
          ) : authMode === 'reset' ? (
            /* 3. Forgot Password Panel */
            <div className="glass-surface rounded-2xl p-5 sm:p-6 max-w-xl border border-slate-800/80 space-y-4">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <h2 className="text-base font-semibold text-white">Reset Your Password</h2>
                  <p className="text-xs text-slate-400 mt-0.5">
                    Enter your account email and we will send a Firebase password reset link.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => switchAuthMode('login')}
                  disabled={sendingReset}
                  className="inline-flex items-center gap-1 text-xs text-slate-400 hover:text-cyan-300 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>Back to Sign In</span>
                </button>
              </div>

              <form onSubmit={handlePasswordResetSubmit} className="space-y-3.5">
                <div className="space-y-1.5">
                  <label htmlFor="reset-email" className="block text-xs font-medium text-slate-300">
                    Email Address
                  </label>
                  <input
                    id="reset-email"
                    type="email"
                    autoComplete="email"
                    required
                    value={email}
                    onChange={(e) => {
                      setEmail(e.target.value);
                      if (error) setError(null);
                    }}
                    disabled={sendingReset}
                    placeholder="you@example.com"
                    className="w-full rounded-xl bg-[#060B18]/90 border border-slate-700/80 focus:border-cyan-400/60 focus:outline-none focus:ring-2 focus:ring-cyan-500/20 px-4 py-2.5 text-sm text-white placeholder:text-slate-500"
                  />
                </div>

                <button
                  type="submit"
                  disabled={sendingReset}
                  className="w-full inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-gradient-to-r from-blue-600 via-blue-500 to-cyan-500 hover:from-blue-500 hover:to-cyan-400 text-white font-semibold text-sm shadow-lg shadow-blue-950/50 transition-all cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
                >
                  {sendingReset ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Sending Reset Link...</span>
                    </>
                  ) : (
                    <>
                      <Mail className="w-4 h-4" />
                      <span>Send Password Reset Email</span>
                    </>
                  )}
                </button>
              </form>
            </div>
          ) : (
            /* 4. Primary Email/Password + Google Authentication Panel */
            <div className="glass-surface rounded-2xl p-5 sm:p-6 max-w-xl border border-slate-800/80 space-y-4">
              <div className="grid grid-cols-2 p-1 rounded-xl bg-[#060B18]/90 border border-slate-800/80">
                <button
                  type="button"
                  onClick={() => switchAuthMode('login')}
                  disabled={busy}
                  className={`py-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                    authMode === 'login'
                      ? 'bg-gradient-to-r from-blue-600/30 to-cyan-500/20 text-white border border-cyan-400/30'
                      : 'text-slate-400 hover:text-slate-200 border border-transparent'
                  }`}
                >
                  Sign In
                </button>
                <button
                  type="button"
                  onClick={() => switchAuthMode('signup')}
                  disabled={busy}
                  className={`py-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                    authMode === 'signup'
                      ? 'bg-gradient-to-r from-blue-600/30 to-cyan-500/20 text-white border border-cyan-400/30'
                      : 'text-slate-400 hover:text-slate-200 border border-transparent'
                  }`}
                >
                  Create Account
                </button>
              </div>

              <form onSubmit={handleEmailAuthSubmit} className="space-y-3.5" noValidate>
                {authMode === 'signup' && (
                  <div className="space-y-1.5">
                    <label
                      htmlFor="auth-fullname"
                      className="block text-xs font-medium text-slate-300"
                    >
                      Full Name
                    </label>
                    <input
                      id="auth-fullname"
                      type="text"
                      autoComplete="name"
                      required
                      maxLength={120}
                      value={fullName}
                      onChange={(e) => {
                        setFullName(e.target.value);
                        if (error) setError(null);
                      }}
                      disabled={busy}
                      placeholder="Alex Mercer"
                      className="w-full rounded-xl bg-[#060B18]/90 border border-slate-700/80 focus:border-cyan-400/60 focus:outline-none focus:ring-2 focus:ring-cyan-500/20 px-4 py-2.5 text-sm text-white placeholder:text-slate-500"
                    />
                  </div>
                )}

                <div className="space-y-1.5">
                  <label htmlFor="auth-email" className="block text-xs font-medium text-slate-300">
                    Email Address
                  </label>
                  <input
                    id="auth-email"
                    type="email"
                    autoComplete="email"
                    required
                    value={email}
                    onChange={(e) => {
                      setEmail(e.target.value);
                      if (error) setError(null);
                    }}
                    disabled={busy}
                    placeholder="you@example.com"
                    className="w-full rounded-xl bg-[#060B18]/90 border border-slate-700/80 focus:border-cyan-400/60 focus:outline-none focus:ring-2 focus:ring-cyan-500/20 px-4 py-2.5 text-sm text-white placeholder:text-slate-500"
                  />
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <label
                      htmlFor="auth-password"
                      className="block text-xs font-medium text-slate-300"
                    >
                      Password
                    </label>
                    {authMode === 'login' && (
                      <button
                        type="button"
                        onClick={() => switchAuthMode('reset')}
                        disabled={busy}
                        className="text-xs text-cyan-300 hover:text-cyan-200 transition-colors cursor-pointer"
                      >
                        Forgot password?
                      </button>
                    )}
                  </div>
                  <div className="relative">
                    <input
                      id="auth-password"
                      type={showPassword ? 'text' : 'password'}
                      autoComplete={authMode === 'signup' ? 'new-password' : 'current-password'}
                      required
                      value={password}
                      onChange={(e) => {
                        setPassword(e.target.value);
                        if (error) setError(null);
                      }}
                      disabled={busy}
                      placeholder={authMode === 'signup' ? 'At least 6 characters' : '••••••••'}
                      className="w-full rounded-xl bg-[#060B18]/90 border border-slate-700/80 focus:border-cyan-400/60 focus:outline-none focus:ring-2 focus:ring-cyan-500/20 pl-4 pr-11 py-2.5 text-sm text-white placeholder:text-slate-500"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 text-slate-400 hover:text-slate-200 cursor-pointer"
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                {authMode === 'signup' && (
                  <div className="space-y-1.5">
                    <label
                      htmlFor="auth-confirm-password"
                      className="block text-xs font-medium text-slate-300"
                    >
                      Confirm Password
                    </label>
                    <input
                      id="auth-confirm-password"
                      type={showPassword ? 'text' : 'password'}
                      autoComplete="new-password"
                      required
                      value={confirmPassword}
                      onChange={(e) => {
                        setConfirmPassword(e.target.value);
                        if (error) setError(null);
                      }}
                      disabled={busy}
                      placeholder="Re-enter your password"
                      className="w-full rounded-xl bg-[#060B18]/90 border border-slate-700/80 focus:border-cyan-400/60 focus:outline-none focus:ring-2 focus:ring-cyan-500/20 px-4 py-2.5 text-sm text-white placeholder:text-slate-500"
                    />
                  </div>
                )}

                <button
                  type="submit"
                  disabled={busy}
                  className="w-full inline-flex items-center justify-center gap-2.5 px-6 py-3 rounded-xl bg-gradient-to-r from-blue-600 via-blue-500 to-cyan-500 hover:from-blue-500 hover:to-cyan-400 text-white font-semibold text-sm shadow-lg shadow-blue-950/50 transition-all cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
                >
                  {submittingEmailAuth ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>
                        {authMode === 'signup' ? 'Creating Account...' : 'Signing In...'}
                      </span>
                    </>
                  ) : (
                    <>
                      <span>
                        {authMode === 'signup' ? 'Create ZYNEXA Account' : 'Sign In with Email'}
                      </span>
                      <ArrowRight className="w-4 h-4" />
                    </>
                  )}
                </button>
              </form>

              <div className="flex items-center gap-3">
                <div className="h-px flex-1 bg-slate-800/90" />
                <span className="text-[11px] text-slate-500 uppercase tracking-wider">or</span>
                <div className="h-px flex-1 bg-slate-800/90" />
              </div>

              <button
                type="button"
                onClick={() => void handleGoogleSignIn()}
                disabled={busy}
                className="w-full inline-flex items-center justify-center gap-3 px-5 py-3 rounded-xl bg-slate-900/90 hover:bg-slate-800/90 border border-slate-700/80 text-slate-100 font-medium text-sm transition-colors cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
              >
                {signingInWithGoogle ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin text-cyan-300" />
                    <span>Connecting to Google...</span>
                  </>
                ) : (
                  <>
                    <span>Continue with Google</span>
                    <ArrowRight className="w-4 h-4 text-cyan-300" />
                  </>
                )}
              </button>

              <p className="text-[11px] text-slate-400 text-center">
                Private Firestore storage · Accessible only to your verified account
              </p>
            </div>
          )}

          {notice && (
            <div
              role="status"
              className="rounded-xl border border-cyan-400/30 bg-cyan-950/35 px-4 py-3 text-sm text-cyan-100 max-w-xl flex items-start gap-2.5"
            >
              <CheckCircle2 className="w-4 h-4 mt-0.5 shrink-0 text-cyan-300" />
              <span>{notice}</span>
            </div>
          )}

          {error && (
            <div
              role="alert"
              className="rounded-xl border border-rose-400/30 bg-rose-950/40 px-4 py-3 text-sm text-rose-200 max-w-xl flex items-start gap-2.5"
            >
              <AlertCircle className="w-4 h-4 mt-0.5 shrink-0 text-rose-300" />
              <span>{error}</span>
            </div>
          )}
        </div>

        <div className="lg:col-span-5">
          <div className="glass-surface rounded-2xl p-6 sm:p-7 divide-y divide-slate-800/80">
            <div className="pb-4">
              <h2 className="text-base font-semibold text-white">Five Core Modules</h2>
              <p className="text-xs text-slate-400 mt-1">
                Focused personal operating system with zero distractions
              </p>
            </div>
            {CORE_PILLARS.map((pillar) => {
              const Icon = pillar.icon;
              return (
                <div key={pillar.name} className="py-3.5 flex items-start gap-3.5">
                  <div className={`mt-0.5 shrink-0 ${pillar.accent}`}>
                    <Icon className="w-5 h-5" />
                  </div>
                  <div className="min-w-0">
                    <h3 className="text-sm font-semibold text-slate-100 tracking-wide">
                      {pillar.name}
                    </h3>
                    <p className="text-xs text-slate-400 leading-relaxed mt-0.5">
                      {pillar.description}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </main>

      <footer className="max-w-6xl w-full mx-auto flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-slate-500 pt-4 border-t border-slate-800/60">
        <span>ZYNEXA – AI LIFE OS</span>
        <span>YOUR INTELLIGENCE. YOUR WORLD. · YOUR SECOND BRAIN.</span>
      </footer>
    </div>
  );
};
