import AsyncStorage from '@react-native-async-storage/async-storage';
import React, { createContext, useContext, useEffect, useRef, useState } from 'react';
import { Platform } from 'react-native';

import { setAuthToken, setUnauthorizedHandler } from '@/features/worker/services/api';
import { loginWithBackend } from '@/features/worker/services/auth/authService';
import { clearAuthStorage, getToken, saveToken } from '@/features/worker/services/auth/tokenStorage';
import { ApiError, apiRequest } from '@/features/worker/services/http/apiClient';

// User type
export interface User {
  id: string;
  employee_id: string;
  name: string;
  email: string;
  role: 'field_worker' | 'supervisor' | 'admin';
  phone?: string;
  avatar_url?: string;
  status: 'online' | 'offline' | 'busy';
}

// Auth context type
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

interface SignupData {
  employee_id: string;
  name: string;
  email: string;
  password: string;
  phone?: string;
  role?: 'field_worker' | 'supervisor';
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

// Storage helper for user profile + avatar (token is stored in SecureStore)
const storage = {
  getItem: async (key: string): Promise<string | null> => {
    if (Platform.OS === 'web') {
      return localStorage.getItem(key);
    }
    return AsyncStorage.getItem(key);
  },
  setItem: async (key: string, value: string): Promise<void> => {
    if (Platform.OS === 'web') {
      localStorage.setItem(key, value);
      return;
    }
    return AsyncStorage.setItem(key, value);
  },
  removeItem: async (key: string): Promise<void> => {
    if (Platform.OS === 'web') {
      localStorage.removeItem(key);
      return;
    }
    return AsyncStorage.removeItem(key);
  },
  // Clear all auth-related storage
  clearAll: async (): Promise<void> => {
    if (Platform.OS === 'web') {
      localStorage.removeItem('auth_user');
      // Clear all avatar storage keys
      const keys = Object.keys(localStorage);
      keys.forEach(key => {
        if (key.startsWith('avatar_')) {
          localStorage.removeItem(key);
        }
      });
      return;
    }
    await AsyncStorage.removeItem('auth_user');
    // For AsyncStorage, get all keys and remove avatar ones
    const allKeys = await AsyncStorage.getAllKeys();
    const avatarKeys = allKeys.filter(key => key.startsWith('avatar_'));
    if (avatarKeys.length > 0) {
      await AsyncStorage.multiRemove(avatarKeys);
    }
  },
};

// Helper to get avatar storage key for a specific user
const getAvatarKey = (userId: string) => `avatar_${userId}`;

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const loginInFlightRef = useRef<Promise<{ success: boolean; error?: string }> | null>(null);

  // Load stored auth on app start
  useEffect(() => {
    loadStoredAuth();
  }, []);

  // Global API 401 handler -> force logout/clear session.
  useEffect(() => {
    setUnauthorizedHandler(() => {
      setUser(null);
      setToken(null);
      setAuthToken(null);
      void clearAuthStorage();
    });
    return () => setUnauthorizedHandler(null);
  }, []);

  const loadStoredAuth = async () => {
    try {
      const storedToken = await getToken();
      const storedUser = await storage.getItem('auth_user');

      if (storedToken && storedUser) {
        const parsedUser = JSON.parse(storedUser);
        
        // Load user-specific avatar if exists
        const storedAvatar = await storage.getItem(getAvatarKey(parsedUser.id));
        if (storedAvatar) {
          parsedUser.avatar_url = storedAvatar;
        }
        
        setToken(storedToken);
        setUser(parsedUser);
        setAuthToken(storedToken);
      }
    } catch (error) {
      console.error('Error loading stored auth:', error);
    } finally {
      setIsLoading(false);
    }
  };

  const clearSession = async () => {
    setUser(null);
    setToken(null);
    setAuthToken(null);
    await clearAuthStorage();
  };

