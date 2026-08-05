import { Badge } from '@/features/worker/components/ui/Badge';
import { Card } from '@/features/worker/components/ui/Card';
import { ProgressBar } from '@/features/worker/components/ui/ProgressBar';
import { IconSymbol } from '@/features/worker/components/ui/icon-symbol';
import { FontSizes, FontWeights, Spacing } from '@/features/worker/constants/theme';
import { Task } from '@/features/worker/types';
import {
  formatAssignedTime,
  formatDueDate,
  getPriorityBadgeVariant,
  getStatusBadgeVariant,
} from '@/features/worker/utils/taskListFilters';
import { router } from 'expo-router';
import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';

interface WorkerTaskListItemProps {
  task: Task;
  photoCount: number;
  colors: {
    text: string;
    textSecondary: string;
    textMuted: string;
    error: string;
    primary: string;
    backgroundSecondary: string;
  };
}

export function WorkerTaskListItem({ task, photoCount, colors }: WorkerTaskListItemProps) {
  return (
    <Card
      variant="elevated"
      style={styles.taskCard}
      onPress={() => router.push({ pathname: '/task-detail', params: { id: task.id } })}
    >
      <View style={styles.taskHeader}>
        <View style={styles.badges}>
          <Badge label={task.priority} variant={getPriorityBadgeVariant(task.priority)} size="sm" />
          <Badge
            label={task.status.replace('_', ' ')}
            variant={getStatusBadgeVariant(task.status)}
            size="sm"
          />
        </View>
        <Text
          style={[
            styles.dueDate,
            {
              color:
                formatDueDate(task.dueDate) === 'Overdue' ? colors.error : colors.textSecondary,
            },
          ]}
        >
          {formatDueDate(task.dueDate)}
        </Text>
      </View>

      <Text style={[styles.taskTitle, { color: colors.text }]}>{task.title}</Text>
      <Text style={[styles.taskDescription, { color: colors.textSecondary }]} numberOfLines={2}>
        {task.description}
      </Text>

      <View style={styles.taskMeta}>
        <View style={styles.metaItem}>
          <IconSymbol name="location.fill" size={16} color={colors.textMuted} />
          <Text style={[styles.metaText, { color: colors.textSecondary }]}>
            {task.location.name}
          </Text>
        </View>
        <View style={styles.metaItem}>
          <IconSymbol name="clock.fill" size={16} color={colors.textMuted} />
          <Text style={[styles.metaText, { color: colors.textSecondary }]}>
            Assigned: {formatAssignedTime(task.createdAt)}
          </Text>
        </View>
        <View style={styles.metaItem}>
          <IconSymbol name="camera.fill" size={16} color={colors.textMuted} />
          <Text style={[styles.metaText, { color: colors.textSecondary }]}>{photoCount}</Text>
        </View>
      </View>

      {task.status !== 'pending' && (
        <View style={styles.progressSection}>
          <View style={styles.progressHeader}>
            <Text style={[styles.progressLabel, { color: colors.textMuted }]}>Progress</Text>
            <Text style={[styles.progressValue, { color: colors.text }]}>{task.progress}%</Text>
          </View>
          <ProgressBar
            progress={task.progress}
            height={6}
            variant={task.progress === 100 ? 'success' : 'primary'}
          />
        </View>
      )}

      <View style={styles.taskFooter}>
        <TouchableOpacity
          style={[styles.actionButton, { backgroundColor: colors.backgroundSecondary }]}
          onPress={() => router.push({ pathname: '/task-detail', params: { id: task.id } })}
        >
          <IconSymbol name="arrow.right" size={18} color={colors.primary} />
          <Text style={[styles.actionButtonText, { color: colors.primary }]}>View Details</Text>
        </TouchableOpacity>
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  taskCard: { marginBottom: Spacing.md },
  taskHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: Spacing.sm,
  },
  badges: { flexDirection: 'row', gap: Spacing.xs },
  dueDate: { fontSize: FontSizes.sm, fontWeight: FontWeights.medium },
  taskTitle: { fontSize: FontSizes.lg, fontWeight: FontWeights.bold, marginBottom: Spacing.xs },
  taskDescription: { fontSize: FontSizes.sm, marginBottom: Spacing.md, lineHeight: 20 },
  taskMeta: { gap: Spacing.xs, marginBottom: Spacing.sm },
  metaItem: { flexDirection: 'row', alignItems: 'center', gap: Spacing.xs },
  metaText: { fontSize: FontSizes.sm },
  progressSection: { marginTop: Spacing.sm },
  progressHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: Spacing.xs,
  },
  progressLabel: { fontSize: FontSizes.sm },
  progressValue: { fontSize: FontSizes.sm, fontWeight: FontWeights.bold },
  taskFooter: { marginTop: Spacing.md },
  actionButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.xs,
    paddingVertical: Spacing.sm,
    borderRadius: 8,
  },
  actionButtonText: { fontSize: FontSizes.sm, fontWeight: FontWeights.semibold },
});
