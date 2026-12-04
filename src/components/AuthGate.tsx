import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  BrainCircuit,
  CheckSquare,
  FilePenLine,
  KeyRound,
  Loader2,
  RotateCcw,
  ShieldCheck,
  Smartphone,
  TrendingUp,
  X,
} from 'lucide-react';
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
  resolveMultiFactorError,
  sendSmsMfaVerificationCode,
  signInWithGoogle,
  type MultiFactorInfo,
  type MultiFactorResolver,
  type PhoneMultiFactorInfo,
} from '../lib/firebase';
import { ZynexaLogo } from './ZynexaLogo';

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

export const AuthGate: React.FC = () => {
  const [signingIn, setSigningIn] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Firebase MFA state (only populated when Firebase returns auth/multi-factor-auth-required)
  const [mfaResolver, setMfaResolver] = useState<MultiFactorResolver | null>(null);
  const [selectedHintIndex, setSelectedHintIndex] = useState(0);
  const [verificationId, setVerificationId] = useState<string | null>(null);
  const [verificationCode, setVerificationCode] = useState('');
  const [sendingCode, setSendingCode] = useState(false);
  const [verifyingCode, setVerifyingCode] = useState(false);
  const [codeExpired, setCodeExpired] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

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

  const resetMfaFlow = (keepError?: string) => {
    clearRecaptcha();
    setMfaResolver(null);
    setSelectedHintIndex(0);
    setVerificationId(null);
    setVerificationCode('');
    setSendingCode(false);
    setVerifyingCode(false);
    setCodeExpired(false);
    setStatusMessage(null);
    setError(keepError ?? null);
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
    setStatusMessage(null);
    setError(null);
  };

  const handleGoogleSignIn = async () => {
    setSigningIn(true);
    setError(null);
    setStatusMessage(null);
    try {
      await signInWithGoogle();
    } catch (err) {
      if (isMultiFactorAuthError(err)) {
        const resolver = resolveMultiFactorError(err);
        setMfaResolver(resolver);
        setSelectedHintIndex(0);
        setVerificationId(null);
        setVerificationCode('');
        setCodeExpired(false);
        setError(null);
      } else {
        setError(formatFirebaseAuthError(err));
      }
    } finally {
      setSigningIn(false);
    }
  };

  const handleSendSmsCode = async () => {
    if (!mfaResolver || !selectedHint || selectedFactorKind !== 'phone') return;
    if (!recaptchaMountRef.current) {
      setError('Verification container is not ready. Please try again.');
      return;
    }

    setSendingCode(true);
    setError(null);
    setCodeExpired(false);
    setStatusMessage(null);

    try {
      clearRecaptcha();
      const childHost = document.createElement('div');
      recaptchaMountRef.current.appendChild(childHost);

      const verifier = new RecaptchaVerifier(auth, childHost, {
        size: 'invisible',
        'expired-callback': () => {
          setError('Security check expired. Please click Send Verification Code again.');
        },
      });
      recaptchaVerifierRef.current = verifier;

      const nextVerificationId = await sendSmsMfaVerificationCode(
        mfaResolver,
        selectedHint,
        verifier
      );
      setVerificationId(nextVerificationId);
      setVerificationCode('');
      const phoneNumber = (selectedHint as PhoneMultiFactorInfo).phoneNumber;
      setStatusMessage(
        phoneNumber
          ? `A 6-digit SMS verification code was sent to ${phoneNumber}.`
          : 'A 6-digit SMS verification code was sent to your enrolled phone.'
      );
    } catch (err) {
      clearRecaptcha();
      const code = getFirebaseErrorCode(err);
      if (code === 'auth/session-expired' || code === 'auth/user-token-expired') {
        resetMfaFlow(formatFirebaseAuthError(err));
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

      <main className="max-w-6xl w-full mx-auto my-auto py-12 lg:py-16 grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-center">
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

          {!mfaResolver ? (
            <div className="pt-2 flex flex-col sm:flex-row sm:items-center gap-4">
              <button
                type="button"
                onClick={handleGoogleSignIn}
                disabled={signingIn}
                className="inline-flex items-center justify-center gap-3 px-6 py-3.5 rounded-xl bg-gradient-to-r from-blue-600 via-blue-500 to-cyan-500 hover:from-blue-500 hover:to-cyan-400 text-white font-semibold text-sm shadow-lg shadow-blue-950/50 transition-all cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed whitespace-nowrap shrink-0"
              >
                {signingIn ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Connecting to Google...</span>
                  </>
                ) : (
                  <>
                    <span>Continue with Google</span>
                    <ArrowRight className="w-4 h-4" />
                  </>
                )}
              </button>
              <p className="text-xs text-slate-400">
                Private Firestore storage · Your data is accessible only to your verified account
              </p>
            </div>
          ) : (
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
                      Your Google account requires multi-factor authentication before ZYNEXA can
                      sign you in.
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

              {/* Enrolled Factor Selector / Display */}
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
              <div ref={recaptchaMountRef} />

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
                </div>
              )}

              {((selectedFactorKind === 'phone' && verificationId) ||
                selectedFactorKind === 'totp') && (
                <form onSubmit={handleVerifySecondFactor} className="space-y-3 pt-1">
                  {statusMessage && (
                    <p className="text-xs text-cyan-200 leading-relaxed">{statusMessage}</p>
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
                    Your account uses an enrolled factor ({selectedHint.factorId}) that is not
                    supported in this web flow. Sign-in cannot proceed without completing
                    second-factor verification.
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
