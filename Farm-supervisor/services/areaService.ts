import { API_BASE_URL } from '@/config/api';
import { getAuthHeaders, parseApiJson } from '@/services/authenticatedFetch';

const AREAS_API = `${API_BASE_URL}/areas`;

export interface Area {
  id: number;
  phaseName: string;
  phaseNumber: string;
  expectedBlocks: number;
  actualBlocks: number;
  status: string;
  establishedDate: string;
  totalArea?: number;
  supervisor?: string;
  healthScore?: number;
  productivity?: string;
}

export interface CreateAreaPayload {
  phaseName: string;
  phaseNumber: string;
  expectedBlocks?: number;
  status?: string;
  establishedDate?: string;
}

export interface UpdateAreaPayload extends Partial<CreateAreaPayload> {}

export interface ApiResponse<T> {
  success: boolean;
  data?: T;
  message?: string;
  error?: string;
  total?: number;
}

/** Read the backend's real error/message out of a failed response instead of a generic string. */
async function errorFromResponse(response: Response, fallback: string): Promise<Error> {
  try {
    const body = await parseApiJson<ApiResponse<unknown>>(response);
    return new Error(body?.error || body?.message || fallback);
  } catch {
    return new Error(fallback);
  }
}

const asString = (value: unknown, fallback = ''): string => {
  if (typeof value === 'string') return value;
  if (typeof value === 'number') return String(value);
  return fallback;
};

const asNumber = (value: unknown, fallback = 0): number => {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string') {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return fallback;
};

const normalizeArea = (raw: any): Area => {
  return {
    id: asNumber(raw?.id, 0),
    phaseName: asString(raw?.phaseName ?? raw?.name, 'Unnamed Area'),
    phaseNumber: asString(raw?.phaseNumber, asString(raw?.id, '')),
    expectedBlocks: asNumber(raw?.expectedBlocks, 0),
    actualBlocks: asNumber(raw?.actualBlocks, 0),
    status: asString(raw?.status, 'Active'),
    establishedDate: asString(raw?.establishedDate, ''),
    totalArea: raw?.totalArea !== undefined ? asNumber(raw.totalArea, 0) : undefined,
    supervisor: asString(raw?.supervisor, ''),
    healthScore: raw?.healthScore !== undefined ? asNumber(raw.healthScore, 0) : undefined,
    productivity: asString(raw?.productivity, ''),
  };
};

// GET all areas
export const fetchAreas = async (params?: {
  status?: string;
}): Promise<ApiResponse<Area[]>> => {
  try {
    const queryParams = new URLSearchParams();
    if (params?.status) queryParams.append('status', params.status);

    const url = queryParams.toString() ? `${AREAS_API}?${queryParams}` : AREAS_API;
    const response = await fetch(url, { headers: await getAuthHeaders() });

    if (!response.ok && response.status !== 304) {
      throw await errorFromResponse(response, 'Failed to fetch areas');
    }

    const result = await parseApiJson<ApiResponse<Area[]>>(response);
    const normalized = Array.isArray(result?.data)
      ? result.data.map((area: any) => normalizeArea(area))
      : [];
    return {
      ...result,
      data: normalized,
    };
  } catch (error) {
    console.error('Fetch areas error:', error);
    return {
      success: false,
      error: error instanceof Error ? error.message : 'Unknown error',
    };
  }
};

// GET area by ID
export const fetchArea = async (id: number): Promise<ApiResponse<Area>> => {
  try {
    const response = await fetch(`${AREAS_API}/${id}`, { headers: await getAuthHeaders() });

    if (!response.ok) {
      throw await errorFromResponse(response, 'Failed to fetch area');
    }

    const result = await response.json();
    return {
      ...result,
      data: result?.data ? normalizeArea(result.data) : undefined,
    };
  } catch (error) {
    console.error('Fetch area error:', error);
    return {
      success: false,
      error: error instanceof Error ? error.message : 'Unknown error',
    };
  }
};

// CREATE area
export const createArea = async (payload: CreateAreaPayload): Promise<ApiResponse<Area>> => {
  try {
    const response = await fetch(AREAS_API, {
      method: 'POST',
      headers: await getAuthHeaders(),
      body: JSON.stringify(payload),
    });

    if (!response.ok) {
      throw await errorFromResponse(response, 'Failed to create area');
    }

    const result = await response.json();
    return {
      ...result,
      data: result?.data ? normalizeArea(result.data) : undefined,
    };
  } catch (error) {
    console.error('Create area error:', error);
    return {
      success: false,
      error: error instanceof Error ? error.message : 'Unknown error',
    };
  }
};

// UPDATE area
export const updateArea = async (id: number, payload: UpdateAreaPayload): Promise<ApiResponse<Area>> => {
  try {
    const response = await fetch(`${AREAS_API}/${id}`, {
      method: 'PUT',
      headers: await getAuthHeaders(),
      body: JSON.stringify(payload),
    });

    if (!response.ok) {
      throw await errorFromResponse(response, 'Failed to update area');
    }

    const result = await response.json();
    return {
      ...result,
      data: result?.data ? normalizeArea(result.data) : undefined,
    };
  } catch (error) {
    console.error('Update area error:', error);
    return {
      success: false,
      error: error instanceof Error ? error.message : 'Unknown error',
    };
  }
};

// DELETE area
export const deleteArea = async (id: number): Promise<ApiResponse<void>> => {
  try {
    const response = await fetch(`${AREAS_API}/${id}`, {
      method: 'DELETE',
      headers: await getAuthHeaders(),
    });

    if (!response.ok) {
      throw await errorFromResponse(response, 'Failed to delete area');
    }

    return await response.json();
  } catch (error) {
    console.error('Delete area error:', error);
    return {
      success: false,
      error: error instanceof Error ? error.message : 'Unknown error',
    };
  }
};

