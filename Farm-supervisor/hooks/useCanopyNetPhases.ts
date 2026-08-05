import { useCallback, useEffect, useState } from 'react';

import { canopyNetAPI } from '@/services/canopynetService';

export interface CanopyPhase {
  id: number;
  name: string;
  phaseNumber?: number | null;
  totalArea?: number | null;
  totalBlocks?: number | null;
  status?: string | null;
  latitude?: string | null;
  longitude?: string | null;
  blockCount: number;
}

export interface CanopyPhasePayload {
  name: string;
  phasenumber?: number;
  totalarea?: number;
  coordinates_lat?: string;
  coordinates_lng?: string;
  status?: string;
}

function asRecord(value: unknown): Record<string, any> {
  return value && typeof value === 'object' ? (value as Record<string, any>) : {};
}

/**
 * CanopyNet phases (e.g. "Fasa 1") — the same source used by the task-creation
 * Phase picker, with live block counts.
 */
export function useCanopyNetPhases() {
  const [phases, setPhases] = useState<CanopyPhase[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [rawPhases, rawBlocks] = await Promise.all([
        canopyNetAPI.getPhases(),
        canopyNetAPI.getBlocks().catch(() => []),
      ]);

      const blockCounts: Record<number, number> = {};
      (Array.isArray(rawBlocks) ? rawBlocks : []).forEach((b) => {
        const rec = asRecord(b);
        const phaseId = Number(rec.phaseId ?? rec.phaseid ?? rec.phase_id);
        if (Number.isFinite(phaseId)) {
          blockCounts[phaseId] = (blockCounts[phaseId] ?? 0) + 1;
        }
      });

      const list: CanopyPhase[] = (Array.isArray(rawPhases) ? rawPhases : [])
        .map((p) => {
          const rec = asRecord(p);
          const id = Number(rec.id);
          return {
            id,
            name: String(rec.name ?? `Phase ${id}`),
            phaseNumber: rec.phasenumber ?? rec.phaseNumber ?? null,
            totalArea: rec.totalarea ?? rec.totalArea ?? null,
            totalBlocks: rec.totalblocks ?? rec.totalBlocks ?? null,
            status: rec.status ?? null,
            latitude: rec.coordinates_lat ?? rec.latitude ?? null,
            longitude: rec.coordinates_lng ?? rec.longitude ?? null,
            blockCount: blockCounts[id] ?? 0,
          };
        })
        .filter((p) => Number.isFinite(p.id));
      setPhases(list);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load phases');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const createPhase = useCallback(
    async (payload: CanopyPhasePayload) => {
      await canopyNetAPI.createPhase({ ...payload });
      await load();
    },
    [load],
  );

  const updatePhase = useCallback(
    async (id: number, payload: CanopyPhasePayload) => {
      await canopyNetAPI.updatePhase(id, { ...payload });
      await load();
    },
    [load],
  );

  const deletePhase = useCallback(
    async (id: number) => {
      await canopyNetAPI.deletePhase(id);
      await load();
    },
    [load],
  );

  return { phases, loading, error, refresh: load, createPhase, updatePhase, deletePhase };
}
