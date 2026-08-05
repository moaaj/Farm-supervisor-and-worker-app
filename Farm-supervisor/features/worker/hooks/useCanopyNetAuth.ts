import { useCallback, useEffect, useState } from 'react';

import { canopyNetAPI } from '@/features/worker/services/canopynetService';
import {
  clearCanopyAuth,
  getCanopyTokenSync,
  getCanopyUser,
  hydrateCanopyAuth,
  type CanopyUser,
} from '@/features/worker/services/canopynetAuth';

export interface CanopyNetAuthState {
  authenticated: boolean;
  user: CanopyUser | null;
  loading: boolean;
  submitting: boolean;
  error: string | null;
  signIn: (username: string, password: string) => Promise<boolean>;
  signOut: () => Promise<void>;
}

export function useCanopyNetAuth(): CanopyNetAuthState {
  const [authenticated, setAuthenticated] = useState(false);
  const [user, setUser] = useState<CanopyUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    (async () => {
      await hydrateCanopyAuth();
      if (!active) return;
      setAuthenticated(Boolean(getCanopyTokenSync()));
      setUser(getCanopyUser());
      setLoading(false);
    })();
    return () => {
      active = false;
    };
  }, []);

  const signIn = useCallback(async (username: string, password: string) => {
    setSubmitting(true);
    setError(null);
    try {
      const result = await canopyNetAPI.signIn(username.trim(), password);
      if (!result.success) {
        setError(result.message || 'Login failed');
        return false;
      }
      setAuthenticated(true);
      setUser(result.user ?? getCanopyUser());
      return true;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Login failed');
      return false;
    } finally {
      setSubmitting(false);
    }
  }, []);

  const signOut = useCallback(async () => {
    await clearCanopyAuth();
    setAuthenticated(false);
    setUser(null);
    setError(null);
  }, []);

  return { authenticated, user, loading, submitting, error, signIn, signOut };
}
