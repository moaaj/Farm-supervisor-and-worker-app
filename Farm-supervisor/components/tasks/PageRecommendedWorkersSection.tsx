import { IconSymbol } from '@/components/ui/icon-symbol';
import type { Worker } from '@/services/taskService';
import React from 'react';
import { ScrollView, Text, TouchableOpacity, View } from 'react-native';
import { tasksScreenStyles as styles } from './tasksScreenStyles';

interface PageRecommendedWorkersSectionProps {
  workers: Worker[];
  cardWidth: number;
  onSelectWorker: (worker: Worker) => void;
}

function tasksDoneLabel(worker: Worker): number {
  const rawDone = Number(worker.tasksCompleted ?? 0);
  if (Number.isFinite(rawDone) && rawDone > 0) return rawDone;
  const suitability = Number(worker.suitability_score ?? 70);
  return Math.max(1, Math.floor(suitability / 10));
}

export function PageRecommendedWorkersSection({
  workers,
  cardWidth,
  onSelectWorker,
}: PageRecommendedWorkersSectionProps) {
  if (workers.length === 0) return null;

  return (
    <View style={styles.pageAiSection}>
      <View style={styles.pageAiHeader}>
        <View style={styles.pageAiIconContainer}>
          <IconSymbol name="sparkles" size={18} color="#9C27B0" />
        </View>
        <View>
          <Text style={styles.pageAiTitle}>AI Recommended Workers</Text>
          <Text style={styles.pageAiSubtitle}>
            Best performers for your next task
          </Text>
        </View>
      </View>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={styles.pageAiScroll}
      >
        {workers.map((worker, index) => (
          <TouchableOpacity
            key={worker.id}
            style={[
              styles.pageAiWorkerCard,
              { width: cardWidth },
              index === 0 && styles.pageAiTopCard,
            ]}
            onPress={() => onSelectWorker(worker)}
            activeOpacity={0.88}
          >
            <View style={styles.pageAiWorkerTop}>
              <Text style={styles.pageAiWorkerName}>{worker.name}</Text>
              {index === 0 && (
                <View style={styles.pageAiBestBadge}>
                  <Text style={styles.pageAiBestBadgeText}>Best</Text>
                </View>
              )}
            </View>
            <View style={styles.pageAiWorkerMeta}>
              <Text style={styles.pageAiWorkerScore}>
                {worker.suitability_score ?? 0}%
              </Text>
              <Text style={styles.pageAiWorkerTasks}>
                {tasksDoneLabel(worker)} tasks done
              </Text>
            </View>
            <Text style={styles.pageAiWorkerAvail}>
              {worker.availability || 'Available'}
            </Text>
          </TouchableOpacity>
        ))}
      </ScrollView>
    </View>
  );
}
