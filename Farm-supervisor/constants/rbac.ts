/**
 * Role-based tab access for the merged Supervisor + Worker app.
 * Used by app/(tabs)/_layout.tsx to gate tabs by the logged-in user's role.
 */

export type AppRole = 'worker' | 'supervisor';

/** Tab route names (must match the file names under app/(tabs)/). */
export type TabName =
  | 'index'
  | 'tasks'
  | 'workers'
  | 'areas'
  | 'map'
  | 'profile';

const SUPERVISOR_TABS: TabName[] = ['index', 'tasks', 'workers', 'areas', 'profile'];

const WORKER_TABS: TabName[] = ['index', 'tasks', 'map', 'profile'];

export const RBAC_TABS: Record<AppRole, TabName[]> = {
  supervisor: SUPERVISOR_TABS,
  worker: WORKER_TABS,
};

export function isTabAllowed(role: AppRole | null | undefined, tab: TabName): boolean {
  // Fail closed: an unknown/missing role gets the least-privileged tab set
  // (worker), not the more powerful supervisor set.
  const resolvedRole: AppRole = role === 'supervisor' ? 'supervisor' : 'worker';
  return RBAC_TABS[resolvedRole].includes(tab);
}
