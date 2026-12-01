import { Session, User } from '@supabase/supabase-js';
import * as Linking from 'expo-linking';
import {
  createContext,
  PropsWithChildren,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';

import {
  establishRecoverySessionFromUrl,
  isPasswordRecoveryUrl,
} from '../lib/auth-recovery';
import { fetchProfile } from '../lib/profiles';
import { unregisterPushToken } from '../lib/push-notifications';
import { supabase } from '../lib/supabase';
import type { MechanicType, Profile, UserRole, VehicleType } from '../lib/types';

export type { UserRole };
export type SignUpRole = Exclude<UserRole, 'admin'>;
export type RecoveryStatus = 'idle' | 'verifying' | 'ready' | 'error';

type AuthContextValue = {
  session: Session | null;
  user: User | null;
  profile: Profile | null;
  role: UserRole | null;
  isLoading: boolean;
  isPasswordRecovery: boolean;
  recoveryStatus: RecoveryStatus;
  recoveryError: string | null;
  processRecoveryUrl: (url: string) => Promise<boolean>;
  clearRecoveryState: () => void;
  refreshProfile: () => Promise<void>;
  signIn: (email: string, password: string) => Promise<{ error: string | null }>;
  signUp: (input: {
    email: string;
    password: string;
    firstName: string;
    lastName: string;
    phone: string;
    role: SignUpRole;
    vehicleType: VehicleType | null;
    businessName: string | null;
    cnicNumber: string | null;
    yearsExperience: number | null;
    mechanicType: MechanicType | null;
  }) => Promise<{ error: string | null; needsEmailConfirmation: boolean }>;
  signOut: () => Promise<{ error: string | null }>;
};

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function roleHome(role: UserRole | null): string {
  if (role === 'mechanic') return '/(mechanic)/(tabs)';
  if (role === 'admin') return '/(admin)/(tabs)/users';
  if (role === 'customer') return '/(customer)/(tabs)';
  return '/(customer)/(tabs)';
}

export function AuthProvider({ children }: PropsWithChildren) {
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isPasswordRecovery, setIsPasswordRecovery] = useState(false);
  const [recoveryStatus, setRecoveryStatus] = useState<RecoveryStatus>('idle');
  const [recoveryError, setRecoveryError] = useState<string | null>(null);
  const lastProcessedUrlRef = useRef<string | null>(null);

  const clearRecoveryState = useCallback(() => {
    setIsPasswordRecovery(false);
    setRecoveryStatus('idle');
    setRecoveryError(null);
  }, []);

  const processRecoveryUrl = useCallback(async (url: string): Promise<boolean> => {
    if (!url || !isPasswordRecoveryUrl(url)) {
      return false;
    }

    if (lastProcessedUrlRef.current === url) {
      return true;
    }
    lastProcessedUrlRef.current = url;

    setRecoveryStatus('verifying');
    setRecoveryError(null);

    const result = await establishRecoverySessionFromUrl(url);
    if (result.status === 'ready') {
      setIsPasswordRecovery(true);
      setRecoveryStatus('ready');
      setRecoveryError(null);
      return true;
    }

    if (result.status === 'error') {
      setIsPasswordRecovery(false);
      setRecoveryStatus('error');
      setRecoveryError(
        result.error || 'This password reset link is invalid or has expired. Please request a new one.'
      );
      return true;
    }

    return false;
  }, []);

  const loadProfile = useCallback(async (userId: string | undefined) => {
    if (!userId) {
      setProfile(null);
      return;
    }
    try {
      const { profile: next } = await fetchProfile(userId);
      setProfile(next);
    } catch (err) {
      console.warn('Failed to fetch profile:', err);
      setProfile(null);
    }
  }, []);

  const refreshProfile = useCallback(async () => {
    await loadProfile(session?.user?.id);
  }, [loadProfile, session?.user?.id]);

  useEffect(() => {
    let isMounted = true;

    async function initAuth() {
      try {
        const initialUrl = await Linking.getInitialURL().catch(() => null);
        if (isMounted && initialUrl && isPasswordRecoveryUrl(initialUrl)) {
          await processRecoveryUrl(initialUrl);
        }

        const { data } = await supabase.auth.getSession();
        if (!isMounted) return;
        setSession(data?.session ?? null);
        await loadProfile(data?.session?.user?.id);
      } catch (err) {
        console.warn('Could not restore auth session:', err);
        if (isMounted) {
          setSession(null);
        }
      } finally {
        if (isMounted) setIsLoading(false);
      }
    }

    initAuth();

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, nextSession) => {
      if (event === 'PASSWORD_RECOVERY') {
        setIsPasswordRecovery(true);
        setRecoveryStatus('ready');
        setRecoveryError(null);
      } else if (event === 'SIGNED_OUT') {
        setIsPasswordRecovery(false);
      }

      setSession(nextSession);
      loadProfile(nextSession?.user?.id).finally(() => {
        if (isMounted) setIsLoading(false);
      });
    });

    const linkingSubscription = Linking.addEventListener('url', ({ url }) => {
      if (url && isPasswordRecoveryUrl(url)) {
        processRecoveryUrl(url).catch((err) => {
          console.warn('Failed to process recovery link:', err);
        });
      }
    });

    return () => {
      isMounted = false;
      subscription.unsubscribe();
      linkingSubscription.remove();
    };
  }, [loadProfile, processRecoveryUrl]);

  const value = useMemo<AuthContextValue>(() => {
    const user = session?.user ?? null;
    const role = profile?.role ?? null;

    return {
      session,
      user,
      profile,
      role,
      isLoading,
      isPasswordRecovery,
      recoveryStatus,
      recoveryError,
      processRecoveryUrl,
      clearRecoveryState,
      refreshProfile,
      async signIn(email, password) {
        setIsLoading(true);
        clearRecoveryState();
        try {
          const { data, error } = await supabase.auth.signInWithPassword({
            email: email.trim(),
            password,
          });
          if (error) {
            setIsLoading(false);
            return { error: error.message };
          }
          if (data.session) {
            setSession(data.session);
            if (data.session.user?.id) {
              await loadProfile(data.session.user.id);
            }
          }
          setIsLoading(false);
          return { error: null };
        } catch (err: any) {
          setIsLoading(false);
          return { error: err?.message || 'Login failed. Please check network connection.' };
        }
      },
      async signUp({
        email,
        password,
        firstName,
        lastName,
        phone,
        role,
        vehicleType,
        businessName,
        cnicNumber,
        yearsExperience,
        mechanicType,
      }) {
        setIsLoading(true);
        try {
          const { data, error } = await supabase.auth.signUp({
            email: email.trim(),
            password,
            options: {
              data: {
                first_name: firstName.trim(),
                last_name: lastName.trim(),
                full_name: `${firstName.trim()} ${lastName.trim()}`,
                phone: phone.trim(),
                role,
                vehicle_type: vehicleType,
                business_name: businessName,
                cnic_number: cnicNumber,
                years_experience: yearsExperience,
                mechanic_type: mechanicType,
                verification_status: role === 'mechanic' ? 'pending' : undefined,
              },
            },
          });

          if (data.session) {
            setSession(data.session);
            if (data.session.user?.id) {
              await loadProfile(data.session.user.id);
            }
          }
          setIsLoading(false);

          return {
            error: error?.message ?? null,
            needsEmailConfirmation: Boolean(data.user) && !data.session,
          };
        } catch (err: any) {
          setIsLoading(false);
          return {
            error: err?.message || 'Registration failed. Please check network connection.',
            needsEmailConfirmation: false,
          };
        }
      },
      async signOut() {
        try {
          clearRecoveryState();
          if (session?.user?.id) {
            await unregisterPushToken(session.user.id).catch(() => {});
          }
          const { error } = await supabase.auth.signOut();
          setProfile(null);
          return { error: error?.message ?? null };
        } catch (err: any) {
          setProfile(null);
          return { error: err?.message ?? null };
        }
      },
    };
  }, [
    session,
    profile,
    isLoading,
    isPasswordRecovery,
    recoveryStatus,
    recoveryError,
    processRecoveryUrl,
    clearRecoveryState,
    refreshProfile,
    loadProfile,
  ]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within AuthProvider');
  }
  return context;
}
