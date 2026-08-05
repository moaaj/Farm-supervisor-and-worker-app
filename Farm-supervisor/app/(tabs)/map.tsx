/**
 * Worker-only tab. Route is hidden for supervisors via RBAC in (tabs)/_layout.tsx.
 */
import MapScreen from '@/features/worker/screens/MapScreen';

export default function Map() {
  return <MapScreen />;
}
