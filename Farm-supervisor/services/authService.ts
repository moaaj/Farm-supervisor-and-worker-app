/**
 * Auth Service - Handles authentication API calls
 */

import {
  getApiUrl,
  API_ENDPOINTS,
  API_BASE_URL,
  API_CONNECTION_HINT,
  AUTH_REQUEST_TIMEOUT,
  DEFAULT_HEADERS,
  REQUEST_TIMEOUT,
} from '@/config/api';

function unreachableServerMessage(): string {
  return `Cannot reach API at ${API_BASE_URL}. ${API_CONNECTION_HINT}`;
}

export interface SignupData {
  fullName: string;
  email: string;
  username: string;
  password: string;
  supervisorId: string;
  role?: 'worker' | 'supervisor';
}

export interface LoginData {
  username: string;
  password: string;
  role?: 'worker' | 'supervisor';
}

export interface UserData {
  id: number;
  role?: 'worker' | 'supervisor';
  fullName: string;
  email: string;
  username: string;
  supervisorId: string;
  employeeCode?: string;
  status: string;
  profileImage?: string;
  phone?: string;
  createdAt?: string;
  lastLogin?: string;
}

export interface AuthResponse {
  success: boolean;
  message?: string;
  token?: string;
  refreshToken?: string;
  user?: UserData;
}

export interface CheckAvailabilityResponse {
  success: boolean;
  available: boolean;
  message?: string;
}

/**
 * Create a new supervisor account
 */
export const signup = async (data: SignupData): Promise<AuthResponse> => {
  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), AUTH_REQUEST_TIMEOUT);

    const response = await fetch(getApiUrl(API_ENDPOINTS.SIGNUP), {
      method: 'POST',
      headers: DEFAULT_HEADERS,
      body: JSON.stringify({
        ...data,
        role: data.role || 'supervisor',
      }),
      signal: controller.signal,
    });

    clearTimeout(timeoutId);

    // Parse safely — server may return a non-JSON error page.
    const text = await response.text();
    let result: AuthResponse | null = null;
    try {
      result = text ? (JSON.parse(text) as AuthResponse) : null;
    } catch {
      result = null;
    }

    if (!result) {
      return {
        success: false,
        message: response.ok
          ? 'Unexpected server response. Please try again.'
          : `Sign up failed (${response.status}). Please try again.`,
      };
    }
    return result;
  } catch (error) {
    console.error('Signup error:', error);
    if (error instanceof Error && error.name === 'AbortError') {
      return {
        success: false,
        message: 'Request timed out. Please try again.',
      };
    }
    return {
      success: false,
      message: unreachableServerMessage(),
    };
  }
};

/**
 * Login with username/email and password
 */
export const login = async (data: LoginData): Promise<AuthResponse> => {
  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), AUTH_REQUEST_TIMEOUT);

    const response = await fetch(getApiUrl(API_ENDPOINTS.LOGIN), {
      method: 'POST',
      headers: DEFAULT_HEADERS,
      body: JSON.stringify({
        ...data,
        role: data.role || 'supervisor',
      }),
      signal: controller.signal,
    });

    clearTimeout(timeoutId);

    const result = await response.json();

    if (!response.ok || !result?.success || !result?.token || !result?.user) {
      throw new Error('Authentication Failed');
    }

    return result as AuthResponse;
  } catch (error) {
    console.error('Login error:', error);
    if (error instanceof Error && error.message === 'Authentication Failed') {
      throw new Error('Authentication Failed');
    }
    if (error instanceof Error && error.name === 'AbortError') {
      throw new Error('Request timed out. Please try again.');
    }
    throw new Error(unreachableServerMessage());
  }
};

/**
 * Logout current user
 */
export const logout = async (token: string): Promise<AuthResponse> => {
  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), REQUEST_TIMEOUT);

    const response = await fetch(getApiUrl(API_ENDPOINTS.LOGOUT), {
      method: 'POST',
      headers: {
        ...DEFAULT_HEADERS,
        Authorization: `Bearer ${token}`,
      },
      signal: controller.signal,
    });

    clearTimeout(timeoutId);

    const result = await response.json();
    return result;
  } catch (error) {
    console.error('Logout error:', error);
    return {
      success: false,
      message: 'Logout failed',
    };
  }
};

/**
 * Get current user profile
 */
export const getProfile = async (token: string): Promise<AuthResponse> => {
  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), REQUEST_TIMEOUT);

    const response = await fetch(getApiUrl(API_ENDPOINTS.SUPERVISOR_PROFILE), {
      method: 'GET',
      headers: {
        ...DEFAULT_HEADERS,
        Authorization: `Bearer ${token}`,
      },
      signal: controller.signal,
    });

    clearTimeout(timeoutId);

    const result = await response.json();
    return result;
  } catch (error) {
    console.error('Get profile error:', error);
    return {
      success: false,
      message: 'Failed to fetch profile',
    };
  }
};

/**
 * Check if email is available
 */
export const checkEmailAvailability = async (email: string): Promise<CheckAvailabilityResponse> => {
  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 5000);

    const response = await fetch(getApiUrl(`/supervisor/check-email/${encodeURIComponent(email)}`), {
      method: 'GET',
      headers: DEFAULT_HEADERS,
      signal: controller.signal,
    });

    clearTimeout(timeoutId);

    const result = await response.json();
    return result;
  } catch (error) {
    console.error('Check email error:', error);
    return {
      success: false,
      available: false,
      message: 'Failed to check email',
    };
  }
};

/**
 * Check if username is available
 */
export const checkUsernameAvailability = async (username: string): Promise<CheckAvailabilityResponse> => {
  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 5000);

    const response = await fetch(getApiUrl(`/supervisor/check-username/${encodeURIComponent(username)}`), {
      method: 'GET',
      headers: DEFAULT_HEADERS,
      signal: controller.signal,
    });

    clearTimeout(timeoutId);

    const result = await response.json();
    return result;
  } catch (error) {
    console.error('Check username error:', error);
    return {
      success: false,
      available: false,
      message: 'Failed to check username',
    };
  }
};

export default {
  signup,
  login,
  logout,
  getProfile,
  checkEmailAvailability,
  checkUsernameAvailability,
};

