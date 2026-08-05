import { useCallback, useEffect, useState } from 'react';

import { canopyNetAPI } from '@/features/worker/services/canopynetService';
import {
  canopyDataCount,
  canopyPreview,
  parseCanopyWeather,
  type CanopySectionResult,
  type CanopyWeatherSummary,
} from '@/features/worker/utils/canopyNetHelpers';

type EndpointDef = {
  key: string;
  label: string;
  group: string;
  fetch: () => Promise<unknown>;
};

const WORKER_ENDPOINTS: EndpointDef[] = [
  { key: 'weather', label: 'Weather', group: 'Field', fetch: () => canopyNetAPI.getWeather() },
  { key: 'analytics', label: 'Analytics', group: 'Field', fetch: () => canopyNetAPI.getAnalyticsDashboard() },
  { key: 'meshNodes', label: 'Mesh Nodes', group: 'Field', fetch: () => canopyNetAPI.getMeshNodes() },
  { key: 'tasks', label: 'CanopyNet Tasks', group: 'Work', fetch: () => canopyNetAPI.getTasks() },
  { key: 'blocks', label: 'Blocks', group: 'Location', fetch: () => canopyNetAPI.getBlocks() },
  { key: 'trees', label: 'Trees', group: 'Location', fetch: () => canopyNetAPI.getTrees() },
  { key: 'gps', label: 'GPS', group: 'Location', fetch: () => canopyNetAPI.getGps() },
  { key: 'dailyAttendance', label: 'Attendance', group: 'Work', fetch: () => canopyNetAPI.getDailyAttendance() },
];

function classifyError(message: string): CanopySectionResult['status'] {
  if (/401|403|unauthorized|forbidden|auth|token|denied/i.test(message)) return 'auth_required';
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

export function useCanopyNetDashboard() {
  const [sections, setSections] = useState<CanopySectionResult[]>([]);
  const [weather, setWeather] = useState<CanopyWeatherSummary | null>(null);
  const [analytics, setAnalytics] = useState<unknown>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    else setLoading(true);

    const results = await Promise.all(WORKER_ENDPOINTS.map(fetchSection));
    setSections(results);

    const w = results.find((s) => s.key === 'weather');
    if (w?.status === 'ok') setWeather(parseCanopyWeather(w.data));

    const a = results.find((s) => s.key === 'analytics');
    if (a?.status === 'ok') setAnalytics(a.data);

    setLoading(false);
    setRefreshing(false);
  }, []);

  useEffect(() => {
    void load(false);
  }, [load]);

  return {
    sections,
    weather,
    analytics,
    loading,
    refreshing,
    refresh: () => load(true),
  };
}

export function useCanopyNetMapData() {
  const [devices, setDevices] = useState<unknown[]>([]);
  const [blocks, setBlocks] = useState<unknown[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [devicesRes, blocksRes] = await Promise.allSettled([
        canopyNetAPI.getMeshNodes(),
        canopyNetAPI.getBlocks(),
      ]);
      if (devicesRes.status === 'fulfilled') {
        const d = devicesRes.value;
        setDevices(Array.isArray(d) ? d : []);
      }
      if (blocksRes.status === 'fulfilled') {
        const b = blocksRes.value;
        setBlocks(Array.isArray(b) ? b : []);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Map data unavailable');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  return { devices, blocks, loading, error, refresh: load };
}

export async function canopyClockIn(workerId: string | number) {
  return canopyNetAPI.clockIn({ worker_id: workerId });
}

export async function canopyClockOut(workerId: string | number) {
  return canopyNetAPI.clockOut({ worker_id: workerId });
}
