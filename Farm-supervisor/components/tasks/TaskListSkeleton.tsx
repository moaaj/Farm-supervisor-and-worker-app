import React from 'react';
import { ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { tasksScreenStyles as styles } from './tasksScreenStyles';

function TaskSkeletonCard() {
  return (
    <View style={styles.taskSkeletonCard}>
      <View style={styles.skeletonTitle} />
      <View style={styles.skeletonMetaRow}>
        <View style={styles.skeletonChip} />
        <View style={styles.skeletonChip} />
      </View>
      <View style={styles.skeletonProgress} />
      <View style={styles.skeletonButton} />
    </View>
  );
}

export function TaskListSkeleton() {
  return (
    <SafeAreaView style={styles.loadingContainer}>
      <ScrollView
        contentContainerStyle={styles.skeletonContainer}
        showsVerticalScrollIndicator={false}
      >
        {Array.from({ length: 4 }).map((_, idx) => (
          <TaskSkeletonCard key={`skeleton-${idx}`} />
        ))}
      </ScrollView>
    </SafeAreaView>
  );
}
