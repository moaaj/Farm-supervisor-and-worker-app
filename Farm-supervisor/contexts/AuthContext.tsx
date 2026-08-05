import React, {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  ReactNode,
} from "react";
import { AuthStorage, UserData } from "@/utils/storage";
import {
  getApiUrl,
  API_ENDPOINTS,
  API_BASE_URL,
  API_CONNECTION_HINT,
  API_UNAVAILABLE_MESSAGE,
  API_UNAVAILABLE_DETAIL,
  AUTH_REQUEST_TIMEOUT,
  DEFAULT_HEADERS,
} from "@/config/api";

export interface LoginCredentials {
  username: string;
  password: string;
  role?: 'worker' | 'supervisor';
}

export interface LoginResponse {
  success: boolean;
  token?: string;
  refreshToken?: string;
  user?: UserData;
  message?: string;
}

export interface AuthContextType {
  // State
  isAuthenticated: boolean;
  isLoading: boolean;
  user: UserData | null;
  role: 'worker' | 'supervisor' | null;
  token: string | null;
  error: string | null;

  // Actions
  login: (credentials: LoginCredentials) => Promise<LoginResponse>;
  logout: () => Promise<void>;
  updateUser: (userData: Partial<UserData>) => Promise<void>;
  getToken: () => Promise<string | null>;
  clearError: () => void;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

interface AuthProviderProps {
  children: ReactNode;
}

export const AuthProvider: React.FC<AuthProviderProps> = ({ children }) => {
  const [isAuthenticated, setIsAuthenticated] = useState<boolean>(false);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [user, setUser] = useState<UserData | null>(null);
  const [token, setTokenState] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const loginInFlightRef = useRef<Promise<LoginResponse> | null>(null);

  // Check authentication status on app start
  useEffect(() => {
    checkAuthStatus();
  }, []);

  const isValidSessionToken = (token: string | null): boolean => {
    if (!token || typeof token !== "string") return false;
    const trimmed = token.trim();
    if (trimmed.length < 20) return false;

    // New backend format: JWT (header.payload.signature)
    const jwtParts = trimmed.split(".");
    const isJwtLike =
      jwtParts.length === 3 &&
      jwtParts.every((part) => part.length > 0 && /^[A-Za-z0-9\-_]+$/.test(part));
    if (isJwtLike) return true;

    // Backward compatibility: legacy base64 token format.
    const isLegacyBase64 = /^[A-Za-z0-9+/=]+$/.test(trimmed);
    return isLegacyBase64;
  };

  const clearSession = async () => {
    await AuthStorage.clearAll();
    setIsAuthenticated(false);
    setUser(null);
    setTokenState(null);
  };

  const checkAuthStatus = async () => {
    try {
      setIsLoading(true);
      const [storedToken, userData] = await Promise.all([
        AuthStorage.getToken(),
        AuthStorage.getUserData(),
      ]);

      if (isValidSessionToken(storedToken) && userData) {
        setIsAuthenticated(true);
        setUser(userData);
        setTokenState(storedToken);
      } else {
        await clearSession();
      }
    } catch (error) {
      console.error("Error checking auth status:", error);
      await clearSession();
    } finally {
      setIsLoading(false);
    }
  };

  const login = async (
    credentials: LoginCredentials,
  ): Promise<LoginResponse> => {
    if (loginInFlightRef.current) {
      return loginInFlightRef.current;
    }
    const loginPromise = (async () => {
      try {
        setError(null);
        setIsLoading(true);

        // API call to login endpoint
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), AUTH_REQUEST_TIMEOUT);

        const response = await fetch(getApiUrl(API_ENDPOINTS.LOGIN), {
          method: "POST",
          headers: DEFAULT_HEADERS,
          body: JSON.stringify({
            username: credentials.username,
            password: credentials.password,
            role: credentials.role || "supervisor",
          }),
          signal: controller.signal,
        });

        clearTimeout(timeoutId);

        const data = await response.json();

        if (response.ok && data.success) {
          if (!isValidSessionToken(data.token) || !data.user) {
            await clearSession();
            const errorMessage = "Invalid session token";
            setError(errorMessage);
            return {
              success: false,
              message: errorMessage,
            };
          }
          // Store authentication data
          await AuthStorage.setToken(data.token);
          if (data.refreshToken) {
            await AuthStorage.setRefreshToken(data.refreshToken);
          }
          await AuthStorage.setUserData(data.user);
          setUser(data.user);
          setTokenState(data.token);

          setIsAuthenticated(true);
          setError(null);

          return {
            success: true,
            token: data.token,
            refreshToken: data.refreshToken,
            user: data.user,
          };
        } else {
          // Handle login failure
          const errorMessage =
            response.status === 401
            ? data.message || "Authentication Failed"
            : data.message || "Invalid credentials";
          await clearSession();
          setError(errorMessage);

          return {
            success: false,
            message: errorMessage,
          };
        }
      } catch (error) {
        console.error("Login error:", error);

        let errorMessage = `${API_UNAVAILABLE_MESSAGE} ${API_CONNECTION_HINT}`;
        if (error instanceof TypeError && error.message.includes("fetch")) {
          errorMessage = `${API_UNAVAILABLE_MESSAGE} ${API_UNAVAILABLE_DETAIL}`;
        } else if (error instanceof Error && error.name === "AbortError") {
          errorMessage = "Login is taking longer than usual. Please check your connection and try again.";
        }

        await clearSession();
        setError(errorMessage);

        return {
          success: false,
          message: errorMessage,
        };
      } finally {
        setIsLoading(false);
        loginInFlightRef.current = null;
      }
    })();
    loginInFlightRef.current = loginPromise;
    return loginPromise;
  };

  const logout = async (): Promise<void> => {
    try {
      setIsLoading(true);

      // Call backend logout API
      const token = await AuthStorage.getToken();
      if (token) {
        try {
          await fetch(getApiUrl(API_ENDPOINTS.LOGOUT), {
            method: "POST",
            headers: {
              ...DEFAULT_HEADERS,
              Authorization: `Bearer ${token}`,
            },
          });
        } catch (apiError) {
          // Ignore — proceed with local logout regardless of backend response.
        }
      }

      // Clear all stored authentication data
      await clearSession();
      setError(null);
    } catch (error) {
      console.error("Logout error:", error);
      // Even if clearing storage fails, reset the state
      await clearSession();
      setError(null);
    } finally {
      setIsLoading(false);
    }
  };

  const clearError = () => {
    setError(null);
  };

  const updateUser = async (userData: Partial<UserData>): Promise<void> => {
    try {
      const currentUser = user;
      if (currentUser) {
        const updatedUser = { ...currentUser, ...userData };
        await AuthStorage.setUserData(updatedUser);
        setUser(updatedUser);
      }
    } catch (error) {
      console.error("Error updating user:", error);
    }
  };

  const getToken = async (): Promise<string | null> => {
    return await AuthStorage.getToken();
  };

  const contextValue: AuthContextType = {
    isAuthenticated,
    isLoading,
    user,
    role: user?.role ?? null,
    token,
    error,
    login,
    logout,
    updateUser,
    getToken,
    clearError,
  };

  return (
    <AuthContext.Provider value={contextValue}>{children}</AuthContext.Provider>
  );
};

// Custom hook to use auth context
export const useAuth = (): AuthContextType => {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error("useAuth must be used within an AuthProvider");
  }
  return context;
};

export default AuthContext;
