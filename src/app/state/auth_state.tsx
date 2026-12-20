import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';

import type { PasswordChangeInput, ProfileLoadingStatus, ProfileUpdateInput, RegistrationInput, User } from '../models/auth';
import { ProfileAccountStatusError, ProfileMissingError, ProfileTemporaryError } from '../models/auth';
import { authService } from '../models/auth_service';
import { supabase } from '../../lib/supabase';
import { clearAccountLayoutCache } from './layout_cache';

type AuthStateContextValue = {
  user: User | null;
  isRestoring: boolean;
  sessionPresent: boolean;
  profileStatus: ProfileLoadingStatus;
  profileError: string | null;
  pendingLoginNotice: boolean;
  rejectedLoginNotice: boolean;
  retryProfile: () => Promise<void>;
  login: (email: string, password: string) => Promise<User>;
  register: (input: RegistrationInput) => Promise<User>;
  logout: () => Promise<void>;
  updateProfile: (input: ProfileUpdateInput) => Promise<User>;
  changePassword: (input: PasswordChangeInput) => Promise<void>;
};

const AuthStateContext = createContext<AuthStateContextValue | undefined>(undefined);

export function AuthStateProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [isRestoring, setIsRestoring] = useState(true);
  const [sessionPresent, setSessionPresent] = useState(false);
  const [profileStatus, setProfileStatus] = useState<ProfileLoadingStatus>('idle');
  const [profileError, setProfileError] = useState<string | null>(null);
  const [pendingLoginNotice, setPendingLoginNotice] = useState(false);
  const [rejectedLoginNotice, setRejectedLoginNotice] = useState(false);
  const restoreGeneration = useRef(0);
  const restoreInFlight = useRef(false);
  const pendingRestoreReason = useRef<string | null>(null);
  const loginRequest = useRef<Promise<User> | null>(null);

  const restore = useCallback(async (reason: string) => {
    const generation = ++restoreGeneration.current;
    if (restoreInFlight.current) {
      pendingRestoreReason.current = reason;
      if (__DEV__) console.log('[DIAG][auth-state] restore queued; latest event pending', { at: new Date().toISOString(), reason });
      return;
    }

    restoreInFlight.current = true;
    setIsRestoring(true);
    setProfileStatus((current) => current === 'ready' ? current : 'loading');
    setProfileError(null);

    try {
      const result = await authService.restoreSession();
      if (generation !== restoreGeneration.current) return;

      if (result.kind === 'no-session') {
        setSessionPresent(false);
        setUser(null);
        setProfileStatus('idle');
        setProfileError(null);
        setPendingLoginNotice(false);
        setRejectedLoginNotice(false);
      } else if (result.kind === 'authenticated') {
        setSessionPresent(true);
        setUser(result.user);
        setProfileStatus('ready');
        setProfileError(null);
        setPendingLoginNotice(false);
        setRejectedLoginNotice(false);
      } else if (result.kind === 'invalid-session') {
        void authService.logout().catch(() => undefined);
        setSessionPresent(false);
        setUser(null);
        setProfileStatus('idle');
        setProfileError(null);
      } else if (result.kind === 'missing-profile') {
        setSessionPresent(true);
        setUser(null);
        setProfileStatus('missing');
        setProfileError(result.message);
      } else if (result.kind === 'profile-error') {
        setSessionPresent(true);
        setUser(null);
        setProfileStatus('temporary-error');
        setProfileError(result.message);
      } else if (result.kind === 'account-status') {
        setSessionPresent(true);
        setUser(null);
        setProfileStatus(result.status);
        setProfileError(result.message);
        setPendingLoginNotice(result.status === 'pending');
        setRejectedLoginNotice(result.status === 'rejected');
      }

      if (__DEV__) console.log('[DIAG][auth-state] restore applied', { at: new Date().toISOString(), reason, kind: result.kind });
    } catch (caught) {
      if (generation !== restoreGeneration.current) return;
      setSessionPresent(true);
      setProfileStatus('temporary-error');
      setProfileError(caught instanceof Error ? caught.message : 'Profile loading temporarily failed.');
    } finally {
      restoreInFlight.current = false;
      if (generation === restoreGeneration.current) setIsRestoring(false);

      const queuedReason = pendingRestoreReason.current;
      if (queuedReason) {
        pendingRestoreReason.current = null;
        if (__DEV__) console.log('[DIAG][auth-state] queued restore starting', { at: new Date().toISOString(), reason: queuedReason });
        setTimeout(() => void restore(queuedReason), 0);
      }
    }
  }, []);

  useEffect(() => {
    let active = true;
    void restore('startup');

    const subscription = supabase?.auth.onAuthStateChange((event) => {
      if (!active) return;
      if (__DEV__) console.log('[DIAG][auth-state] listener event', { at: new Date().toISOString(), event });

      if (event === 'SIGNED_OUT') {
        restoreGeneration.current += 1;
        restoreInFlight.current = false;
        pendingRestoreReason.current = null;
        setSessionPresent(false);
        setUser(null);
        setProfileStatus('idle');
        setProfileError(null);
        setPendingLoginNotice(false);
        setRejectedLoginNotice(false);
        setIsRestoring(false);
        return;
      }

      if (event === 'SIGNED_IN' || event === 'INITIAL_SESSION' || event === 'TOKEN_REFRESHED') {
        setTimeout(() => { if (active) void restore(event); }, 0);
      }
    }).data.subscription;

    return () => {
      active = false;
      restoreGeneration.current += 1;
      subscription?.unsubscribe();
    };
  }, [restore]);

  const retryProfile = useCallback(async () => {
    await restore('profile-retry');
  }, [restore]);

  const login = (email: string, password: string): Promise<User> => {
    if (loginRequest.current) return loginRequest.current;
    setPendingLoginNotice(false);
    setRejectedLoginNotice(false);
    const request = (async () => {
      try {
        const authenticatedUser = await authService.login(email, password);
        setSessionPresent(true);
        setUser(authenticatedUser);
        setProfileStatus('ready');
        setProfileError(null);
        setIsRestoring(false);
        if (__DEV__) console.log('[DIAG][auth-state] login accepted', { at: new Date().toISOString(), userId: authenticatedUser.id, role: authenticatedUser.role });
        return authenticatedUser;
      } catch (caught) {
        if (caught instanceof ProfileAccountStatusError) {
          setSessionPresent(true);
          setUser(null);
          setProfileStatus(caught.status);
          setProfileError(caught.message);
          setIsRestoring(false);
          setPendingLoginNotice(caught.status === 'pending');
          setRejectedLoginNotice(caught.status === 'rejected');
        } else if (caught instanceof ProfileMissingError) {
          setSessionPresent(true);
          setUser(null);
          setProfileStatus('missing');
          setProfileError(caught.message);
          setIsRestoring(false);
        } else if (caught instanceof ProfileTemporaryError) {
          setSessionPresent(true);
          setUser(null);
          setProfileStatus('temporary-error');
          setProfileError(caught.message);
          setIsRestoring(false);
        }
        throw caught;
      } finally {
        loginRequest.current = null;
      }
    })();
    loginRequest.current = request;
    return request;
  };

  const register = async (input: RegistrationInput) => {
    setPendingLoginNotice(false);
    setRejectedLoginNotice(false);
    setProfileError(null);
    const registeredUser = await authService.register(input);
    setSessionPresent(false);
    setUser(null);
    setProfileStatus('pending');
    setPendingLoginNotice(true);
    setIsRestoring(false);
    return registeredUser;
  };

  const logout = async () => {
    restoreGeneration.current += 1;
    setPendingLoginNotice(false);
    setRejectedLoginNotice(false);
    if (__DEV__) console.log('[DIAG][auth-state] explicit logout called', { at: new Date().toISOString() });
    await authService.logout();
    if (user) await clearAccountLayoutCache(`${user.role}:${user.id}`);
    setSessionPresent(false);
    setUser(null);
    setProfileStatus('idle');
    setProfileError(null);
  };

  const updateProfile = async (input: ProfileUpdateInput) => {
    if (!user) throw new Error('You must be logged in to update your profile.');
    const updatedUser = await authService.updateProfile(user.id, input);
    setUser(updatedUser);
    setProfileStatus('ready');
    setProfileError(null);
    return updatedUser;
  };

  const changePassword = async (input: PasswordChangeInput) => {
    if (!user) throw new Error('You must be logged in to change your password.');
    await authService.changePassword(user.id, input);
  };

  const value = useMemo(() => ({ user, isRestoring, sessionPresent, profileStatus, profileError, pendingLoginNotice, rejectedLoginNotice, retryProfile, login, register, logout, updateProfile, changePassword }), [user, isRestoring, sessionPresent, profileStatus, profileError, pendingLoginNotice, rejectedLoginNotice, retryProfile]);
  return <AuthStateContext.Provider value={value}>{children}</AuthStateContext.Provider>;
}

function normalizeEmail(email: string) { return email.trim().toLowerCase(); }

export function useAuthState(): AuthStateContextValue {
  const context = useContext(AuthStateContext);
  if (!context) throw new Error('useAuthState must be used within AuthStateProvider');
  return context;
}
