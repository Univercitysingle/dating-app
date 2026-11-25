import React, { useState, useEffect } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import {
  getAuth,
  signInWithEmailAndPassword,
  signInWithCustomToken,
  createUserWithEmailAndPassword,
  sendEmailVerification,
  signInWithPopup,
  GoogleAuthProvider,
  sendPasswordResetEmail,
  signInWithPhoneNumber,
  RecaptchaVerifier,
} from 'firebase/auth';
import { useAuth } from '../context/AuthContext';
import logger from '../utils/logger';
import Footer from '../components/Footer';

function Login({ initialSignUp = false }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [isSignUp, setIsSignUp] = useState(initialSignUp);
  const [error, setError] = useState('');
  const [successMessage, setSuccessMessage] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [showReset, setShowReset] = useState(false);
  const [verificationMessage, setVerificationMessage] = useState('');
  const [showPhone, setShowPhone] = useState(false);
  const [phone, setPhone] = useState('');
  const [otpSent, setOtpSent] = useState(false);
  const [otp, setOtp] = useState('');
  const [confirmationResult, setConfirmationResult] = useState(null);

  const navigate = useNavigate();
  const location = useLocation();
  const { login } = useAuth();
  const auth = getAuth();

  useEffect(() => {
    const queryParams = new URLSearchParams(location.search);
    if (queryParams.get('email_verified') === 'true') {
      if (!verificationMessage) {
        setVerificationMessage(
          'Your email has been successfully verified. Please log in.'
        );
      }
      window.history.replaceState({}, document.title, location.pathname);
    }
  }, [location, verificationMessage]);

  useEffect(() => {
    setError('');
    setSuccessMessage('');
  }, [showPhone, showReset]);

  const handleFirebaseEmailAuth = async () => {
    // This function now only handles the Firebase logic
    if (isSignUp) {
      const userCredential = await createUserWithEmailAndPassword(
        auth,
        email,
        password
      );
      if (userCredential && userCredential.user) {
        await sendEmailVerification(userCredential.user);
        await auth.signOut();
        setSuccessMessage(
          'Registration successful! A verification email has been sent. Please verify your email and then log in.'
        );
        setIsSignUp(false);
        setEmail('');
        setPassword('');
      }
    } else {
      const userCredential = await signInWithEmailAndPassword(
        auth,
        email,
        password
      );
      if (!userCredential.user.emailVerified) {
        await auth.signOut();
        setError('Please verify your email before logging in.');
        return;
      }
      const token = await userCredential.user.getIdToken();
      await login(token); // This uses the AuthContext login
      navigate('/');
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setIsLoading(true);
    setError('');
    setSuccessMessage('');

    // Superadmin check
    if (email === 'sadmin' && !isSignUp) {
      try {
        const response = await fetch('/api/auth/login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email, password }),
        });
        const data = await response.json();
        logger.info("Superadmin login API response received.", { ok: response.ok, hasToken: Boolean(data.token), hasUser: Boolean(data.user) });
        if (!response.ok) {
          throw new Error(data.error || 'Superadmin login failed');
        }
        // The Worker returns a Firebase custom token, not an ID token.
        // Exchange it through Firebase Auth so subsequent API calls carry a
        // verifiable Firebase ID token and the superadmin custom claims.
        const credential = await signInWithCustomToken(auth, data.token);
        const idToken = await credential.user.getIdToken();
        await login(idToken, data.user);
        navigate('/admin');
      } catch (err) {
        logger.error('Superadmin login error:', err);
        setError(err.message);
      } finally {
        setIsLoading(false);
      }
    } else {
      // Fallback to Firebase for all other users
      try {
        await handleFirebaseEmailAuth();
      } catch (err) {
        logger.error('Firebase auth error:', err);
        if (err.code === 'auth/invalid-credential') {
          setError('Invalid email or password. Please try again.');
        } else {
          setError(
            (err.code ? `${err.code}: ` : '') +
              (err.message || (isSignUp ? 'Sign up failed' : 'Login failed'))
          );
        }
      } finally {
        setIsLoading(false);
      }
    }
  };

  const handleGoogleSSO = async () => {
    setIsLoading(true);
    setError('');
    setSuccessMessage('');
    try {
      const provider = new GoogleAuthProvider();
      const userCredential = await signInWithPopup(auth, provider);
      const token = await userCredential.user.getIdToken();
      await login(token);
      navigate('/');
    } catch (err) {
      logger.error('Google SSO error:', err);
      setError(
        (err.code ? `${err.code}: ` : '') + (err.message || 'SSO login failed')
      );
    } finally {
      setIsLoading(false);
    }
  };

  const handleResetPassword = async () => {
    setIsLoading(true);
    setError('');
    setSuccessMessage('');
    try {
      if (!email) {
        setError('Please enter your email for password reset.');
        setIsLoading(false);
        return;
      }
      await sendPasswordResetEmail(auth, email);
      setSuccessMessage('Password reset email sent! Please check your inbox.');
      setShowReset(false);
    } catch (err) {
      logger.error('Password reset error:', err);
      setError(
        (err.code ? `${err.code}: ` : '') + (err.message || 'Reset failed')
      );
    } finally {
      setIsLoading(false);
    }
  };

  const setupRecaptcha = () => {
    if (!window.recaptchaVerifier) {
      window.recaptchaVerifier = new RecaptchaVerifier(
        'recaptcha-container',
        {
          size: 'invisible',
          callback: () => {},
        },
        auth
      );
    }
    return window.recaptchaVerifier;
  };

  const handleSendOTP = async () => {
    setIsLoading(true);
    setError('');
    setSuccessMessage('');
    try {
      if (!phone) {
        setError('Please enter your phone number.');
        setIsLoading(false);
        return;
      }
      const verifier = setupRecaptcha();
      const confirmation = await signInWithPhoneNumber(auth, phone, verifier);
      setConfirmationResult(confirmation);
      setOtpSent(true);
      setSuccessMessage('OTP sent! Please check your phone.');
    } catch (err) {
      logger.error('Send OTP error:', err);
      setError(
        (err.code ? `${err.code}: ` : '') +
          (err.message || 'Failed to send OTP')
      );
    } finally {
      setIsLoading(false);
    }
  };

  const handleVerifyOTP = async () => {
    setIsLoading(true);
    setError('');
    setSuccessMessage('');
    try {
      if (!otp) {
        setError('Enter the OTP sent to your phone.');
        setIsLoading(false);
        return;
      }
      const userCredential = await confirmationResult.confirm(otp);
      const token = await userCredential.user.getIdToken();
      await login(token);
      navigate('/');
    } catch (err) {
      logger.error('Verify OTP error:', err);
      setError(
        (err.code ? `${err.code}: ` : '') +
          (err.message || 'OTP verification failed')
      );
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="auth-page login-page min-h-screen">
      <main className="login-shell mx-auto flex min-h-screen w-full max-w-7xl flex-col px-4 py-5 sm:px-6 lg:px-10">
        <header className="flex items-center justify-between gap-4">
          <a href="/" className="inline-flex items-center gap-3 text-white no-underline" aria-label="Hart2Hart home">
            <img src="/logo.jpg" alt="" className="h-11 w-11 rounded-xl object-cover" />
            <span className="text-lg font-bold tracking-tight">Hart2Hart</span>
          </a>
          <span className="hidden text-sm text-white/75 sm:block">Real people. Meaningful connections.</span>
        </header>

        <div className="grid flex-1 items-center gap-10 py-10 lg:grid-cols-[minmax(0,1.1fr)_minmax(360px,440px)] lg:gap-20 lg:py-14">
          <section className="login-story mx-auto w-full max-w-xl text-center lg:mx-0 lg:text-left">
            <p className="mb-4 text-xs font-semibold uppercase tracking-[0.22em] text-rose-200">A better way to meet</p>
            <h1 className="text-4xl font-semibold leading-[1.08] tracking-tight text-white sm:text-5xl lg:text-6xl">
              Good connections
              <span className="login-story-accent block">start with a hello.</span>
            </h1>
            <p className="mx-auto mt-5 max-w-lg text-base leading-7 text-white/80 sm:text-lg lg:mx-0">
              Meet people, discover shared interests and let a genuine connection grow at its own pace.
            </p>
            <div className="mt-8 hidden items-center gap-3 text-sm text-white/75 lg:flex">
              <span className="login-story-rule" aria-hidden="true" />
              <span>Take your time. Be yourself. See where it goes.</span>
            </div>
          </section>

          <section className="auth-card login-card mx-auto w-full max-w-md rounded-[28px] p-6 sm:p-8" aria-labelledby="login-title">
            <div className="mb-7">
              <p className="text-xs font-semibold uppercase tracking-[0.18em] text-rose-200">Welcome to Hart2Hart</p>
              <h2 id="login-title" className="mt-2 text-2xl font-semibold tracking-tight text-white sm:text-3xl">
                {showPhone ? 'Sign in with your phone' : showReset ? 'Reset your password' : isSignUp ? 'Create your account' : 'Welcome back'}
              </h2>
              <p className="mt-2 text-sm leading-6 text-white/70">
                {showPhone ? 'We’ll send you a one-time code to verify your number.' : showReset ? 'Enter the email address linked to your account.' : isSignUp ? 'A few details are all you need to get started.' : 'Sign in to pick up where your conversations left off.'}
              </p>
            </div>

            {verificationMessage && <p className="mb-4 rounded-xl border border-emerald-300/30 bg-emerald-400/10 px-4 py-3 text-sm text-emerald-100" role="status" aria-live="polite">{verificationMessage}</p>}
            {successMessage && <p className="mb-4 rounded-xl border border-emerald-300/30 bg-emerald-400/10 px-4 py-3 text-sm text-emerald-100" role="status" aria-live="polite">{successMessage}</p>}
            {error && <p className="mb-4 rounded-xl border border-rose-300/30 bg-rose-400/10 px-4 py-3 text-sm text-rose-100" role="alert">{error}</p>}

            {!showPhone && !showReset && (
              <>
                <form onSubmit={handleSubmit} className="space-y-4">
                  <div>
                    <label htmlFor="email" className="mb-2 block text-sm font-medium text-white/90">Email address</label>
                    <input id="email" type="email" required inputMode="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" autoComplete="email" aria-label="Email Address" className="form-control login-control w-full rounded-xl px-4 py-3 text-white placeholder:text-white/45" />
                  </div>
                  <div>
                    <div className="mb-2 flex items-center justify-between gap-3">
                      <label htmlFor="password" className="block text-sm font-medium text-white/90">Password</label>
                      {!isSignUp && <button type="button" className="text-xs font-medium text-rose-200 hover:text-white" onClick={() => setShowReset(true)} disabled={isLoading}>Forgot password?</button>}
                    </div>
                    <input id="password" type="password" required value={password} onChange={(e) => setPassword(e.target.value)} placeholder={isSignUp ? 'Create a password' : 'Enter your password'} autoComplete={isSignUp ? 'new-password' : 'current-password'} aria-label="Password" className="form-control login-control w-full rounded-xl px-4 py-3 text-white placeholder:text-white/45" />
                  </div>
                  <button type="submit" disabled={isLoading} className="app-primary-button w-full rounded-xl px-4 py-3.5 font-semibold text-white disabled:cursor-wait disabled:opacity-60">
                    {isLoading ? (isSignUp ? 'Creating account…' : 'Signing in…') : (isSignUp ? 'Create account' : 'Sign in')}
                  </button>
                </form>

                {!isSignUp && (
                  <>
                    <div className="login-divider my-5"><span>or continue with</span></div>
                    <button type="button" onClick={handleGoogleSSO} disabled={isLoading} className="login-google-button flex w-full items-center justify-center gap-3 rounded-xl px-4 py-3 font-medium text-white disabled:opacity-60">
                      <svg aria-hidden="true" viewBox="0 0 24 24" className="h-5 w-5" focusable="false"><path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.77h3.57c2.09-1.92 3.27-4.74 3.27-8.1Z"/><path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.65l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.15v2.84A11 11 0 0 0 12 23Z"/><path fill="#FBBC05" d="M5.84 14.11A6.6 6.6 0 0 1 5.5 12c0-.73.13-1.44.34-2.11V7.05H2.15A11 11 0 0 0 1 12c0 1.78.43 3.46 1.15 4.95l3.69-2.84Z"/><path fill="#EA4335" d="M12 5.36c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1a11 11 0 0 0-9.85 6.05l3.69 2.84C6.71 7.29 9.14 5.36 12 5.36Z"/></svg>
                      {isLoading ? 'Connecting…' : 'Continue with Google'}
                    </button>
                  </>
                )}
                <div className="mt-6 text-center text-sm text-white/75">
                  {isSignUp ? 'Already have an account?' : 'New to Hart2Hart?'}{' '}
                  <button type="button" className="login-create-account-link" onClick={() => navigate(isSignUp ? '/login' : '/register')} disabled={isLoading}>
                    {isSignUp ? 'Sign in' : 'Create an account'}
                  </button>
                </div>
                {!isSignUp && <button type="button" className="mt-4 block w-full text-center text-sm text-white/65 hover:text-white" onClick={() => setShowPhone(true)} disabled={isLoading}>Use phone number instead</button>}
              </>
            )}

            {showPhone && (
              <div className="space-y-4">
                {!otpSent ? (
                  <>
                    <label htmlFor="phone" className="block text-sm font-medium text-white/90">Phone number</label>
                    <input id="phone" type="tel" required inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="+1 555 000 0000" autoComplete="tel" aria-label="Phone Number" className="form-control login-control w-full rounded-xl px-4 py-3 text-white placeholder:text-white/45" />
                    <div id="recaptcha-container" />
                    <button type="button" onClick={handleSendOTP} disabled={isLoading} className="app-primary-button w-full rounded-xl px-4 py-3.5 font-semibold text-white">{isLoading ? 'Sending code…' : 'Send verification code'}</button>
                  </>
                ) : (
                  <>
                    <label htmlFor="otp" className="block text-sm font-medium text-white/90">Verification code</label>
                    <input id="otp" type="text" required inputMode="numeric" maxLength={6} value={otp} onChange={(e) => setOtp(e.target.value)} placeholder="Enter 6-digit code" autoComplete="one-time-code" aria-label="One-Time Password" className="form-control login-control w-full rounded-xl px-4 py-3 text-white placeholder:text-white/45" />
                    <button type="button" onClick={handleVerifyOTP} disabled={isLoading} className="app-primary-button w-full rounded-xl px-4 py-3.5 font-semibold text-white">{isLoading ? 'Verifying…' : 'Verify and sign in'}</button>
                  </>
                )}
              </div>
            )}

            {showReset && (
              <div className="space-y-4">
                <label htmlFor="reset_email" className="block text-sm font-medium text-white/90">Email address</label>
                <input id="reset_email" type="email" required inputMode="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" autoComplete="email" aria-label="Email for password reset" className="form-control login-control w-full rounded-xl px-4 py-3 text-white placeholder:text-white/45" />
                <button type="button" onClick={handleResetPassword} disabled={isLoading} className="app-primary-button w-full rounded-xl px-4 py-3.5 font-semibold text-white">{isLoading ? 'Sending email…' : 'Send reset link'}</button>
              </div>
            )}

            {(showPhone || showReset) && <button type="button" className="mt-6 w-full text-center text-sm font-medium text-rose-200 hover:text-white" onClick={() => { setShowPhone(false); setShowReset(false); setOtpSent(false); setOtp(''); setError(''); setSuccessMessage(''); }} disabled={isLoading}>Back to sign in</button>}
            <p className="mt-7 border-t border-white/10 pt-5 text-center text-xs leading-5 text-white/55">By continuing, you agree to use Hart2Hart respectfully and treat other members with care. You must be 18 or older to use this service.</p>
          </section>
        </div>
        <p className="pb-2 text-center text-xs text-white/55">© {new Date().getFullYear()} Hart2Hart. Made for meaningful connections.</p>
      </main>
      <script type="application/ld+json">
        {JSON.stringify({
          "@context": "https://schema.org",
          "@type": "FAQPage",
          "mainEntity": [
            { "@type": "Question", "name": "What is Hart2Hart?", "acceptedAnswer": { "@type": "Answer", "text": "Hart2Hart is an online dating app where adults can discover profiles, show interest, match and communicate." } },
            { "@type": "Question", "name": "How do I start using Hart2Hart?", "acceptedAnswer": { "@type": "Answer", "text": "Create an account, complete your profile and browse the Discover experience to find people you may want to connect with." } },
            { "@type": "Question", "name": "Can I chat with people I connect with?", "acceptedAnswer": { "@type": "Answer", "text": "The app includes conversations for connecting with other members. Video calling is available where supported." } },
            { "@type": "Question", "name": "Is Hart2Hart for adults?", "acceptedAnswer": { "@type": "Answer", "text": "Hart2Hart is intended for adults aged 18 and over." } }
          ]
        })}
      </script>

      <div className="relative z-10 w-full mt-6">
        <Footer />
      </div>
    </div>
  );

}

export default Login;
