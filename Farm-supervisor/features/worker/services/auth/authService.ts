import { ApiError, apiRequest } from '@/features/worker/services/http/apiClient';

export interface LoginRequest {
  username: string;
  password: string;
}

export interface LoginResponse {
  token: string;
  user?: {
    id?: string | number;
    name?: string;
    email?: string;
    employee_id?: string;
    phone?: string;
  };
}

function isJwtToken(token: string | null | undefined): boolean {
  if (!token || typeof token !== 'string') return false;
  const parts = token.split('.');
  return parts.length === 3 && parts.every((part) => part.length > 0);
}

export async function loginWithBackend(payload: LoginRequest): Promise<LoginResponse> {
  try {
    const response = await apiRequest<LoginResponse & { success?: boolean; message?: string }>('/auth/login', {
      method: 'POST',
      auth: false,
      disableTimeout: true,
      body: {
        ...payload,
        role: 'worker',
      },
    });

    if (!response?.token || !isJwtToken(response.token)) {
      throw new ApiError('Login succeeded but no valid session token was returned.', 500, response);
    }
    if (!response?.user?.id) {
      throw new ApiError('Login succeeded but user profile is incomplete.', 500, response);
    }
    return { token: response.token, user: response.user };
  } catch (error) {
    if (error instanceof ApiError) {
      if (error.status === 401) {
        throw new ApiError('Invalid username or password', 401, error.details);
      }
      if (error.status >= 500) {
        throw new ApiError(
          'Server error during login. Please try again in a moment.',
          error.status,
          error.details
        );
      }
      throw error;
    }
    throw new ApiError('Unable to reach server. Please check backend connection.', 0);
  }
}