  const login = async (email: string, password: string): Promise<{ success: boolean; error?: string }> => {
    if (loginInFlightRef.current) {
      return loginInFlightRef.current;
    }

    const loginPromise = (async () => {
      try {
        setIsLoading(true);
        const data = await loginWithBackend({ username: email, password });
        if (!data?.token) {
          await clearSession();
          return { success: false, error: 'Invalid login response: token missing' };
        }
        const tokenValue = data.token;
        const userFromApi = data.user;

        // Build User object compatible with the rest of the app
        const userPayload: User = {
          id: String(userFromApi?.id ?? email),
          employee_id: userFromApi?.employee_id ?? '',
          name: userFromApi?.name ?? email.split('@')[0] ?? 'Worker',
          email: userFromApi?.email ?? email,
          role: 'field_worker',
          status: 'online',
          avatar_url: undefined,
          phone: userFromApi?.phone,
        };

        // Load user-specific avatar if exists
        const storedAvatar = await storage.getItem(getAvatarKey(userPayload.id));
        if (storedAvatar) {
          userPayload.avatar_url = storedAvatar;
        }

        // Persist and activate token for all API calls
        setUser(userPayload);
        setToken(tokenValue);
        setAuthToken(tokenValue);

        // Persist to storage
        await saveToken(tokenValue);
        await storage.setItem('auth_user', JSON.stringify(userPayload));

        return { success: true };
      } catch (error) {
        if (__DEV__) {
          // Keep debug output clean and avoid raw abort stack traces in terminal.
          const message = error instanceof Error ? error.message : String(error);
          // eslint-disable-next-line no-console
          console.warn('Login failed:', message);
        }
        await clearSession();
        if (error instanceof ApiError) {
          return { success: false, error: error.message };
        }
        return { success: false, error: 'Unable to reach server. Please check your internet or backend URL.' };
      } finally {
        setIsLoading(false);
        loginInFlightRef.current = null;
      }
    })();

    loginInFlightRef.current = loginPromise;
    return loginPromise;
  };

  const signup = async (data: SignupData): Promise<{ success: boolean; error?: string }> => {
    try {
      setIsLoading(true);
      const requestedRole = data.role === 'supervisor' ? 'supervisor' : 'worker';
      await apiRequest('/auth/signup', {
        method: 'POST',
        auth: false,
        body: {
          fullName: data.name,
          email: data.email,
          username: data.email?.split('@')[0],
          phone: data.phone,
          role: requestedRole,
          employeeCode: data.employee_id,
          skills: '',
          location: '',
          remarks: '',
          password: data.password,
        },
      });

      // Account created successfully - DO NOT auto-login
      // User must manually login after registration
      return { success: true };
    } catch (error) {
      if (__DEV__) {
        const message = error instanceof Error ? error.message : String(error);
        // eslint-disable-next-line no-console
        console.warn('Signup failed:', message);
      }
      if (error instanceof ApiError) {
        if (/Account creation is disabled/i.test(error.message)) {
          return {
            success: false,
            error:
              'Signup endpoint is disabled on this backend path. Please use the latest API (/api/users) and restart backend.',
          };
        }
        return { success: false, error: error.message };
      }
      // For workers we require a live backend – no offline signup
      return { success: false, error: 'Network error while creating account. Please try again.' };
    } finally {
      setIsLoading(false);
    }
  };

  const logout = async () => {
    try {
      // No-op: server logout endpoint not required for stateless JWT.
    } catch (error) {
      console.error('Logout error:', error);
    } finally {
      // Clear local state and stored auth token.
      await clearSession();
    }
  };

  const updateUser = (updatedUser: User) => {
    setUser(updatedUser);
    storage.setItem('auth_user', JSON.stringify(updatedUser));
  };

  // Update avatar and store it separately per user
  const updateAvatar = async (avatarUrl: string) => {
    if (user) {
      const updatedUser = { ...user, avatar_url: avatarUrl };
      setUser(updatedUser);
      
      // Store avatar separately for this user (persists across logout/login)
      await storage.setItem(getAvatarKey(user.id), avatarUrl);
      
      // Also update the main user object
      await storage.setItem('auth_user', JSON.stringify(updatedUser));
    }
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        token,
        isLoading,
        isAuthenticated: !!user && !!token,
        login,
        signup,
        logout,
        updateUser,
        updateAvatar,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = (): AuthContextType => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};

export default AuthContext;
