/**
 * Compatibility shim: the worker screens (ported from the standalone worker app)
 * all call `useAuth()` from this module expecting the shape below. Rather than
 * rewriting every screen/hook, this adapter wraps the single shared
 * `@/contexts/AuthContext` (the base app's auth) so the whole app has ONE
 * login/session, and simply re-shapes the data + bridges the token into the
 * worker feature's own API/socket clients (which read a module-level token).
 */
import React, { useEffect } from 'react';
import { setAuthToken, setUnauthorizedHandler } from '@/features/worker/services/api';
import { useAuth as useBaseAuth } from '@/contexts/AuthContext';
import type { UserData } from '@/utils/storage';

export interface User {
  id: string;
  employee_id: string;
  name: string;
  email: string;
  role: 'field_worker' | 'supervisor' | 'admin' | 'worker';
  phone?: string;
  avatar_url?: string;
  status: 'online' | 'offline' | 'busy';
}

interface SignupData {
  employee_id: string;
  name: string;
  email: string;
  password: string;
  phone?: string;
  role?: 'field_worker' | 'supervisor' | 'worker';
}

interface AuthContextType {
  user: User | null;
  token: string | null;
  isLoading: boolean;
  isAuthenticated: boolean;
  login: (email: string, password: string) => Promise<{ success: boolean; error?: string }>;
  signup: (data: SignupData) => Promise<{ success: boolean; error?: string }>;
  logout: () => Promise<void>;
  updateUser: (user: User) => void;
  updateAvatar: (avatarUrl: string) => Promise<void>;
}

function mapUser(u: UserData | null): User | null {
  if (!u) return null;
  return {
    id: String(u.id),
    employee_id: u.employeeCode || u.supervisorId || '',
    name: u.fullName || u.name || u.username || 'Worker',
    email: u.email,
    role: u.role || 'worker',
    phone: u.phone,
    avatar_url: u.profileImage,
    status: 'online',
  };
}

/**
 * Keeps the worker feature module's plain HTTP client (`features/worker/services/api`)
 * in sync with the shared session token, and routes its 401 handler into a shared
 * logout. Mount once near the app root (inside the base AuthProvider).
 */
export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const base = useBaseAuth();

  useEffect(() => {
    setAuthToken(base.token);
  }, [base.token]);

  useEffect(() => {
    setUnauthorizedHandler(() => {
      void base.logout();
    });
    return () => setUnauthorizedHandler(null);
  }, [base]);

  return <>{children}</>;
};

export function useAuth(): AuthContextType {
  const base = useBaseAuth();

  const login = async (
    email: string,
    password: string,
  ): Promise<{ success: boolean; error?: string }> => {
    const result = await base.login({ username: email, password, role: 'worker' });
    if (result.success) return { success: true };
    return { success: false, error: result.message || 'Invalid username or password' };
  };

  const signup = async (data: SignupData): Promise<{ success: boolean; error?: string }> => {
    try {
      const { signup: baseSignup } = await import('@/services/authService');
      const response = await baseSignup({
        fullName: data.name,
        email: data.email,
        username: data.email?.split('@')[0] || data.employee_id,
        password: data.password,
        supervisorId: data.employee_id,
        role: 'worker',
      });
      if (response.success) return { success: true };
      return { success: false, error: response.message || 'Failed to create account.' };
    } catch (error) {
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Failed to create account.',
      };
    }
  };

  const updateUser = (updated: User) => {
    void base.updateUser({
      fullName: updated.name,
      email: updated.email,
      phone: updated.phone,
      profileImage: updated.avatar_url,
      employeeCode: updated.employee_id,
    });
  };

  const updateAvatar = async (avatarUrl: string) => {
    await base.updateUser({ profileImage: avatarUrl });
  };

  return {
    user: mapUser(base.user),
    token: base.token,
    isLoading: base.isLoading,
    isAuthenticated: base.isAuthenticated,
    login,
    signup,
    logout: base.logout,
    updateUser,
    updateAvatar,
  };
}

export default AuthProvider;
