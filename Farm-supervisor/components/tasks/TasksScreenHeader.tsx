import { IconSymbol } from '@/components/ui/icon-symbol';
import { TASK_STATUS_FILTERS } from '@/constants/taskForm';
import React from 'react';
import { ScrollView, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { tasksScreenStyles as styles } from './tasksScreenStyles';

interface TasksScreenHeaderProps {
  horizontalPadding: number;
  headerTitleSize: number;
  searchQuery: string;
  selectedFilter: string;
  screenError: string | null;
  submitting: boolean;
  onSearchChange: (query: string) => void;
  onFilterChange: (filter: string) => void;
  onQuickCreate: () => void;
  onOpenCreateModal: () => void;
}

export function TasksScreenHeader({
  horizontalPadding,
  headerTitleSize,
  searchQuery,
  selectedFilter,
  screenError,
  submitting,
  onSearchChange,
  onFilterChange,
  onQuickCreate,
  onOpenCreateModal,
}: TasksScreenHeaderProps) {
  return (
    <View style={[styles.header, { paddingHorizontal: horizontalPadding }]}>
      <View style={styles.headerTop}>
        <Text style={[styles.headerTitle, { fontSize: headerTitleSize }]}>
          Tasks
        </Text>
        <View style={styles.headerActions}>
          <TouchableOpacity
            style={[styles.quickCreateButton, submitting && styles.buttonDisabled]}
            onPress={onQuickCreate}
            disabled={submitting}
            activeOpacity={0.8}
          >
            <Text style={styles.quickCreateText}>Quick</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.createButton, submitting && styles.buttonDisabled]}
            onPress={onOpenCreateModal}
            disabled={submitting}
            activeOpacity={0.8}
          >
            <Text style={styles.plusIcon}>+</Text>
          </TouchableOpacity>
        </View>
      </View>

      {screenError ? (
        <View style={styles.errorBanner}>
          <Text style={styles.errorBannerText}>{screenError}</Text>
        </View>
      ) : null}

      <View style={styles.searchContainer}>
        <IconSymbol name="magnifyingglass" size={20} color="#666666" />
        <TextInput
          style={styles.searchInput}
          placeholder="Search tasks"
          placeholderTextColor="#999999"
          value={searchQuery}
          onChangeText={onSearchChange}
        />
      </View>

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={styles.filterContainer}
      >
        {TASK_STATUS_FILTERS.map((filter) => (
          <TouchableOpacity
            key={filter}
            style={[
              styles.filterTab,
              selectedFilter === filter && styles.filterTabActive,
            ]}
            onPress={() => onFilterChange(filter)}
            activeOpacity={0.85}
          >
            <Text
              style={[
                styles.filterText,
                selectedFilter === filter && styles.filterTextActive,
              ]}
            >
              {filter}
            </Text>
          </TouchableOpacity>
        ))}
      </ScrollView>
    </View>
  );
}
