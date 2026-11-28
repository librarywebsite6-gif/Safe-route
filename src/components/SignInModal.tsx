import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Laptop,
  Loader2,
  MessageCircle,
  Phone,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  Tablet,
  UserCheck,
  X,
} from 'lucide-react';
import type { AppLang, OtpChannel, UserSession } from '../types';

interface SignInModalProps {
  open: boolean;
  lang?: AppLang;
  defaultOtpChannel?: OtpChannel;
  defaultDevice: 'Phone' | 'Tablet' | 'Laptop';
  onClose: () => void;
  onSignedIn: (user: UserSession, token: string) => void;
}

const PIN_COLORS = ['#146C43', '#C86D18', '#101B39', '#0F766E', '#9A3412'];

const COUNTRY_CODES = [
  { code: '+91', label: 'IN (+91)' },
  { code: '+1', label: 'US (+1)' },
  { code: '+44', label: 'UK (+44)' },
  { code: '+971', label: 'UAE (+971)' },
  { code: '+65', label: 'SG (+65)' },
  { code: '+61', label: 'AU (+61)' },
];

export const SignInModal: React.FC<SignInModalProps> = ({
  open,
  lang = 'en',
  defaultOtpChannel = 'whatsapp',
  defaultDevice,
  onClose,
  onSignedIn,
}) => {
  const isHi = lang === 'hi';
  const [authMode, setAuthMode] = useState<'otp' | 'quick'>('otp');
  const [otpChannel, setOtpChannel] = useState<OtpChannel>(defaultOtpChannel);
  const [deviceType, setDeviceType] = useState<'Phone' | 'Tablet' | 'Laptop'>(defaultDevice);
  const [avatarColor, setAvatarColor] = useState('#146C43');

  // Google OAuth Popup State (preloaded so window.open runs synchronously on click)
  const [googleAuthUrl, setGoogleAuthUrl] = useState<string | null>(null);
  const [googleConfigured, setGoogleConfigured] = useState<boolean | null>(null);
  const [googleRedirectUri, setGoogleRedirectUri] = useState<string>('');
  const [showGoogleSetupInfo, setShowGoogleSetupInfo] = useState(false);
  const [googleBusy, setGoogleBusy] = useState(false);

  // Fast Phone / WhatsApp + OTP State
  const [countryCode, setCountryCode] = useState('+91');
  const [phoneDigits, setPhoneDigits] = useState('');
  const [otpDisplayName, setOtpDisplayName] = useState('');
  const [otpStep, setOtpStep] = useState<'phone' | 'code'>('phone');
  const [otpDigits, setOtpDigits] = useState<string[]>(['', '', '', '', '', '']);
  const [otpDispatchMode, setOtpDispatchMode] = useState<
    'sms' | 'whatsapp' | 'instant_preview' | 'instant_whatsapp_preview' | null
  >(null);
  const [maskedPhone, setMaskedPhone] = useState('');
  const [previewOtpCode, setPreviewOtpCode] = useState<string | null>(null);
  const [autoFillOtpEnabled, setAutoFillOtpEnabled] = useState(true);
  const [resendSeconds, setResendSeconds] = useState(0);
  const [sendingOtp, setSendingOtp] = useState(false);
  const [verifyingOtp, setVerifyingOtp] = useState(false);
  const [verifiedSuccess, setVerifiedSuccess] = useState(false);

  // Quick Profile Fallback State
  const [displayName, setDisplayName] = useState('');
  const [statusNote, setStatusNote] = useState('Walking on a bright road');
  const [submittingQuick, setSubmittingQuick] = useState(false);

  const [error, setError] = useState<string | null>(null);

  const otpInputRefs = useRef<(HTMLInputElement | null)[]>([]);
  const lastVerifiedCodeRef = useRef<string>('');
  const fullPhone = `${countryCode}${phoneDigits.replace(/\D/g, '')}`;

  const fetchGoogleUrl = useCallback(async () => {
    try {
      const origin = encodeURIComponent(window.location.origin);
      const res = await fetch(`/api/auth/google/url?origin=${origin}&device=${deviceType}`);
      if (!res.ok) return;
      const data = (await res.json()) as {
        configured: boolean;
        url?: string;
        redirectUri?: string;
      };
      setGoogleConfigured(Boolean(data.configured));
      setGoogleAuthUrl(data.url || null);
      if (data.redirectUri) setGoogleRedirectUri(data.redirectUri);
    } catch {
      // ignore preload error
    }
  }, [deviceType]);

  // Preload Google OAuth URL when dialog opens so popup opens synchronously with zero lag
  useEffect(() => {
    if (!open) return;
    setError(null);
    setVerifiedSuccess(false);
    setOtpChannel(defaultOtpChannel);
    void fetchGoogleUrl();
  }, [open, defaultOtpChannel, fetchGoogleUrl]);

  // Listen for Google OAuth popup postMessage
  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      const origin = event.origin || '';
      const allowed =
        origin === window.location.origin ||
        origin.endsWith('.run.app') ||
        origin.includes('localhost') ||
        origin.includes('127.0.0.1');
      if (!allowed) return;

      if (event.data?.type === 'SAFEROUTE_GOOGLE_AUTH' && event.data?.user && event.data?.token) {
        setGoogleBusy(false);
        setVerifiedSuccess(true);
        window.setTimeout(() => {
          onSignedIn(event.data.user as UserSession, String(event.data.token));
          onClose();
        }, 220);
      } else if (event.data?.type === 'SAFEROUTE_GOOGLE_ERROR') {
        setGoogleBusy(false);
        setError(event.data.error || 'Google authentication was cancelled.');
      }
    };

    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [onSignedIn, onClose]);

  // Resend countdown timer
  useEffect(() => {
    if (resendSeconds <= 0) return;
    const t = window.setTimeout(() => setResendSeconds((s) => Math.max(0, s - 1)), 1000);
    return () => window.clearTimeout(t);
  }, [resendSeconds]);

  const verifyOtpCode = useCallback(
    async (codeToVerify: string) => {
      const clean = codeToVerify.replace(/\D/g, '');
      if (clean.length !== 6 || verifyingOtp || lastVerifiedCodeRef.current === clean) return;
      lastVerifiedCodeRef.current = clean;
      setVerifyingOtp(true);
      setError(null);

      try {
        const res = await fetch('/api/auth/otp/verify', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Requested-With': 'SafeRoute',
          },
          body: JSON.stringify({
            phone: fullPhone,
            code: clean,
            displayName: otpDisplayName.trim(),
            avatarColor,
            deviceType,
          }),
        });
        const data = await res.json();
        if (!res.ok) {
          lastVerifiedCodeRef.current = '';
          setError(data.error || 'Verification failed. Check the 6-digit code.');
          return;
        }
        setVerifiedSuccess(true);
        window.setTimeout(() => {
          onSignedIn(data.user as UserSession, String(data.token));
          onClose();
        }, 200);
      } catch {
        lastVerifiedCodeRef.current = '';
        setError('Network error while verifying OTP. Please retry.');
      } finally {
        setVerifyingOtp(false);
      }
    },
    [verifyingOtp, fullPhone, otpDisplayName, avatarColor, deviceType, onSignedIn, onClose],
  );

  // Automatic WebOTP API listener for native Android Chrome SMS autofill
  useEffect(() => {
    if (!open || otpStep !== 'code') return;
    if (typeof window === 'undefined' || !('OTPCredential' in window)) return;

    const ac = new AbortController();
    (navigator.credentials as any)
      .get({
        otp: { transport: ['sms'] },
        signal: ac.signal,
      })
      .then((otp: { code?: string } | null) => {
        const code = otp?.code?.replace(/\D/g, '').slice(0, 6);
        if (code && code.length === 6) {
          setOtpDigits(code.split(''));
          void verifyOtpCode(code);
        }
      })
      .catch(() => {
        // Ignore abort / unsupported desktop browser
      });

    return () => ac.abort();
  }, [open, otpStep, verifyOtpCode]);

  // Automatic zero-lag OTP population when instant preview dispatch is active
  useEffect(() => {
    if (!open || otpStep !== 'code' || !previewOtpCode || !autoFillOtpEnabled) return;
    if (previewOtpCode.length !== 6) return;

    const fillTimer = window.setTimeout(() => {
      setOtpDigits(previewOtpCode.split(''));
      void verifyOtpCode(previewOtpCode);
    }, 240);

    return () => window.clearTimeout(fillTimer);
  }, [open, otpStep, previewOtpCode, autoFillOtpEnabled, verifyOtpCode]);

  const handleGoogleSignIn = () => {
    setError(null);
    setShowGoogleSetupInfo(false);

    if (googleConfigured === false || !googleAuthUrl) {
      setShowGoogleSetupInfo(true);
      void fetchGoogleUrl();
      return;
    }

    setGoogleBusy(true);
    const popup = window.open(
      googleAuthUrl,
      'saferoute_google_auth',
      'width=520,height=660,menubar=no,toolbar=no',
    );
    if (!popup) {
      setGoogleBusy(false);
      setError('Pop-up blocked by browser. Allow pop-ups for this site or use Instant Phone OTP below.');
      return;
    }

    // Rotate single-use state URL cleanly for any subsequent attempt
    void fetchGoogleUrl();

    const closedPoll = window.setInterval(() => {
      if (popup.closed) {
        window.clearInterval(closedPoll);
        setGoogleBusy(false);
      }
    }, 400);
  };

  const handleSendOtp = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setError(null);

    const cleanedDigits = phoneDigits.replace(/\D/g, '');
    if (cleanedDigits.length < 7 || cleanedDigits.length > 14) {
      setError(
        isHi
          ? 'सही मोबाइल नंबर लिखें (7 से 14 अंक)।'
          : 'Enter a valid mobile number (7 to 14 digits).',
      );
      return;
    }

    // Zero-lag optimistic transition straight to OTP entry screen
    lastVerifiedCodeRef.current = '';
    setOtpDigits(['', '', '', '', '', '']);
    setPreviewOtpCode(null);
    setOtpStep('code');
    setSendingOtp(true);
    setResendSeconds(20);
    window.setTimeout(() => otpInputRefs.current[0]?.focus(), 30);

    try {
      const res = await fetch('/api/auth/otp/send', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'SafeRoute',
        },
        body: JSON.stringify({ phone: fullPhone, channel: otpChannel }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Could not dispatch verification code.');
        setOtpStep('phone');
        return;
      }
      setOtpDispatchMode(data.deliveryMode);
      setMaskedPhone(data.maskedPhone || fullPhone);
      if (data.previewCode) {
        setPreviewOtpCode(String(data.previewCode));
      }
    } catch {
      setError('Network error while requesting OTP. Please retry.');
      setOtpStep('phone');
    } finally {
      setSendingOtp(false);
    }
  };

  const handleOtpBoxChange = (idx: number, rawVal: string) => {
    const digitsOnly = rawVal.replace(/\D/g, '');
    if (!digitsOnly) {
      const next = [...otpDigits];
      next[idx] = '';
      setOtpDigits(next);
      return;
    }

    // Handle full 6-digit autofill / paste inside a single box
    if (digitsOnly.length > 1) {
      const filled = digitsOnly.slice(0, 6).split('');
      const next = ['', '', '', '', '', ''];
      filled.forEach((d, i) => {
        next[i] = d;
      });
      setOtpDigits(next);
      const focusIdx = Math.min(5, filled.length);
      otpInputRefs.current[focusIdx]?.focus();
      if (filled.length === 6) {
        void verifyOtpCode(next.join(''));
      }
      return;
    }

    const next = [...otpDigits];
    next[idx] = digitsOnly;
    setOtpDigits(next);
    if (idx < 5) {
      otpInputRefs.current[idx + 1]?.focus();
    }

    const joined = next.join('');
    if (joined.length === 6 && !next.includes('')) {
      void verifyOtpCode(joined);
    }
  };

  const handleOtpKeyDown = (idx: number, e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Backspace') {
      if (otpDigits[idx]) {
        const next = [...otpDigits];
        next[idx] = '';
        setOtpDigits(next);
      } else if (idx > 0) {
        const next = [...otpDigits];
        next[idx - 1] = '';
        setOtpDigits(next);
        otpInputRefs.current[idx - 1]?.focus();
      }
    } else if (e.key === 'ArrowLeft' && idx > 0) {
      otpInputRefs.current[idx - 1]?.focus();
    } else if (e.key === 'ArrowRight' && idx < 5) {
      otpInputRefs.current[idx + 1]?.focus();
    }
  };

  const handleOtpPaste = (e: React.ClipboardEvent<HTMLInputElement>) => {
    const pasted = e.clipboardData.getData('text').replace(/\D/g, '').slice(0, 6);
    if (!pasted) return;
    e.preventDefault();
    const next = ['', '', '', '', '', ''];
    pasted.split('').forEach((d, i) => {
      next[i] = d;
    });
    setOtpDigits(next);
    otpInputRefs.current[Math.min(5, pasted.length - 1)]?.focus();
    if (pasted.length === 6) {
      void verifyOtpCode(pasted);
    }
  };

  const handleQuickProfileSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (displayName.trim().length < 2) {
      setError('Please enter your full name (minimum 2 characters).');
      return;
    }

    setSubmittingQuick(true);
    try {
      const res = await fetch('/api/auth/signin', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'SafeRoute',
        },
        body: JSON.stringify({
          displayName: displayName.trim(),
          avatarColor,
          statusNote: statusNote.trim(),
          deviceType,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Unable to register terminal profile.');
        return;
      }
      onSignedIn(data.user as UserSession, String(data.token));
      onClose();
    } catch {
      setError('A network error occurred while saving your profile. Please retry.');
    } finally {
      setSubmittingQuick(false);
    }
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16 }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#0E172C]/55 backdrop-blur-xs p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="signin-modal-title"
          onClick={onClose}
        >
          <motion.div
            initial={{ opacity: 0, y: 16, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 10, scale: 0.97 }}
            transition={{ type: 'spring', stiffness: 360, damping: 28 }}
            className="w-full max-w-md rounded-2xl bg-white border border-[#E2DED3] p-6 shadow-[0_24px_60px_-15px_rgba(16,27,57,0.22)] max-h-[92vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2 id="signin-modal-title" className="font-display text-xl font-semibold text-[#101B39]">
                  {isHi ? 'SafeRoute में साइन इन करें' : 'Sign In to SafeRoute'}
                </h2>
                <p className="text-xs text-[#4A5368] mt-1">
                  {isHi
                    ? 'Google, WhatsApp OTP या फोन OTP से जुड़ें।'
                    : 'Sign in with Google, WhatsApp OTP, or SMS OTP.'}
                </p>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close sign in window"
                className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-xl text-[#6B7280] hover:text-[#101B39] hover:bg-[#EFECE4] transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Verified Instant Feedback */}
            {verifiedSuccess && (
              <div className="mt-4 rounded-xl bg-[#ECF6F0] border border-[#B8DFC9] px-3.5 py-3 flex items-center gap-2.5 text-xs font-semibold text-[#146C43]">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>{isHi ? 'साइन इन पूरा! आपका पिन मैप पर लग रहा है...' : 'Signed in! Putting your pin on the map...'}</span>
              </div>
            )}

            {/* Official Google Sign-In Button */}
            <div className="mt-5">
              <button
                type="button"
                onClick={handleGoogleSignIn}
                disabled={googleBusy}
                className="w-full min-h-[44px] inline-flex items-center justify-center gap-3 px-4 py-2.5 rounded-xl bg-[#F8F7F2] hover:bg-[#EFECE4] border border-[#E2DED3] text-[#101B39] text-sm font-semibold transition-colors cursor-pointer disabled:opacity-60"
              >
                <svg className="w-4 h-4 shrink-0" viewBox="0 0 48 48" aria-hidden="true">
                  <path
                    fill="#EA4335"
                    d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
                  />
                  <path
                    fill="#4285F4"
                    d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
                  />
                  <path
                    fill="#34A853"
                    d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
                  />
                </svg>
                <span>
                  {googleBusy
                    ? isHi
                      ? 'Google खुल रहा है...'
                      : 'Opening Google...'
                    : isHi
                      ? 'Google से साइन इन करें'
                      : 'Sign in with Google'}
                </span>
              </button>

              {showGoogleSetupInfo && (
                <div className="mt-2.5 rounded-xl bg-[#FDF3E7] border border-[#F2D2AC] p-3 text-xs text-[#6B3B0C] space-y-1.5">
                  <p className="font-semibold">Google Sign-In needs Client ID &amp; Secret in Settings</p>
                  <p className="leading-relaxed">
                    Add <code className="font-mono-nums">GOOGLE_CLIENT_ID</code> and{' '}
                    <code className="font-mono-nums">GOOGLE_CLIENT_SECRET</code> in Secrets with this link:
                  </p>
                  <p className="font-mono-nums text-[11px] break-all bg-white/85 rounded-lg px-2 py-1 border border-[#F2D2AC]">
                    {googleRedirectUri || `${window.location.origin}/auth/google/callback`}
                  </p>
                  <p>
                    Or sign in right now using <strong>WhatsApp / Phone OTP</strong> below.
                  </p>
                </div>
              )}
            </div>

            {/* Divider */}
            <div className="my-4 flex items-center gap-3 text-[11px] font-medium text-[#6B7280]">
              <div className="flex-1 h-px bg-[#E2DED3]" />
              <span>{isHi ? 'या WhatsApp / मोबाइल से' : 'Or use WhatsApp, Phone or Name'}</span>
              <div className="flex-1 h-px bg-[#E2DED3]" />
            </div>

            {/* Segmented Tab: WhatsApp/Phone OTP vs Guest Name */}
            <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-[#EFECE4] mb-4">
              <button
                type="button"
                onClick={() => {
                  setAuthMode('otp');
                  setError(null);
                }}
                className={`py-2 px-3 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                  authMode === 'otp' ? 'bg-white text-[#101B39] shadow-xs' : 'text-[#4A5368] hover:text-[#101B39]'
                }`}
              >
                <MessageCircle className="w-3.5 h-3.5 text-[#146C43]" />
                <span>{isHi ? 'WhatsApp / SMS OTP' : 'WhatsApp / Phone OTP'}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setAuthMode('quick');
                  setError(null);
                }}
                className={`py-2 px-3 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                  authMode === 'quick' ? 'bg-white text-[#101B39] shadow-xs' : 'text-[#4A5368] hover:text-[#101B39]'
                }`}
              >
                <UserCheck className="w-3.5 h-3.5 text-[#C86D18]" />
                <span>{isHi ? 'सिर्फ नाम लिखें' : 'Just My Name'}</span>
              </button>
            </div>

            {authMode === 'otp' ? (
              <AnimatePresence mode="wait">
                {otpStep === 'phone' ? (
                  <motion.form
                    key="otp-phone-step"
                    initial={{ opacity: 0, x: -8 }}
                    animate={{ opacity: 1, x: 0 }}
                    exit={{ opacity: 0, x: -8 }}
                    transition={{ duration: 0.14 }}
                    onSubmit={handleSendOtp}
                    className="space-y-4"
                  >
                    {/* Delivery Channel: WhatsApp vs SMS */}
                    <div>
                      <span className="block text-xs font-semibold text-[#101B39] mb-1.5">
                        {isHi ? 'OTP कहाँ मंगाएँ?' : 'Where should we send your OTP?'}
                      </span>
                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          onClick={() => setOtpChannel('whatsapp')}
                          className={`min-h-[42px] px-3 py-2 rounded-xl border text-xs font-semibold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer ${
                            otpChannel === 'whatsapp'
                              ? 'bg-[#146C43] border-[#146C43] text-white shadow-xs'
                              : 'bg-[#F8F7F2] border-[#E2DED3] text-[#101B39] hover:bg-[#EFECE4]'
                          }`}
                        >
                          <MessageCircle className="w-3.5 h-3.5" />
                          <span>WhatsApp</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setOtpChannel('sms')}
                          className={`min-h-[42px] px-3 py-2 rounded-xl border text-xs font-semibold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer ${
                            otpChannel === 'sms'
                              ? 'bg-[#101B39] border-[#101B39] text-white shadow-xs'
                              : 'bg-[#F8F7F2] border-[#E2DED3] text-[#101B39] hover:bg-[#EFECE4]'
                          }`}
                        >
                          <Phone className="w-3.5 h-3.5" />
                          <span>SMS</span>
                        </button>
                      </div>
                    </div>

                    <div>
                      <label htmlFor="sr-phone" className="block text-xs font-semibold text-[#101B39] mb-1.5">
                        {otpChannel === 'whatsapp'
                          ? isHi
                            ? 'WhatsApp मोबाइल नंबर'
                            : 'WhatsApp Mobile Number'
                          : isHi
                            ? 'मोबाइल नंबर'
                            : 'Mobile Number'}
                      </label>
                      <div className="flex items-center gap-2">
                        <select
                          value={countryCode}
                          onChange={(e) => setCountryCode(e.target.value)}
                          aria-label="Country code"
                          className="rounded-xl bg-[#F8F7F2] border border-[#E2DED3] px-2.5 py-2.5 text-xs font-semibold text-[#101B39] focus:outline-none focus:border-[#146C43]"
                        >
                          {COUNTRY_CODES.map((c) => (
                            <option key={c.code} value={c.code}>
                              {c.label}
                            </option>
                          ))}
                        </select>
                        <input
                          id="sr-phone"
                          type="tel"
                          inputMode="tel"
                          autoComplete="tel-national"
                          required
                          value={phoneDigits}
                          onChange={(e) => setPhoneDigits(e.target.value.replace(/[^\d\s-]/g, ''))}
                          placeholder="98765 43210"
                          className="flex-1 min-w-0 rounded-xl bg-[#F8F7F2] border border-[#E2DED3] px-3.5 py-2.5 text-sm font-mono-nums text-[#101B39] placeholder:text-[#9CA3AF] focus:outline-none focus:border-[#146C43]"
                        />
                      </div>
                    </div>

                    <div>
                      <label htmlFor="sr-otp-name" className="block text-xs font-semibold text-[#101B39] mb-1.5">
                        {isHi ? 'आपका नाम (वैकल्पिक)' : 'Your Name (Optional)'}
                      </label>
                      <input
                        id="sr-otp-name"
                        type="text"
                        value={otpDisplayName}
                        onChange={(e) => setOtpDisplayName(e.target.value)}
                        placeholder={isHi ? 'रमेश कुमार' : 'Ramesh Kumar'}
                        className="w-full rounded-xl bg-[#F8F7F2] border border-[#E2DED3] px-3.5 py-2.5 text-sm text-[#101B39] placeholder:text-[#9CA3AF] focus:outline-none focus:border-[#146C43]"
                      />
                    </div>

                    <div className="grid grid-cols-3 gap-2">
                      {(
                        [
                          { id: 'Phone', icon: Smartphone },
                          { id: 'Laptop', icon: Laptop },
                          { id: 'Tablet', icon: Tablet },
                        ] as const
                      ).map(({ id, icon: Icon }) => (
                        <button
                          key={id}
                          type="button"
                          onClick={() => setDeviceType(id)}
                          className={`inline-flex items-center justify-center gap-1.5 py-2 rounded-xl text-xs font-semibold border transition-colors cursor-pointer ${
                            deviceType === id
                              ? 'bg-[#101B39] text-white border-[#101B39]'
                              : 'bg-[#F8F7F2] text-[#4A5368] border-[#E2DED3] hover:bg-[#EFECE4]'
                          }`}
                        >
                          <Icon className="w-3.5 h-3.5" />
                          <span>{id}</span>
                        </button>
                      ))}
                    </div>

                    {error && (
                      <div className="rounded-xl bg-red-50 border border-red-200 px-3.5 py-2.5 text-xs text-red-700">
                        {error}
                      </div>
                    )}

                    <button
                      type="submit"
                      className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-[#146C43] hover:bg-[#0F5333] text-white text-xs font-semibold transition-colors cursor-pointer"
                    >
                      {otpChannel === 'whatsapp' ? (
                        <MessageCircle className="w-4 h-4" />
                      ) : (
                        <Phone className="w-4 h-4" />
                      )}
                      <span>
                        {otpChannel === 'whatsapp'
                          ? isHi
                            ? 'WhatsApp पर OTP भेजें'
                            : 'Send OTP on WhatsApp'
                          : isHi
                            ? 'SMS पर OTP भेजें'
                            : 'Send OTP via SMS'}
                      </span>
                      <ArrowRight className="w-4 h-4" />
                    </button>
                  </motion.form>
                ) : (
                  <motion.div
                    key="otp-code-step"
                    initial={{ opacity: 0, x: 8 }}
                    animate={{ opacity: 1, x: 0 }}
                    exit={{ opacity: 0, x: 8 }}
                    transition={{ duration: 0.14 }}
                    className="space-y-4"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setOtpStep('phone');
                          setError(null);
                        }}
                        className="inline-flex items-center gap-1 text-xs font-semibold text-[#4A5368] hover:text-[#101B39] cursor-pointer"
                      >
                        <ArrowLeft className="w-3.5 h-3.5" />
                        <span>{isHi ? 'नंबर बदलें' : 'Change Number'}</span>
                      </button>
                      <span className="text-xs font-mono-nums text-[#101B39] font-semibold">
                        {otpChannel === 'whatsapp' ? 'WhatsApp · ' : 'SMS · '}
                        {maskedPhone || fullPhone}
                      </span>
                    </div>

                    {/* Instant Automatic OTP Alert when carrier/WhatsApp Business gateway isn't attached */}
                    {(otpDispatchMode === 'instant_preview' ||
                      otpDispatchMode === 'instant_whatsapp_preview') &&
                      previewOtpCode && (
                        <div className="rounded-xl bg-[#ECF6F0] border border-[#B8DFC9] p-3 flex items-center justify-between gap-2">
                          <div className="text-xs">
                            <p className="font-semibold text-[#146C43] flex items-center gap-1.5">
                              {otpDispatchMode === 'instant_whatsapp_preview' && (
                                <MessageCircle className="w-3.5 h-3.5" />
                              )}
                              <span>
                                {otpDispatchMode === 'instant_whatsapp_preview'
                                  ? isHi
                                    ? 'WhatsApp OTP तैयार है'
                                    : 'WhatsApp OTP Ready'
                                  : isHi
                                    ? 'OTP तैयार है'
                                    : 'OTP Ready'}
                              </span>
                            </p>
                            <p className="text-[#4A5368] font-mono-nums">
                              Code: <strong className="text-[#101B39] tracking-widest">{previewOtpCode}</strong>
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              setOtpDigits(previewOtpCode.split(''));
                              void verifyOtpCode(previewOtpCode);
                            }}
                            className="px-3 py-1.5 rounded-lg bg-[#146C43] hover:bg-[#0F5333] text-white text-[11px] font-semibold cursor-pointer shrink-0"
                          >
                            {isHi ? 'भरें और जाँचें' : 'Fill & Check'}
                          </button>
                        </div>
                      )}

                    {/* 6-Digit Zero-Lag OTP Input Grid */}
                    <div>
                      <div className="flex items-center justify-between mb-2">
                        <span className="text-xs font-semibold text-[#101B39]">
                          {isHi ? '6 अंकों का OTP लिखें' : 'Type 6-Digit OTP'}
                        </span>
                        {verifyingOtp && (
                          <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#146C43]">
                            <Loader2 className="w-3 h-3 animate-spin" />
                            <span>{isHi ? 'जाँच रहे हैं...' : 'Checking...'}</span>
                          </span>
                        )}
                      </div>
                      <div className="grid grid-cols-6 gap-2">
                        {otpDigits.map((digit, idx) => (
                          <input
                            key={idx}
                            ref={(el) => {
                              otpInputRefs.current[idx] = el;
                            }}
                            type="text"
                            inputMode="numeric"
                            autoComplete={idx === 0 ? 'one-time-code' : 'off'}
                            maxLength={idx === 0 ? 6 : 1}
                            value={digit}
                            onChange={(e) => handleOtpBoxChange(idx, e.target.value)}
                            onKeyDown={(e) => handleOtpKeyDown(idx, e)}
                            onPaste={handleOtpPaste}
                            aria-label={`OTP digit ${idx + 1}`}
                            className="h-12 w-full rounded-xl bg-[#F8F7F2] border border-[#E2DED3] focus:border-[#146C43] focus:bg-white text-center text-lg font-mono-nums font-bold text-[#101B39] focus:outline-none transition-colors"
                          />
                        ))}
                      </div>
                    </div>

                    <label className="flex items-center gap-2 text-xs text-[#4A5368] cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={autoFillOtpEnabled}
                        onChange={(e) => setAutoFillOtpEnabled(e.target.checked)}
                        className="rounded border-[#E2DED3] text-[#146C43] focus:ring-[#146C43]"
                      />
                      <span>
                        {isHi ? 'OTP अपने-आप भरें और जाँचें' : 'Auto-fill and check OTP automatically'}
                      </span>
                    </label>

                    {error && (
                      <div className="rounded-xl bg-red-50 border border-red-200 px-3.5 py-2.5 text-xs text-red-700">
                        {error}
                      </div>
                    )}

                    <div className="flex items-center justify-between pt-1">
                      <button
                        type="button"
                        disabled={resendSeconds > 0 || sendingOtp}
                        onClick={() => void handleSendOtp()}
                        className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#101B39] hover:text-[#146C43] disabled:text-[#9CA3AF] cursor-pointer"
                      >
                        <RefreshCw className={`w-3.5 h-3.5 ${sendingOtp ? 'animate-spin' : ''}`} />
                        <span>
                          {resendSeconds > 0
                            ? isHi
                              ? `${resendSeconds}s में दोबारा भेजें`
                              : `Send again in ${resendSeconds}s`
                            : isHi
                              ? 'OTP दोबारा भेजें'
                              : 'Send OTP Again'}
                        </span>
                      </button>

                      <button
                        type="button"
                        disabled={otpDigits.join('').length !== 6 || verifyingOtp}
                        onClick={() => void verifyOtpCode(otpDigits.join(''))}
                        className="px-4 py-2 rounded-xl bg-[#101B39] hover:bg-[#091127] disabled:opacity-50 text-white text-xs font-semibold transition-colors cursor-pointer"
                      >
                        {verifyingOtp
                          ? isHi
                            ? 'जाँच रहे हैं...'
                            : 'Checking...'
                          : isHi
                            ? 'OTP जाँचें'
                            : 'Check OTP'}
                      </button>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            ) : (
              <form onSubmit={handleQuickProfileSubmit} className="space-y-4">
                <div>
                  <label htmlFor="sr-name" className="block text-xs font-semibold text-[#101B39] mb-1.5">
                    {isHi ? 'आपका नाम' : 'Your Name'}
                  </label>
                  <input
                    id="sr-name"
                    type="text"
                    required
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    placeholder={isHi ? 'रमेश कुमार' : 'Ramesh Kumar'}
                    className="w-full rounded-xl bg-[#F8F7F2] border border-[#E2DED3] px-3.5 py-2.5 text-sm text-[#101B39] placeholder:text-[#9CA3AF] focus:outline-none focus:border-[#146C43]"
                  />
                </div>

                <div>
                  <label htmlFor="sr-status" className="block text-xs font-semibold text-[#101B39] mb-1.5">
                    {isHi ? 'छोटा नोट (वैकल्पिक)' : 'Short Note (Optional)'}
                  </label>
                  <input
                    id="sr-status"
                    type="text"
                    value={statusNote}
                    onChange={(e) => setStatusNote(e.target.value)}
                    maxLength={80}
                    className="w-full rounded-xl bg-[#F8F7F2] border border-[#E2DED3] px-3.5 py-2.5 text-sm text-[#101B39] placeholder:text-[#9CA3AF] focus:outline-none focus:border-[#146C43]"
                  />
                </div>

                <div>
                  <span className="block text-xs font-semibold text-[#101B39] mb-2">
                    {isHi ? 'पिन का रंग चुनें' : 'Choose Pin Color'}
                  </span>
                  <div className="flex items-center gap-2.5">
                    {PIN_COLORS.map((color) => (
                      <button
                        key={color}
                        type="button"
                        onClick={() => setAvatarColor(color)}
                        aria-label={`Select color ${color}`}
                        style={{ backgroundColor: color }}
                        className={`w-7 h-7 rounded-full transition-transform cursor-pointer ${
                          avatarColor === color
                            ? 'ring-2 ring-[#101B39] ring-offset-2 ring-offset-white scale-110'
                            : 'opacity-80 hover:opacity-100'
                        }`}
                      />
                    ))}
                  </div>
                </div>

                {error && (
                  <div className="rounded-xl bg-red-50 border border-red-200 px-3.5 py-2.5 text-xs text-red-700">
                    {error}
                  </div>
                )}

                <div className="flex items-center justify-end gap-2.5 pt-1">
                  <button
                    type="button"
                    onClick={onClose}
                    className="px-4 py-2 rounded-xl text-xs font-semibold text-[#4A5368] hover:bg-[#EFECE4] cursor-pointer"
                  >
                    {isHi ? 'रद्द करें' : 'Cancel'}
                  </button>
                  <button
                    type="submit"
                    disabled={submittingQuick}
                    className="px-5 py-2.5 rounded-xl bg-[#146C43] hover:bg-[#0F5333] disabled:opacity-60 text-white text-xs font-semibold cursor-pointer"
                  >
                    {submittingQuick
                      ? isHi
                        ? 'सहेज रहे हैं...'
                        : 'Saving...'
                      : isHi
                        ? 'नाम सहेजें'
                        : 'Save Name'}
                  </button>
                </div>
              </form>
            )}

            <div className="flex items-center gap-2 mt-4 pt-3 border-t border-[#EFECE4] text-[11px] text-[#6B7280]">
              <ShieldCheck className="w-4 h-4 text-[#146C43] shrink-0" />
              <span>
                {isHi
                  ? 'आपका फोन नंबर और खाता पूरी तरह निजी व सुरक्षित रहता है।'
                  : 'Your phone number and account stay private and safe.'}
              </span>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
