import React, { useState } from 'react';
import { ArrowRight, KeyRound, Mail, RefreshCw, ShieldCheck, UserPlus } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { CHARACTER_AVATARS, type AvatarId } from '../shared/types';
import { PixelAvatar } from './PixelAvatar';

type AuthMode = 'login' | 'signup' | 'forgot';

export function AuthScreen({ pendingRoomCode }: { pendingRoomCode?: string | null }) {
  const {
    user,
    emailVerified,
    signInWithGoogle,
    signUpWithEmail,
    signInWithEmail,
    sendResetPassword,
    resendVerification,
    reloadUser,
    logout,
  } = useAuth();

  const [mode, setMode] = useState<AuthMode>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [username, setUsername] = useState('');
  const [avatarId, setAvatarId] = useState<AvatarId>('fox');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const mapAuthError = (err: unknown): string => {
    const code = (err as { code?: string })?.code || '';
    if (code === 'auth/operation-not-allowed') {
      return 'Email/Password sign-in is not yet enabled in Firebase Console (Authentication → Sign-in method → Email/Password). Use "Continue with Google" below for instant access!';
    }
    if (code === 'auth/invalid-credential' || code === 'auth/wrong-password' || code === 'auth/user-not-found') {
      return 'Incorrect email or password. Try again or reset your password.';
    }
    if (code === 'auth/email-already-in-use') {
      return 'An account with that email already exists. Switch to Sign In.';
    }
    if (code === 'auth/weak-password') {
      return 'Use a password of at least 6 characters.';
    }
    if (code === 'auth/popup-closed-by-user') {
      return 'Sign-in popup was closed before completing.';
    }
    return err instanceof Error ? err.message : 'Authentication failed.';
  };

  const handleGoogle = async () => {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await signInWithGoogle();
    } catch (err) {
      setError(mapAuthError(err));
    } finally {
      setBusy(false);
    }
  };

  const handleEmailSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      if (mode === 'login') {
        await signInWithEmail(email, password);
      } else if (mode === 'signup') {
        if (username.trim().length < 2) {
          throw new Error('Choose a player username (at least 2 characters).');
        }
        await signUpWithEmail(email, password, username, avatarId);
        setNotice('Verification link sent to your email! Verify your inbox, then click Continue.');
      } else {
        await sendResetPassword(email);
        setNotice('Password reset link sent! Check your inbox.');
      }
    } catch (err) {
      setError(mapAuthError(err));
    } finally {
      setBusy(false);
    }
  };

  // Email verification gate for unverified email/password signups
  if (user && !emailVerified) {
    return (
      <div className="min-h-screen bg-[#FFFBF2] flex items-center justify-center p-4 sm:p-8">
        <div className="arcade-card rounded-3xl max-w-md w-full p-6 sm:p-8 space-y-5 text-center">
          <div className="w-14 h-14 mx-auto rounded-2xl bg-[#FFB800]/20 border-2 border-[#292524] flex items-center justify-center">
            <Mail className="w-7 h-7 text-[#1C1917]" />
          </div>
          <div className="space-y-2">
            <h1 className="font-pixel text-3xl font-bold text-[#1C1917]">Verify Your Email</h1>
            <p className="text-sm text-stone-600">
              We sent a verification link to <span className="font-semibold text-[#1C1917]">{user.email}</span>. Open
              the link in your email to unlock multiplayer rooms.
            </p>
          </div>

          {error && <p className="text-sm text-[#FF5A5F] font-medium bg-[#FF5A5F]/10 rounded-xl p-3">{error}</p>}
          {notice && <p className="text-sm text-emerald-700 font-medium bg-emerald-50 rounded-xl p-3">{notice}</p>}

          <div className="space-y-2.5">
            <button
              type="button"
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                setError(null);
                try {
                  await reloadUser();
                } catch (err) {
                  setError(mapAuthError(err));
                } finally {
                  setBusy(false);
                }
              }}
              className="arcade-btn w-full bg-[#10B981] text-white font-semibold py-2.5 px-4 rounded-xl flex items-center justify-center gap-2 cursor-pointer"
            >
              <RefreshCw className="w-4 h-4" />
              I&apos;ve Verified — Continue
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                setError(null);
                try {
                  await resendVerification();
                  setNotice('Verification email resent!');
                } catch (err) {
                  setError(mapAuthError(err));
                } finally {
                  setBusy(false);
                }
              }}
              className="w-full py-2.5 px-4 rounded-xl border border-stone-300 text-sm font-semibold text-stone-700 hover:bg-stone-100 transition-colors cursor-pointer"
            >
              Resend Verification Email
            </button>
            <button
              type="button"
              onClick={() => void logout()}
              className="w-full py-2 text-xs font-medium text-stone-500 hover:text-[#1C1917] cursor-pointer"
            >
              Use a different account
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#FFFBF2] flex flex-col justify-center py-8 px-4 sm:px-6 lg:px-8">
      <div className="max-w-5xl w-full mx-auto grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
        {/* Left: Arcade Brand & Character Cast */}
        <div className="lg:col-span-6 space-y-6">
          <div className="space-y-3">
            <p className="text-xs font-semibold tracking-wide text-[#FF5A5F]">
              PIXEL PARTY EDITION · REAL-TIME MULTIPLAYER
            </p>
            <h1 className="font-pixel text-5xl sm:text-6xl font-bold tracking-tight text-[#1C1917] leading-none">
              GRIDBINGO
            </h1>
            <p className="text-lg font-medium text-stone-700 max-w-md">
              Your Grid. Your Strategy. Your Game.
            </p>
            <p className="text-sm text-stone-600 max-w-md leading-relaxed">
              Pick a custom word with friends, hand-craft your own secret number board, call out numbers turn by turn,
              and race to strike every letter.
            </p>
          </div>

          {pendingRoomCode && (
            <div className="arcade-card-soft rounded-2xl p-4 bg-[#FFB800]/15 border-[#FFB800]">
              <p className="text-sm font-semibold text-[#1C1917]">
                Invited to room <span className="font-pixel text-lg text-[#FF5A5F] ml-1">{pendingRoomCode}</span>
              </p>
              <p className="text-xs text-stone-600 mt-0.5">Sign in below to jump straight into the lobby.</p>
            </div>
          )}

          <div className="grid grid-cols-3 sm:grid-cols-6 lg:grid-cols-3 gap-3 max-w-md">
            {CHARACTER_AVATARS.map((char) => (
              <div
                key={char.id}
                className="arcade-card-soft rounded-2xl p-2 flex flex-col items-center text-center gap-1.5"
              >
                <PixelAvatar avatarId={char.id} size="lg" />
                <span className="font-pixel text-xs font-bold text-[#1C1917] leading-tight">{char.name}</span>
              </div>
            ))}
          </div>
        </div>

        {/* Right: Auth Card */}
        <div className="lg:col-span-6">
          <div className="arcade-card rounded-3xl p-6 sm:p-8 space-y-5">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-pixel text-2xl font-bold text-[#1C1917]">
                {mode === 'login' ? 'Player Sign In' : mode === 'signup' ? 'Create Player Card' : 'Reset Password'}
              </h2>
              <div className="flex items-center gap-1 p-1 bg-[#FAF5E8] rounded-xl border border-[#E7DFC8]">
                <button
                  type="button"
                  onClick={() => {
                    setMode('login');
                    setError(null);
                    setNotice(null);
                  }}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                    mode === 'login' ? 'bg-white text-[#1C1917] shadow-sm' : 'text-stone-600 hover:text-[#1C1917]'
                  }`}
                >
                  Sign In
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMode('signup');
                    setError(null);
                    setNotice(null);
                  }}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                    mode === 'signup' ? 'bg-white text-[#1C1917] shadow-sm' : 'text-stone-600 hover:text-[#1C1917]'
                  }`}
                >
                  Sign Up
                </button>
              </div>
            </div>

            <button
              type="button"
              disabled={busy}
              onClick={handleGoogle}
              className="arcade-btn w-full bg-[#FFB800] text-[#1C1917] font-bold py-3 px-4 rounded-xl flex items-center justify-center gap-2.5 text-sm cursor-pointer disabled:opacity-60"
            >
              <ShieldCheck className="w-4 h-4" />
              Continue with Google
            </button>

            <div className="flex items-center gap-3 text-xs text-stone-400">
              <span className="h-px flex-1 bg-stone-200" />
              <span>or use email</span>
              <span className="h-px flex-1 bg-stone-200" />
            </div>

            {error && <p className="text-xs sm:text-sm text-[#FF5A5F] font-medium bg-[#FF5A5F]/10 rounded-xl p-3">{error}</p>}
            {notice && <p className="text-xs sm:text-sm text-emerald-700 font-medium bg-emerald-50 rounded-xl p-3">{notice}</p>}

            <form onSubmit={handleEmailSubmit} className="space-y-4">
              {mode === 'signup' && (
                <>
                  <div>
                    <label className="block text-xs font-semibold text-stone-700 mb-1.5">Player Username</label>
                    <input
                      type="text"
                      required
                      minLength={2}
                      maxLength={24}
                      value={username}
                      onChange={(e) => setUsername(e.target.value)}
                      placeholder="PixelKing99"
                      className="w-full px-3.5 py-2.5 rounded-xl border-2 border-[#E7DFC8] focus:border-[#292524] outline-none text-sm bg-[#FFFBF2]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-stone-700 mb-1.5">Choose Character</label>
                    <div className="grid grid-cols-6 gap-2">
                      {CHARACTER_AVATARS.map((char) => (
                        <button
                          key={char.id}
                          type="button"
                          onClick={() => setAvatarId(char.id)}
                          className={`p-1 rounded-xl border-2 transition-transform cursor-pointer ${
                            avatarId === char.id
                              ? 'border-[#FF5A5F] bg-[#FF5A5F]/10 scale-105'
                              : 'border-transparent hover:border-stone-300'
                          }`}
                          title={char.name}
                        >
                          <PixelAvatar avatarId={char.id} size="sm" className="w-full h-auto aspect-square" />
                        </button>
                      ))}
                    </div>
                  </div>
                </>
              )}

              <div>
                <label className="block text-xs font-semibold text-stone-700 mb-1.5">Email Address</label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="player@example.com"
                  className="w-full px-3.5 py-2.5 rounded-xl border-2 border-[#E7DFC8] focus:border-[#292524] outline-none text-sm bg-[#FFFBF2]"
                />
              </div>

              {mode !== 'forgot' && (
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="text-xs font-semibold text-stone-700">Password</label>
                    {mode === 'login' && (
                      <button
                        type="button"
                        onClick={() => {
                          setMode('forgot');
                          setError(null);
                          setNotice(null);
                        }}
                        className="text-xs font-semibold text-[#FF5A5F] hover:underline cursor-pointer"
                      >
                        Forgot password?
                      </button>
                    )}
                  </div>
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full px-3.5 py-2.5 rounded-xl border-2 border-[#E7DFC8] focus:border-[#292524] outline-none text-sm bg-[#FFFBF2]"
                  />
                </div>
              )}

              <button
                type="submit"
                disabled={busy}
                className="arcade-btn w-full bg-[#FF5A5F] text-white font-bold py-3 px-4 rounded-xl flex items-center justify-center gap-2 text-sm cursor-pointer disabled:opacity-60"
              >
                {mode === 'login' && <ArrowRight className="w-4 h-4" />}
                {mode === 'signup' && <UserPlus className="w-4 h-4" />}
                {mode === 'forgot' && <KeyRound className="w-4 h-4" />}
                {mode === 'login' ? 'Sign In' : mode === 'signup' ? 'Create Account' : 'Send Reset Link'}
              </button>

              {mode === 'forgot' && (
                <button
                  type="button"
                  onClick={() => {
                    setMode('login');
                    setError(null);
                    setNotice(null);
                  }}
                  className="w-full text-xs font-semibold text-stone-600 hover:text-[#1C1917] cursor-pointer"
                >
                  Back to Sign In
                </button>
              )}
            </form>
          </div>
        </div>
      </div>
    </div>
  );
}
