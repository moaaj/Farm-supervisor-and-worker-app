import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Location from "expo-location";
import { Platform } from "react-native";

import { fetchWeather, type WeatherData } from "@/services/dashboardService";

/** Matches backend defaults in `Farm-supervisor/backend/routes/dashboard.js` */
export const FALLBACK_COORDS = { latitude: 23.8103, longitude: 90.4125 };

const CACHE_KEY = "farm_supervisor_dashboard_weather_v4";
const META_KEY = "farm_supervisor_dashboard_weather_meta_v4";

/** Same codes as `backend/routes/dashboard.js` — used for direct Open-Meteo calls from the device. */
const WEATHER_CODE_MAP: Record<number, string> = {
  0: "Clear",
  1: "Partly Cloudy",
  2: "Partly Cloudy",
  3: "Cloudy",
  45: "Cloudy",
  48: "Cloudy",
  51: "Light Rain",
  53: "Light Rain",
  55: "Light Rain",
  61: "Light Rain",
  63: "Light Rain",
  65: "Light Rain",
  80: "Light Rain",
  81: "Light Rain",
  82: "Light Rain",
};

export type WeatherLoadState = "loading" | "cache" | "fallback" | "success" | "error";

export type WeatherMeta = {
  lastSuccessAt: number;
  lastSource: WeatherLoadState;
};

export function weatherPlaceholder(): WeatherData {
  return {
    temperature: Number.NaN,
    condition: "Loading...",
    humidity: Number.NaN,
    windSpeed: Number.NaN,
    location: "Getting weather…",
    icon: "sun.max.fill",
    forecast: [],
    lastUpdated: new Date().toISOString(),
  };
}

export function isUsableWeather(data: WeatherData | null | undefined): boolean {
  if (!data) return false;
  return Number.isFinite(Number(data.temperature));
}

export async function loadWeatherFromStorage(): Promise<WeatherData | null> {
  try {
    const raw = await AsyncStorage.getItem(CACHE_KEY);
    if (!raw) return null;
    const data = JSON.parse(raw) as WeatherData;
    if (!data || typeof data !== "object") return null;
    return data;
  } catch {
    return null;
  }
}

export async function saveWeatherToStorage(data: WeatherData, source: WeatherLoadState): Promise<void> {
  try {
    await AsyncStorage.setItem(CACHE_KEY, JSON.stringify(data));
    const meta: WeatherMeta = {
      lastSuccessAt: Date.now(),
      lastSource: source === "error" ? "fallback" : source,
    };
    await AsyncStorage.setItem(META_KEY, JSON.stringify(meta));
  } catch {
    /* ignore */
  }
}

