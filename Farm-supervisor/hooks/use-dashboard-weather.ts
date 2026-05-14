import * as Location from "expo-location";
import { useCallback, useEffect, useRef, useState } from "react";

import type { WeatherData } from "@/services/dashboardService";
import {
  fetchFallbackWeather,
  isUsableWeather,
  loadWeatherFromStorage,
  runGpsWeatherPipeline,
  saveWeatherToStorage,
  weatherPlaceholder,
  type WeatherLoadState,
} from "@/services/dashboardWeatherRuntime";

const GPS_PIPELINE_MAX_WAIT_MS = 18_000;
const FOCUS_REFRESH_MIN_MS = 5 * 60 * 1000;
const INTERVAL_MS = 2 * 60 * 1000;

export type RefreshReason = "mount" | "pull" | "interval" | "focus";

export function useDashboardWeather() {
  const [weather, setWeather] = useState<WeatherData>(weatherPlaceholder);
  const [loadState, setLoadState] = useState<WeatherLoadState>("loading");

  const generationRef = useRef(0);
  const inFlightRef = useRef(false);
  const lastSuccessAtRef = useRef(0);
  const mountedRef = useRef(true);

  const applyWeather = useCallback((data: WeatherData, source: WeatherLoadState) => {
    setWeather(data);
    setLoadState(source);
    if (isUsableWeather(data)) {
      lastSuccessAtRef.current = Date.now();
    }
  }, []);

  const requestPermissionIfNeeded = useCallback(async (): Promise<boolean> => {
    const current = await Location.getForegroundPermissionsAsync();
    if (current.status === Location.PermissionStatus.GRANTED) {
      return true;
    }
    if (current.status === Location.PermissionStatus.DENIED) {
      return false;
    }
    if (current.status === Location.PermissionStatus.UNDETERMINED) {
      const req = await Location.requestForegroundPermissionsAsync();
      return req.status === Location.PermissionStatus.GRANTED;
    }
    return false;
  }, []);

  const runMountBootstrap = useCallback(async () => {
    const gen = ++generationRef.current;
    const alive = () => generationRef.current === gen;
    if (inFlightRef.current) return;
    inFlightRef.current = true;

    /** When true, server-default (e.g. Dhaka) fallback must not overwrite real GPS/cached fixes. */
    let supersededByGps = false;

    let usable = false;
    const markUsable = (w: WeatherData) => {
      if (isUsableWeather(w)) usable = true;
    };

    const tryApplyFallback = (fb: WeatherData | null) => {
      if (!fb || !alive() || supersededByGps) return;
      applyWeather(fb, "fallback");
      markUsable(fb);
      void saveWeatherToStorage(fb, "fallback");
    };

    try {
      const cached = await loadWeatherFromStorage();
      if (!alive()) return;
      if (cached && isUsableWeather(cached)) {
        applyWeather(cached, "cache");
        markUsable(cached);
      }

      // Server-default forecast (fast) — may finish *after* GPS; supersede prevents Dhaka overwriting Cyberjaya.
      const fallbackTask = (async () => {
        const fb = await fetchFallbackWeather();
        tryApplyFallback(fb);
      })();

      const gpsPipeline = runGpsWeatherPipeline({
        onUpdate: (data, source) => {
          if (!alive()) return;
          supersededByGps = true;
          applyWeather(data, source);
          markUsable(data);
        },
        isCancelled: () => !alive() || !mountedRef.current,
        requestPermissionIfNeeded,
        gpsTimeoutMs: 15_000,
      });

      await Promise.race([
        Promise.all([fallbackTask, gpsPipeline]),
        new Promise<void>((resolve) => setTimeout(resolve, GPS_PIPELINE_MAX_WAIT_MS)),
      ]);

      if (!alive()) return;

      if (!usable && !supersededByGps) {
        const fb2 = await fetchFallbackWeather();
        tryApplyFallback(fb2);
        if (!usable && alive()) {
          applyWeather(
            {
              ...weatherPlaceholder(),
              condition: "Weather unavailable",
              location: "Check connection or try again",
              temperature: Number.NaN,
              humidity: Number.NaN,
              lastUpdated: new Date().toISOString(),
            },
            "error",
          );
        }
      }
    } finally {
      if (generationRef.current === gen) {
        inFlightRef.current = false;
      }
    }
  }, [applyWeather, requestPermissionIfNeeded]);

  const runGpsOnlyRefresh = useCallback(async () => {
    if (inFlightRef.current) return;
    const perm = await Location.getForegroundPermissionsAsync();
    if (perm.status !== Location.PermissionStatus.GRANTED) return;

    inFlightRef.current = true;
    try {
      await runGpsWeatherPipeline({
        onUpdate: (data, source) => {
          if (!mountedRef.current) return;
          applyWeather(data, source);
        },
        isCancelled: () => !mountedRef.current,
        requestPermissionIfNeeded: async () => true,
        gpsTimeoutMs: 15_000,
      });
    } finally {
      inFlightRef.current = false;
    }
  }, [applyWeather]);

  const refreshWeather = useCallback(
    async (reason: RefreshReason) => {
      if (reason === "mount") {
        await runMountBootstrap();
        return;
      }
      if (reason === "pull") {
        inFlightRef.current = false;
        await runMountBootstrap();
        return;
      }
      if (reason === "interval") {
        if (Date.now() - lastSuccessAtRef.current > 60 * 1000) {
          await runGpsOnlyRefresh();
        }
        return;
      }
      if (reason === "focus") {
        if (Date.now() - lastSuccessAtRef.current < FOCUS_REFRESH_MIN_MS) return;
        await runGpsOnlyRefresh();
      }
    },
    [runGpsOnlyRefresh, runMountBootstrap],
  );

  useEffect(() => {
    mountedRef.current = true;
    void refreshWeather("mount");
    const id = setInterval(() => {
      void refreshWeather("interval");
    }, INTERVAL_MS);
    return () => {
      mountedRef.current = false;
      generationRef.current += 1;
      inFlightRef.current = false;
      clearInterval(id);
    };
  }, [refreshWeather]);

  return {
    weather,
    loadState,
    refreshWeather,
  };
}
