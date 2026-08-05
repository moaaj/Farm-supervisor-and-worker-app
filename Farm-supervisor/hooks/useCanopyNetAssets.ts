import { useCallback, useEffect, useState } from 'react';

import { canopyNetAPI } from '@/services/canopynetService';

export interface CanopyAsset {
  id: number;
  name: string;
  type: string;
  category: string;
  status: string;
  model?: string;
  operator?: string | null;
  assignedWorker?: string | null;
  latitude?: string | null;
  longitude?: string | null;
  lastSeen?: string | null;
}

export interface CanopyAssetPayload {
  name: string;
  type?: string;
  category?: string;
  status?: string;
  model?: string;
  latitude?: string;
  longitude?: string;
}

function asRecord(value: unknown): Record<string, any> {
  return value && typeof value === 'object' ? (value as Record<string, any>) : {};
}

/**
 * CanopyNet equipment/assets — the same source used by the task-creation form,
 * so the Assets tab and task "Asset / Equipment" picker stay in sync.
 */
export function useCanopyNetAssets() {
  const [assets, setAssets] = useState<CanopyAsset[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const raw = await canopyNetAPI.getAssets();
      const list: CanopyAsset[] = (Array.isArray(raw) ? raw : [])
        .map((a) => {
          const r = asRecord(a);
          return {
            id: Number(r.id),
            name: String(r.name ?? r.asset_name ?? `Asset ${r.id}`),
            type: String(r.type ?? ''),
            category: String(r.category ?? ''),
            status: String(r.status ?? 'Unknown'),
            model: r.model ? String(r.model) : undefined,
            operator: r.operator ?? null,
            assignedWorker: r.assignedworker ?? r.assigned_worker ?? null,
            latitude: r.latitude ?? null,
            longitude: r.longitude ?? null,
            lastSeen: r.last_seen ?? null,
          };
        })
        .filter((a) => Number.isFinite(a.id));
      setAssets(list);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load equipment');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const createAsset = useCallback(
    async (payload: CanopyAssetPayload) => {
      await canopyNetAPI.createAsset(payload as Record<string, unknown>);
      await load();
    },
    [load],
  );

  const updateAsset = useCallback(
    async (id: number, payload: CanopyAssetPayload) => {
      await canopyNetAPI.updateAsset(id, payload as Record<string, unknown>);
      await load();
    },
    [load],
  );

  const deleteAsset = useCallback(
    async (id: number) => {
      await canopyNetAPI.deleteAsset(id);
      await load();
    },
    [load],
  );

  return { assets, loading, error, refresh: load, createAsset, updateAsset, deleteAsset };
}
