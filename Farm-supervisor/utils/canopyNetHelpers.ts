export function isCanopyHtmlPayload(data: unknown): boolean {
  if (typeof data !== 'string') return false;
  return /^\s*<!DOCTYPE html|^\s*<html/i.test(data.trim());
}

export function validateCanopyPayload(data: unknown): void {
  if (isCanopyHtmlPayload(data)) {
    throw new Error('CanopyNet route not found');
  }
}

/** Normalize CanopyNet list/object responses to array length for UI badges. */
export function canopyDataCount(data: unknown): number {
  if (data == null) return 0;
  if (Array.isArray(data)) return data.length;
  if (typeof data === 'object') {
    const obj = data as Record<string, unknown>;
    if (Array.isArray(obj.data)) return obj.data.length;
    if (Array.isArray(obj.items)) return obj.items.length;
    return Object.keys(obj).length;
  }
  return 1;
}

export function canopyPreview(data: unknown, maxLen = 120): string {
  try {
    const text = typeof data === 'string' ? data : JSON.stringify(data);
    if (!text) return '—';
    return text.length > maxLen ? `${text.slice(0, maxLen)}…` : text;
  } catch {
    return '—';
  }
}

export interface CanopyWeatherSummary {
  device?: string;
  windSpeed?: string;
  windDirection?: string;
  rainRate?: string;
  temperature?: string;
  humidity?: string;
}

/** Extract display fields from CanopyNet weather payload (array or object). */
export function parseCanopyWeather(raw: unknown): CanopyWeatherSummary | null {
  const row = Array.isArray(raw) ? raw[0] : raw;
  if (!row || typeof row !== 'object') return null;
  const r = row as Record<string, unknown>;
  return {
    device: String(r.device_id ?? r.device ?? ''),
    windSpeed: r.wind_speed != null ? `${r.wind_speed} m/s` : undefined,
    windDirection: r.wind_direction != null ? `${r.wind_direction}°` : undefined,
    rainRate: r.rain_rate != null ? `${r.rain_rate} mm/h` : undefined,
    temperature:
      r.temperature != null
        ? `${r.temperature}°C`
        : r.temp != null
          ? `${r.temp}°C`
          : undefined,
    humidity: r.humidity != null ? `${r.humidity}%` : undefined,
  };
}

export type CanopySectionStatus = 'loading' | 'ok' | 'auth_required' | 'error';

export interface CanopySectionResult {
  key: string;
  label: string;
  group: string;
  status: CanopySectionStatus;
  count: number;
  preview: string;
  data?: unknown;
  error?: string;
}
