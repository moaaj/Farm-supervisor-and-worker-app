import { useCallback, useEffect, useState } from 'react';

import { canopyNetAPI } from '@/services/canopynetService';
import {
  canopyDataCount,
  canopyPreview,
  parseCanopyWeather,
  type CanopySectionResult,
  type CanopyWeatherSummary,
} from '@/utils/canopyNetHelpers';

type EndpointDef = {
  key: string;
  label: string;
  group: string;
  fetch: () => Promise<unknown>;
};

const ENDPOINTS: EndpointDef[] = [
  { key: 'weather', label: 'Weather Station', group: 'Weather', fetch: () => canopyNetAPI.getWeather() },
  { key: 'weatherLogs', label: 'Weather Logs', group: 'Weather', fetch: () => canopyNetAPI.getWeatherLogs() },
  { key: 'analytics', label: 'Analytics Dashboard', group: 'IoT', fetch: () => canopyNetAPI.getAnalyticsDashboard() },
  { key: 'devices', label: 'Devices', group: 'IoT', fetch: () => canopyNetAPI.getDevices() },
  { key: 'voltage', label: 'Voltage', group: 'IoT', fetch: () => canopyNetAPI.getVoltage() },
  { key: 'voltageLogs', label: 'Voltage Status Logs', group: 'IoT', fetch: () => canopyNetAPI.getVoltageStatusLogs() },
  { key: 'meshNodes', label: 'Mesh Nodes', group: 'IoT', fetch: () => canopyNetAPI.getMeshNodes() },
  { key: 'loraData', label: 'LoRa Data', group: 'IoT', fetch: () => canopyNetAPI.getLoraData() },
  { key: 'gps', label: 'GPS Trackers', group: 'Assets', fetch: () => canopyNetAPI.getGps() },
  { key: 'assets', label: 'Assets', group: 'Assets', fetch: () => canopyNetAPI.getAssets() },
  { key: 'unassignedAssets', label: 'Unassigned Assets', group: 'Assets', fetch: () => canopyNetAPI.getUnassignedAssets() },
  { key: 'workers', label: 'Workers', group: 'Workforce', fetch: () => canopyNetAPI.getWorkers() },
  { key: 'dailyAttendance', label: 'Daily Attendance', group: 'Workforce', fetch: () => canopyNetAPI.getDailyAttendance() },
  { key: 'tasks', label: 'Tasks', group: 'Operations', fetch: () => canopyNetAPI.getTasks() },
  { key: 'workDivisions', label: 'Work Divisions', group: 'Operations', fetch: () => canopyNetAPI.getWorkDivisions() },
  { key: 'blockWorkers', label: 'Block Workers', group: 'Operations', fetch: () => canopyNetAPI.getBlockWorkers() },
  { key: 'phases', label: 'Phases', group: 'Location', fetch: () => canopyNetAPI.getPhases() },
  { key: 'blocks', label: 'Blocks', group: 'Location', fetch: () => canopyNetAPI.getBlocks() },
  { key: 'trees', label: 'Trees', group: 'Location', fetch: () => canopyNetAPI.getTrees() },
  { key: 'logs', label: 'Location Logs', group: 'Location', fetch: () => canopyNetAPI.getLogs() },
  { key: 'ugvOps', label: 'UGV Operations', group: 'UGV', fetch: () => canopyNetAPI.getUgvOperations() },
  { key: 'ugv', label: 'UGV Fleet', group: 'UGV', fetch: () => canopyNetAPI.getUgv() },
  { key: 'ugvPaths', label: 'UGV Paths', group: 'UGV', fetch: () => canopyNetAPI.getUgvPaths() },
];

function classifyError(message: string): CanopySectionResult['status'] {
  if (/401|unauthorized|auth/i.test(message)) return 'auth_required';
  return 'error';
}

async function fetchSection(def: EndpointDef): Promise<CanopySectionResult> {
  try {
    const data = await def.fetch();
    return {
      key: def.key,
      label: def.label,
      group: def.group,
      status: 'ok',
      count: canopyDataCount(data),
      preview: canopyPreview(data),
      data,
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Request failed';
    return {
      key: def.key,
      label: def.label,
      group: def.group,
      status: classifyError(message),
      count: 0,
      preview: message,
      error: message,
    };
  }
}

export function useCanopyNetData() {
  const [sections, setSections] = useState<CanopySectionResult[]>([]);
  const [weather, setWeather] = useState<CanopyWeatherSummary | null>(null);
  const [authStatus, setAuthStatus] = useState<{
    configured: boolean;
    authenticated: boolean;
    loginError?: string | null;
  } | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [lastLoadedAt, setLastLoadedAt] = useState<number | null>(null);

  const load = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    else setLoading(true);

    const catalog = (await canopyNetAPI.getCatalog().catch(() => null)) as {
      auth?: { configured?: boolean; authenticated?: boolean; loginError?: string | null };
    } | null;
    if (catalog?.auth) {
      setAuthStatus({
        configured: Boolean(catalog.auth.configured),
        authenticated: Boolean(catalog.auth.authenticated),
        loginError: catalog.auth.loginError ?? null,
      });
    }

    const results = await Promise.all(ENDPOINTS.map(fetchSection));
    setSections(results);

    const weatherSection = results.find((s) => s.key === 'weather');
    if (weatherSection?.status === 'ok') {
      setWeather(parseCanopyWeather(weatherSection.data));
    }

    setLastLoadedAt(Date.now());
    setLoading(false);
    setRefreshing(false);
  }, []);

  useEffect(() => {
    void load(false);
  }, [load]);

  const refresh = useCallback(() => load(true), [load]);

  const groups = Array.from(new Set(sections.map((s) => s.group)));

  return {
    sections,
    groups,
    weather,
    authStatus,
    loading,
    refreshing,
    lastLoadedAt,
    refresh,
  };
}

export function useCanopyNetWeather() {
  const [weather, setWeather] = useState<CanopyWeatherSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const raw = await canopyNetAPI.getWeather();
      setWeather(parseCanopyWeather(raw));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Weather unavailable');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  return { weather, loading, error, refresh: load };
}
