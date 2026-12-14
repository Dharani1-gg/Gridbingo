import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  createUserWithEmailAndPassword,
  GoogleAuthProvider,
  onAuthStateChanged,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
  type User,
} from 'firebase/auth';
import type { AvatarId, UserProfileRecord } from '../shared/types';
import { auth } from '../lib/firebase';
import { ensureUserProfile, fetchPublicProfile } from '../lib/firestoreService';

interface AuthContextValue {
  user: User | null;
  profile: UserProfileRecord | null;
  authReady: boolean;
  emailVerified: boolean;
  signInWithGoogle: () => Promise<void>;
  signUpWithEmail: (email: string, password: string, username: string, avatarId: AvatarId) => Promise<void>;
  signInWithEmail: (email: string, password: string) => Promise<void>;
  sendResetPassword: (email: string) => Promise<void>;
  resendVerification: () => Promise<void>;
  reloadUser: () => Promise<void>;
  logout: () => Promise<void>;
  refreshProfile: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfileRecord | null>(null);
  const [authReady, setAuthReady] = useState(false);

  const loadProfileForUser = useCallback(
    async (firebaseUser: User | null, preferredUsername?: string, preferredAvatar?: AvatarId) => {
      if (!firebaseUser || !firebaseUser.emailVerified) {
        setProfile(null);
        return;
      }
      try {
        const p = await ensureUserProfile(firebaseUser, preferredUsername, preferredAvatar);
        setProfile(p);
      } catch (err) {
        console.error('Failed to load user profile:', err);
      }
    },
    []
  );

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);
      if (nextUser && nextUser.emailVerified) {
        await loadProfileForUser(nextUser);
      } else {
        setProfile(null);
      }
      setAuthReady(true);
    });
    return unsub;
  }, [loadProfileForUser]);

  const signInWithGoogle = async () => {
    const provider = new GoogleAuthProvider();
    const cred = await signInWithPopup(auth, provider);
    await loadProfileForUser(cred.user);
  };

  const signUpWithEmail = async (
    email: string,
    password: string,
    username: string,
    avatarId: AvatarId
  ) => {
    const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
    await updateProfile(cred.user, { displayName: username.trim() });
    await sendEmailVerification(cred.user);
    if (cred.user.emailVerified) {
      await loadProfileForUser(cred.user, username, avatarId);
    }
  };

  const signInWithEmail = async (email: string, password: string) => {
    const cred = await signInWithEmailAndPassword(auth, email.trim(), password);
    if (cred.user.emailVerified) {
      await loadProfileForUser(cred.user);
    }
  };

  const sendResetPassword = async (email: string) => {
    await sendPasswordResetEmail(auth, email.trim());
  };

  const resendVerification = async () => {
    if (auth.currentUser) {
      await sendEmailVerification(auth.currentUser);
    }
  };

  const reloadUser = async () => {
    if (!auth.currentUser) return;
    await auth.currentUser.reload();
    await auth.currentUser.getIdToken(true);
    const refreshed = auth.currentUser;
    setUser(refreshed ? ({ ...refreshed } as User) : null);
    if (refreshed && refreshed.emailVerified) {
      await loadProfileForUser(refreshed);
    }
  };

  const logout = async () => {
    await signOut(auth);
    setProfile(null);
  };

  const refreshProfile = async () => {
    if (!auth.currentUser) return;
    const latest = await fetchPublicProfile(auth.currentUser.uid);
    if (latest) {
      setProfile(latest);
    }
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        profile,
        authReady,
        emailVerified: Boolean(user?.emailVerified),
        signInWithGoogle,
        signUpWithEmail,
        signInWithEmail,
        sendResetPassword,
        resendVerification,
        reloadUser,
        logout,
        refreshProfile,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
