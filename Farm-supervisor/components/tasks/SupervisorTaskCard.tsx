import { IconSymbol } from '@/components/ui/icon-symbol';
import { Colors } from '@/constants/theme';
import type { Task } from '@/services/taskService';
import {
  getStatusColor,
  getTaskProgressPercent,
} from '@/utils/taskFilters';
import { useRouter } from 'expo-router';
import React from 'react';
import {
  ActivityIndicator,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { tasksScreenStyles as styles } from './tasksScreenStyles';

function formatDateSafe(value: string | undefined, fallback = '—'): string {
  if (!value) return fallback;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? fallback : date.toLocaleDateString();
}

function formatTimeSafe(value: string | undefined, fallback = '—'): string {
  if (!value) return fallback;
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? fallback
    : date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

interface SupervisorTaskCardProps {
  task: Task;
  deleting: boolean;
  onDelete: (task: Task) => void;
  endorsing?: boolean;
  onEndorse?: (task: Task) => void;
}

export function SupervisorTaskCard({
  task,
  deleting,
  onDelete,
  endorsing = false,
  onEndorse,
}: SupervisorTaskCardProps) {
  const router = useRouter();
  const progress = getTaskProgressPercent(task);

  return (
    <View style={styles.taskCard}>
      <View style={styles.taskCardContent}>
        <View style={styles.taskHeaderModern}>
          <Text style={styles.taskTitle} numberOfLines={2}>
            {task.title}
          </Text>
          <View
            style={[
              styles.statusBadgeModern,
              { backgroundColor: getStatusColor(task.status) },
            ]}
          >
            <Text style={styles.statusText}>{task.status}</Text>
          </View>
        </View>

        <View style={styles.taskSubRow}>
          <Text style={styles.taskSubtitle}>
            Assigned to {task.assigned_to_name || 'Unassigned'}
          </Text>
          <Text style={styles.taskAssignedTime}>
            {formatTimeSafe(task.created_at || task.start_date)}
          </Text>
        </View>

        <View style={styles.taskMetaModern}>
          <View style={styles.metaChip}>
            <IconSymbol name="map.fill" size={13} color="#666" />
            <Text style={styles.metaChipText}>{task.area_name || 'No area'}</Text>
          </View>
          <View style={styles.metaChip}>
            <IconSymbol name="calendar" size={13} color="#666" />
            <Text style={styles.metaChipText}>
              {formatDateSafe(task.start_date)} - {formatDateSafe(task.end_date)}
            </Text>
          </View>
          <View style={styles.metaChip}>
            <IconSymbol name="photo.fill" size={13} color="#666" />
            <Text style={styles.metaChipText}>Photos</Text>
          </View>
        </View>

        <View style={styles.progressContainerModern}>
          <View style={styles.progressInfoRow}>
            <Text style={styles.progressLabel}>Progress</Text>
            <Text style={styles.progressText}>{progress}%</Text>
          </View>
          <View style={styles.progressBarModern}>
            <View
              style={[styles.progressFillModern, { width: `${progress}%` }]}
            />
          </View>
        </View>

        {task.status === 'Completed' && onEndorse && (
          <TouchableOpacity
            style={[
              styles.endorseButton,
              endorsing && styles.deleteButtonDisabled,
            ]}
            onPress={() => onEndorse(task)}
            disabled={endorsing}
            activeOpacity={0.85}
          >
            {endorsing ? (
              <ActivityIndicator size="small" color="#FFFFFF" />
            ) : (
              <>
                <IconSymbol name="checkmark.seal.fill" size={16} color="#FFFFFF" />
                <Text style={styles.endorseButtonText}>Endorse / Verify</Text>
              </>
            )}
          </TouchableOpacity>
        )}

        <View style={styles.taskActionsRow}>
          <TouchableOpacity
            style={styles.viewDetailsButton}
            onPress={() => router.push(`/task-details?taskId=${task.id}`)}
            activeOpacity={0.85}
          >
            <Text style={styles.viewDetailsText}>View Details</Text>
            <IconSymbol name="chevron.right" size={14} color="#FFFFFF" />
          </TouchableOpacity>

          <TouchableOpacity
            style={[
              styles.deleteIconButton,
              deleting && styles.deleteButtonDisabled,
            ]}
            onPress={() => onDelete(task)}
            disabled={deleting}
          >
            {deleting ? (
              <ActivityIndicator size="small" color={Colors.light.error} />
            ) : (
              <IconSymbol name="trash.fill" size={16} color={Colors.light.error} />
            )}
          </TouchableOpacity>
        </View>
      </View>
    </View>
  );
}
