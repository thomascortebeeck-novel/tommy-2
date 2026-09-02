import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import {
  type User,
  onAuthStateChanged,
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signInWithPopup,
  signInWithRedirect,
  getRedirectResult,
  GoogleAuthProvider,
  sendPasswordResetEmail,
  signOut as firebaseSignOut,
} from 'firebase/auth';
import { Capacitor } from '@capacitor/core';
import { auth } from '@/integrations/firebase/client';
import { api } from '@/integrations/api/client';
import { useToast } from '@/hooks/use-toast';
import { pushEvent } from '@/utils/analytics';

interface SignUpData {
  email: string;
  password: string;
  termsAccepted: boolean;
  marketingConsent: boolean;
  referralCode?: string;
}

interface AuthContextType {
  user: User | null;
  session: { user: User } | null;
  loading: boolean;
  signUp: (data: SignUpData) => Promise<{ error: any }>;
  signIn: (email: string, password: string) => Promise<{ error: any }>;
  signInWithGoogle: () => Promise<{ error: any }>;
  resetPassword: (email: string) => Promise<{ error: any }>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};

const googleProvider = new GoogleAuthProvider();
const isNative = Capacitor.isNativePlatform();

// Helper to create a minimal profile for Google OAuth users.
// Fields left empty here are collected later via the Onboarding flow
// (RouteGuard redirects to /app/onboarding if the profile is incomplete).
async function ensureGoogleProfile(user: User) {
  try {
    // Retrieve referral code stored by SignUp before OAuth redirect/popup
    const referralCode = sessionStorage.getItem('kn-referral-code') || undefined;
    if (referralCode) sessionStorage.removeItem('kn-referral-code');

    await api.post('/api/profile/create', {
      first_name: user.displayName?.split(' ')[0] || '',
      last_name: user.displayName?.split(' ').slice(1).join(' ') || '',
      gender: '',
      // terms_accepted stays false until the user explicitly agrees in onboarding
      terms_accepted: false,
      marketing_consent: false,
      referred_by: referralCode,
    });
  } catch {
    // Profile may already exist
  }
}

export const AuthProvider = ({ children }: { children: ReactNode }) => {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const { toast } = useToast();

  useEffect(() => {
    // Handle Google OAuth redirect result (for mobile / Capacitor)
    if (isNative) {
      getRedirectResult(auth).then(async (result) => {
        if (result?.user) {
          await ensureGoogleProfile(result.user);
          pushEvent('login', { method: 'google' });
        }
      }).catch((error) => {
        console.error('Redirect result error:', error);
      });
    }

    const unsubscribe = onAuthStateChanged(auth, async (firebaseUser) => {
      setUser(firebaseUser);
      setLoading(false);

      if (firebaseUser) {
        try {
          await api.post('/api/tokens/grant-free');
        } catch (error) {
          console.error('Error checking free token:', error);
        }
      }
    });

    return () => unsubscribe();
  }, []);

  const signUp = async (data: SignUpData) => {
    try {
      const credential = await createUserWithEmailAndPassword(auth, data.email, data.password);

      // Create a minimal profile with only consent flags. Name, last name,
      // and gender are collected in the /app/onboarding flow afterwards.
      await api.post('/api/profile/create', {
        first_name: '',
        last_name: '',
        gender: '',
        terms_accepted: data.termsAccepted,
        marketing_consent: data.marketingConsent,
        referred_by: data.referralCode || undefined,
      });

      pushEvent('sign_up', { method: 'email' });

      toast({
        title: "Account created!",
        description: "Welcome to KidsNovel!",
      });

      return { error: null };
    } catch (error: any) {
      toast({
        variant: "destructive",
        title: "Sign up failed",
        description: error.message,
      });
      return { error };
    }
  };

  const signIn = async (email: string, password: string) => {
    try {
      await signInWithEmailAndPassword(auth, email, password);
      pushEvent('login', { method: 'email' });
      return { error: null };
    } catch (error: any) {
      toast({
        variant: "destructive",
        title: "Sign in failed",
        description: error.message,
      });
      return { error };
    }
  };

  const signInWithGoogle = async () => {
    try {
      if (isNative) {
        // On mobile: use redirect flow (popups blocked in WebViews)
        await signInWithRedirect(auth, googleProvider);
        // The redirect result is caught in the useEffect above
        return { error: null };
      } else {
        // On web: use popup flow
        const result = await signInWithPopup(auth, googleProvider);
        await ensureGoogleProfile(result.user);
        pushEvent('login', { method: 'google' });
        return { error: null };
      }
    } catch (error: any) {
      toast({
        variant: "destructive",
        title: "Google sign in failed",
        description: error.message,
      });
      return { error };
    }
  };

  const resetPassword = async (email: string) => {
    try {
      await sendPasswordResetEmail(auth, email, {
        url: `${window.location.origin}/auth/password-reset`,
      });

      toast({
        title: "Password reset email sent",
        description: "Please check your email for password reset instructions.",
      });

      return { error: null };
    } catch (error: any) {
      toast({
        variant: "destructive",
        title: "Password reset failed",
        description: error.message,
      });
      return { error };
    }
  };

  const signOut = async () => {
    await firebaseSignOut(auth);
    setUser(null);
  };

  const session = user ? { user } : null;

  const value: AuthContextType = {
    user,
    session,
    loading,
    signUp,
    signIn,
    signInWithGoogle,
    resetPassword,
    signOut,
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};
