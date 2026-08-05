/**
 * Shared "Dashboard/Home" route — branches by role since expo-router can't
 * have two files for the same route name.
 */
import { SupervisorDashboard } from '@/components/dashboard/SupervisorDashboard';
import { useAuth } from '@/contexts/AuthContext';
import WorkerHomeScreen from '@/features/worker/screens/WorkerHomeScreen';
import React from 'react';

export default function IndexScreen() {
  const { role } = useAuth();
  return role === 'worker' ? <WorkerHomeScreen /> : <SupervisorDashboard />;
}