export async function loadWeatherMeta(): Promise<WeatherMeta | null> {
  try {
    const raw = await AsyncStorage.getItem(META_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as WeatherMeta;
  } catch {
    return null;
  }
}

export function raceTimeout<T>(promise: Promise<T>, ms: number): Promise<T | null> {
  return new Promise((resolve) => {
    const t = setTimeout(() => resolve(null), ms);
    promise
      .then((v) => {
        clearTimeout(t);
        resolve(v);
      })
      .catch(() => {
        clearTimeout(t);
        resolve(null);
      });
  });
}

/**
 * Prefer Expo reverse geocode; fall back to API label, then coordinates.
 */
export async function resolveLocationLabel(
  latitude: number,
  longitude: number,
  apiLocationFallback: string,
): Promise<string> {
  try {
    const places = await raceTimeout(
      Location.reverseGeocodeAsync({ latitude, longitude }),
      5000,
    );
    const p = places?.[0];
    if (p) {
      const parts = [p.city, p.district, p.name, p.region, p.subregion, p.country]
        .map((s) => (typeof s === "string" ? s.trim() : ""))
        .filter(Boolean);
      const unique = parts.filter((x, i) => i === 0 || x !== parts[i - 1]);
      if (unique.length) return unique.join(", ");
    }
  } catch {
    /* use fallbacks below */
  }
  const trimmed = String(apiLocationFallback || "").trim();
  if (trimmed.length >= 2) return trimmed;
  return `Lat ${latitude.toFixed(3)}, Lon ${longitude.toFixed(3)}`;
}

async function reverseOpenMeteoLabel(latitude: number, longitude: number): Promise<string> {
  try {
    const url = `https://geocoding-api.open-meteo.com/v1/reverse?latitude=${encodeURIComponent(String(latitude))}&longitude=${encodeURIComponent(String(longitude))}&language=en&count=1`;
    const json = await raceTimeout(
      fetch(url).then((r) => {
        if (!r.ok) throw new Error("reverse failed");
        return r.json() as Promise<{ results?: Array<{ name?: string; admin1?: string; country?: string }> }>;
      }),
      6000,
    );
    const r = json?.results?.[0];
    if (!r) return "";
    return [r.name, r.admin1, r.country]
      .map((s) => (typeof s === "string" ? s.trim() : ""))
      .filter(Boolean)
      .join(", ");
  } catch {
    return "";
  }
}

/**
 * Fetch forecast at exact device coordinates from Open-Meteo (no app backend hop).
 * Avoids any mismatch where the API base is wrong, cached, or query params are dropped.
 */
async function fetchDeviceWeatherAtCoords(latitude: number, longitude: number): Promise<WeatherData | null> {
  try {
    const forecastUrl = `https://api.open-meteo.com/v1/forecast?latitude=${encodeURIComponent(String(latitude))}&longitude=${encodeURIComponent(String(longitude))}&current=temperature_2m,weather_code,relative_humidity_2m,wind_speed_10m&timezone=auto`;
    const wJson = await raceTimeout(
      fetch(forecastUrl).then((r) => {
        if (!r.ok) throw new Error("forecast failed");
        return r.json() as Promise<{ current?: Record<string, unknown> }>;
      }),
      12_000,
    );
    const current = wJson?.current;
    if (!current) return null;
    const temp = Number(current.temperature_2m);
    if (!Number.isFinite(temp)) return null;
    const code = Number(current.weather_code ?? 0);
    const condition = WEATHER_CODE_MAP[code] || "Sunny";
    const openLabel = await reverseOpenMeteoLabel(latitude, longitude);
    const location = await resolveLocationLabel(latitude, longitude, openLabel);
    return {
      temperature: Math.round(temp),
      condition,
      humidity: Math.round(Number(current.relative_humidity_2m ?? 0)),
      windSpeed: Math.round(Number(current.wind_speed_10m ?? 0)),
      location,
      icon: "sun.max.fill",
      forecast: [],
      lastUpdated: new Date().toISOString(),
    };
  } catch {
    return null;
  }
}

async function fetchAndMergeLocation(coords: {
  latitude: number;
  longitude: number;
}): Promise<WeatherData | null> {
  const direct = await fetchDeviceWeatherAtCoords(coords.latitude, coords.longitude);
  if (direct && isUsableWeather(direct)) return direct;

  const res = await fetchWeather(coords);
  if (!res.success || !res.data) return null;
  const openLabel = await reverseOpenMeteoLabel(coords.latitude, coords.longitude);
  const location = await resolveLocationLabel(coords.latitude, coords.longitude, openLabel || res.data.location);
  return {
    ...res.data,
    location,
    lastUpdated: new Date().toISOString(),
  };
}

/**
 * Server default coords when GPS is unavailable — never show "Dhaka" as if it were the user's city.
 */
export async function fetchFallbackWeather(): Promise<WeatherData | null> {
  const res = await fetchWeather(undefined);
  if (!res.success || !res.data) return null;
  return {
    ...res.data,
    location: "Allow location to see your city",
    lastUpdated: new Date().toISOString(),
  };
}

export type GpsPipelineParams = {
  onUpdate: (data: WeatherData, source: WeatherLoadState) => void;
  isCancelled: () => boolean;
  requestPermissionIfNeeded: () => Promise<boolean>;
  gpsTimeoutMs?: number;
};

/**
 * After permission: last-known (fast) → current fix (timeout). Each success updates UI + storage.
 */
export async function runGpsWeatherPipeline(params: GpsPipelineParams): Promise<void> {
  const { onUpdate, isCancelled, requestPermissionIfNeeded } = params;
  const gpsTimeoutMs = params.gpsTimeoutMs ?? 8000;

  const granted = await requestPermissionIfNeeded();
  if (!granted || isCancelled()) return;

  try {
    const last = await Location.getLastKnownPositionAsync({
      maxAge: 24 * 60 * 60 * 1000,
    });
    if (!isCancelled() && last?.coords) {
      const merged = await fetchAndMergeLocation(last.coords);
      if (merged && !isCancelled()) {
        onUpdate(merged, "success");
        void saveWeatherToStorage(merged, "success");
      }
    }
  } catch {
    /* continue */
  }

  if (isCancelled()) return;

  const fresh = await raceTimeout(
    Location.getCurrentPositionAsync({
      accuracy:
        Platform.OS === "android" ? Location.Accuracy.Low : Location.Accuracy.Balanced,
    }),
    gpsTimeoutMs,
  );

  if (!fresh || isCancelled()) return;

  const merged = await fetchAndMergeLocation(fresh.coords);
  if (merged && !isCancelled()) {
    onUpdate(merged, "success");
    void saveWeatherToStorage(merged, "success");
  }
}
