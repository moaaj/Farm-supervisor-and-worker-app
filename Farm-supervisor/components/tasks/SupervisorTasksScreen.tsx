/**
 * Supervisor tasks tab: layout + composition only.
 * Data/realtime/filters via useSupervisorTasksScreen; UI in components/tasks/*.
 */
import { CreateTaskModal } from '@/components/tasks/CreateTaskModal';
import { PageRecommendedWorkersSection } from '@/components/tasks/PageRecommendedWorkersSection';
import { SupervisorTaskCard } from '@/components/tasks/SupervisorTaskCard';
import { TaskListSkeleton } from '@/components/tasks/TaskListSkeleton';
import { TasksScreenHeader } from '@/components/tasks/TasksScreenHeader';
import { tasksScreenStyles as styles } from '@/components/tasks/tasksScreenStyles';
import { Spacing } from '@/constants/theme';
import { useResponsiveWindow } from '@/hooks/use-responsive-window';
import { useSupervisorTasksScreen } from '@/hooks/useSupervisorTasksScreen';
import type { Task } from '@/services/taskService';
import { IconSymbol } from '@/components/ui/icon-symbol';
import { useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import React, { useCallback } from 'react';
import {
  FlatList,
  Platform,
  RefreshControl,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

export function SupervisorTasksScreen() {
  const router = useRouter();
  const responsive = useResponsiveWindow();
  const screenWidth = responsive.width;
  const isSmallScreen = screenWidth < 360;
  const isLargeScreen = responsive.isTablet || screenWidth >= 768;
  const horizontalPadding = isSmallScreen
    ? Spacing.sm
    : isLargeScreen
      ? responsive.isLandscape
        ? 32
        : 28
      : responsive.isLandscape
        ? Spacing.md
        : Spacing.lg;
  const aiCardWidth = Math.min(
    220,
    Math.max(136, Math.round(screenWidth * (responsive.isLandscape ? 0.28 : 0.35))),
  );
  const headerTitleSize = isSmallScreen ? 22 : responsive.isLandscape ? 24 : 28;
  const modalHorizontalPadding = isSmallScreen ? Spacing.sm : Spacing.lg;

  const {
    tasks,
    filteredTasks,
    workers,
    loading,
    refreshing,
    screenError,
    workersError,
    pageRecommendedWorkers,
    tasksLoading,
    onRefresh,
    searchQuery,
    setSearchQuery,
    selectedFilter,
    setSelectedFilter,
    showCreateModal,
    createForm,
    handleCreateTask,
    openCreateModal,
    openCreateModalWithWorker,
    closeCreateModal,
    deletingTaskIds,
    handleDeleteTask,
    endorsingTaskIds,
    handleEndorseTask,
  } = useSupervisorTasksScreen();

  const renderTaskCard = useCallback(
    ({ item }: { item: Task }) => (
      <SupervisorTaskCard
        task={item}
        deleting={!!deletingTaskIds[item.id]}
        onDelete={handleDeleteTask}
        endorsing={!!endorsingTaskIds[item.id]}
        onEndorse={handleEndorseTask}
      />
    ),
    [deletingTaskIds, handleDeleteTask, endorsingTaskIds, handleEndorseTask],
  );

  const keyExtractor = useCallback((item: Task) => item.id.toString(), []);

  if (loading || (tasksLoading && tasks.length === 0)) {
    return <TaskListSkeleton />;
  }

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar style="dark" />

      <TasksScreenHeader
        horizontalPadding={horizontalPadding}
        headerTitleSize={headerTitleSize}
        searchQuery={searchQuery}
        selectedFilter={selectedFilter}
        screenError={screenError}
        submitting={createForm.submitting}
        onSearchChange={setSearchQuery}
        onFilterChange={setSelectedFilter}
        onQuickCreate={() => router.push('/create-task')}
        onOpenCreateModal={() => openCreateModal(pageRecommendedWorkers)}
      />

      <FlatList
        data={filteredTasks}
        renderItem={renderTaskCard}
        keyExtractor={keyExtractor}
        contentContainerStyle={[
          styles.listContainer,
          { paddingHorizontal: horizontalPadding },
        ]}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        decelerationRate={Platform.OS === 'ios' ? 'normal' : 0.98}
        initialNumToRender={8}
        maxToRenderPerBatch={10}
        windowSize={7}
        removeClippedSubviews={Platform.OS !== 'web'}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            colors={['#2E7D32']}
            tintColor="#2E7D32"
          />
        }
        ListHeaderComponent={
          <PageRecommendedWorkersSection
            workers={pageRecommendedWorkers}
            cardWidth={aiCardWidth}
            onSelectWorker={(worker) =>
              openCreateModalWithWorker(worker, pageRecommendedWorkers)
            }
          />
        }
        ListEmptyComponent={
          <View style={styles.emptyContainer}>
            <IconSymbol name="tray.fill" size={48} color="#CCC" />
            <Text style={styles.emptyText}>No tasks found</Text>
            <Text style={styles.emptySubtext}>
              {searchQuery.trim()
                ? 'Try a different search or status filter'
                : 'Create a new task to get started'}
            </Text>
          </View>
        }
      />

      <CreateTaskModal
        visible={showCreateModal}
        modalHorizontalPadding={modalHorizontalPadding}
        workers={workers}
        workersError={workersError}
        form={createForm}
        onClose={closeCreateModal}
        onSubmit={handleCreateTask}
      />
    </SafeAreaView>
  );
}

export default SupervisorTasksScreen;
