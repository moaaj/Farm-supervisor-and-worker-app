/**
 * Shared "Tasks" route — branches by role since expo-router can't have two
 * files for the same route name. Supervisor sees the create/assign view;
 * worker sees their assigned task list.
 */
import { SupervisorTasksScreen } from '@/components/tasks/SupervisorTasksScreen';
import { useAuth } from '@/contexts/AuthContext';
import WorkerTasksScreen from '@/features/worker/screens/WorkerTasksScreen';
import React from 'react';

export default function TasksScreen() {
  const { role } = useAuth();
  return role === 'worker' ? <WorkerTasksScreen /> : <SupervisorTasksScreen />;
}
