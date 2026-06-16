import { useAuth } from '@/contexts/AuthContext';
import { useEffect, useState } from 'react';

/** Resolves auth token for Socket.IO subscription. */
export function useSocketAuthToken() {
  const { getToken, isAuthenticated } = useAuth();
  const [socketToken, setSocketToken] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    getToken()
      .then((value) => {
        if (!cancelled) setSocketToken(value);
      })
      .catch(() => {
        if (!cancelled) setSocketToken(null);
      });
    return () => {
      cancelled = true;
    };
  }, [getToken, isAuthenticated]);

  return socketToken;
}
