import { IconSymbol } from '@/components/ui/icon-symbol';
import { TASK_SUBTYPES, TASK_TYPES } from '@/constants/taskForm';
import type { useCreateTaskForm } from '@/hooks/useCreateTaskForm';
import type { Asset, Worker } from '@/services/taskService';
import { getPriorityColor } from '@/utils/taskFilters';
import DateTimePicker, { DateTimePickerEvent } from '@react-native-community/datetimepicker';
import React from 'react';
import {
  ActivityIndicator,
  Modal,
  Platform,
  ScrollView,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { tasksScreenStyles as styles } from './tasksScreenStyles';

type CreateTaskForm = ReturnType<typeof useCreateTaskForm>;

interface CreateTaskModalProps {
  visible: boolean;
  modalHorizontalPadding: number;
  workers: Worker[];
  assets: Asset[];
  workersError: string | null;
  form: CreateTaskForm;
  onClose: () => void;
  onSubmit: () => void;
}

export function CreateTaskModal({
  visible,
  modalHorizontalPadding,
  workers,
  assets,
  workersError,
  form,
  onClose,
  onSubmit,
}: CreateTaskModalProps) {
  const {
    taskType,
    taskSubType,
    priority,
    startDate,
    endDate,
    phases,
    phasesLoading,
    phaseBlocks,
    selectedPhase,
    canopyAssets,
    canopyAssetsLoading,
    selectedArea,
    selectedAsset,
    recommendedWorkers,
    recommendedWorkersLoading,
    selectedWorkers,
    submitting,
    showStartDatePicker,
    showEndDatePicker,
    setPriority,
    setStartDate,
    setEndDate,
    setSelectedArea,
    setSelectedAsset,
    setShowStartDatePicker,
    setShowEndDatePicker,
    handleSelectPhase,
    toggleWorker,
    handleTaskTypeSelect,
    handleTaskSubtypeSelect,
  } = form;

  const isWorkerSelected = (worker: Worker) =>
    selectedWorkers.some((w) => w.id === worker.id);

  // Prefer CanopyNet assets; fall back to the farm asset list if unavailable.
  const assetOptions = canopyAssets.length > 0 ? canopyAssets : assets;

  return (<Modal visible={visible} animationType="slide">
        <SafeAreaView style={styles.modalContainer}>
          <ScrollView
            contentContainerStyle={[
              styles.modalContent,
              { paddingHorizontal: modalHorizontalPadding },
            ]}
            keyboardShouldPersistTaps="handled"
            nestedScrollEnabled
          >
            {/* Header */}
            <View style={styles.modalHeader}>
              <TouchableOpacity
                style={styles.closeButton}
                onPress={() => {
                  onClose();
                }}
              >
                <IconSymbol name="chevron.left" size={24} color="#666" />
              </TouchableOpacity>
              <Text style={styles.modalTitle}>Create & Assign Task</Text>
              <View style={{ width: 40 }} />
            </View>

            {/* Task Type */}
            <Text style={styles.label}>Task Type </Text>
            <View style={styles.verticalOptionsContainer}>
              {TASK_TYPES.map((type) => (
                <TouchableOpacity
                  key={type}
                  style={[
                    styles.optionButton,
                    taskType === type && styles.optionButtonActive,
                  ]}
                  onPress={() => handleTaskTypeSelect(type)}
                >
                  <Text
                    style={[
                      styles.optionText,
                      taskType === type && styles.optionTextActive,
                    ]}
                  >
                    {type}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>

            {/* Task Subtype */}
            {taskType && TASK_SUBTYPES[taskType] && (
              <>
                <Text style={styles.label}>Task Detail </Text>
                <View style={styles.verticalOptionsContainer}>
                  {TASK_SUBTYPES[taskType].map((sub) => (
                    <TouchableOpacity
                      key={sub}
                      style={[
                        styles.optionButton,
                        taskSubType === sub && styles.optionButtonActive,
                      ]}
                      onPress={() => handleTaskSubtypeSelect(sub)}
                    >
                      <Text
                        style={[
                          styles.optionText,
                          taskSubType === sub && styles.optionTextActive,
                        ]}
                      >
                        {sub}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </View>
              </>
            )}

            {/* Assign to Workers - AI recommendations for this specific task */}
            <View style={styles.assignWorkerHeader}>
              <Text style={styles.label}>
                Assign to Workers
                {selectedWorkers.length > 0 ? ` (${selectedWorkers.length})` : ''}
              </Text>
              {(recommendedWorkers.length > 0 || recommendedWorkersLoading) && (
                <View style={styles.aiRecBadge}>
                  <IconSymbol name="sparkles" size={12} color="#9C27B0" />
                  <Text style={styles.aiRecBadgeText}>
                    {recommendedWorkersLoading
                      ? "Loading..."
                      : "AI Recommended"}
                  </Text>
                </View>
              )}
            </View>
            {recommendedWorkersLoading ? (
              <View style={styles.workerLoadingBox}>
                <ActivityIndicator size="small" color="#9C27B0" />
                <Text style={styles.workerLoadingText}>
                  Getting AI recommendations for this task...
                </Text>
              </View>
            ) : workers.length === 0 && recommendedWorkers.length === 0 ? (
              <View style={styles.workerEmptyBox}>
                <Text style={styles.workerEmptyText}>
                  {workersError ||
                    "No workers available. Add workers in the Workers tab first."}
                </Text>
              </View>
            ) : (
              <View style={styles.verticalOptionsContainer}>
                {(recommendedWorkers.length > 0
                  ? recommendedWorkers
                  : workers
                ).map((worker, index) => {
                  const checked = isWorkerSelected(worker);
                  return (
                  <TouchableOpacity
                    key={worker.id}
                    style={[
                      styles.optionButton,
                      checked && styles.optionButtonActive,
                      recommendedWorkers.length > 0 &&
                        index === 0 &&
                        styles.optionButtonAiTop,
                      recommendedWorkers.length > 0 &&
                        styles.workerOptionWithRec,
                    ]}
                    onPress={() => toggleWorker(worker)}
                  >
                    <View style={styles.workerOptionRow}>
                      <View style={styles.workerOptionLeft}>
                        <Text
                          style={[
                            styles.optionText,
                            checked && styles.optionTextActive,
                          ]}
                        >
                          {checked ? '☑ ' : '☐ '}
                          {worker.name}
                        </Text>
                        {recommendedWorkers.length > 0 &&
                          worker.ai_recommendation && (
                            <Text style={styles.aiRecText} numberOfLines={2}>
                              {worker.ai_recommendation}
                            </Text>
                          )}
                      </View>
                      {recommendedWorkers.length > 0 && index === 0 && (
                        <View style={styles.aiTopChip}>
                          <Text style={styles.aiTopChipText}>Best</Text>
                        </View>
                      )}
                      {recommendedWorkers.length > 0 && index > 0 && (
                        <Text style={styles.aiScoreText}>
                          {worker.suitability_score ?? 0}%
                        </Text>
                      )}
                    </View>
                  </TouchableOpacity>
                  );
                })}
              </View>
            )}

            {/* Selected Workers Summary */}
            {selectedWorkers.length > 0 && (
              <View style={styles.summaryBox}>
                <IconSymbol name="person.fill" size={16} color="#2E7D32" />
                <Text style={styles.summaryText}>
                  {selectedWorkers.length === 1
                    ? `Assigned to: ${selectedWorkers[0].name}`
                    : `Assigned to ${selectedWorkers.length}: ${selectedWorkers
                        .map((w) => w.name)
                        .join(', ')}`}
                </Text>
              </View>
            )}

            {/* Priority */}
            <Text style={styles.label}>Priority </Text>
            <View style={styles.priorityContainer}>
              {(["Low", "Medium", "High"] as const).map((p) => (
                <TouchableOpacity
                  key={p}
                  style={[
                    styles.priorityButton,
                    priority === p && styles.priorityButtonActive,
                    { borderColor: getPriorityColor(p) },
                    priority === p && { backgroundColor: getPriorityColor(p) },
                  ]}
                  onPress={() => setPriority(p)}
                >
                  <Text
                    style={[
                      styles.priorityButtonText,
                      priority === p && styles.priorityButtonTextActive,
                    ]}
                  >
                    {p}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>

            {/* Start Date */}
            <Text style={styles.label}>Start Date </Text>
            {Platform.OS === "web" ? (
              <View style={styles.dateInputContainer}>
                <input
                  type="date"
                  value={startDate ? startDate.toISOString().split("T")[0] : ""}
                  onChange={(e) => {
                    const value = e.target.value;
                    if (value) {
                      const date = new Date(value + "T00:00:00");
                      if (!isNaN(date.getTime())) {
                        setStartDate(date);
                      }
                    } else {
                      setStartDate(null);
                    }
                  }}
                  style={{
                    width: "100%",
                    padding: 14,
                    fontSize: 16,
                    border: "none",
                    outline: "none",
                    backgroundColor: "transparent",
                    color: "#333",
                    cursor: "pointer",
                  }}
                />
              </View>
            ) : (
              <>
                <TouchableOpacity
                  style={styles.datePickerButton}
                  onPress={() => setShowStartDatePicker(true)}
                >
                  <IconSymbol name="calendar" size={20} color="#2E7D32" />
                  <Text
                    style={[
                      styles.datePickerButtonText,
                      !startDate && styles.placeholderText,
                    ]}
                  >
                    {startDate
                      ? startDate.toLocaleDateString("en-US", {
                          weekday: "short",
                          year: "numeric",
                          month: "short",
                          day: "numeric",
                        })
                      : "Select start date"}
                  </Text>
                </TouchableOpacity>
                {showStartDatePicker && (
                  <DateTimePicker
                    value={startDate || new Date()}
                    mode="date"
                    display={Platform.OS === "ios" ? "spinner" : "default"}
                    onChange={(
                      event: DateTimePickerEvent,
                      selectedDate?: Date,
                    ) => {
                      setShowStartDatePicker(Platform.OS === "ios");
                      if (event.type === "set" && selectedDate) {
                        setStartDate(selectedDate);
                        // Reset end date if it's before start date
                        if (endDate && selectedDate > endDate) {
                          setEndDate(null);
                        }
                      }
                    }}
                    minimumDate={new Date()}
                  />
                )}
              </>
            )}
            {startDate && Platform.OS === "web" && (
              <Text style={styles.dateDisplayText}>
                âœ“{" "}
                {startDate.toLocaleDateString("en-US", {
                  weekday: "short",
                  year: "numeric",
                  month: "short",
                  day: "numeric",
                })}
              </Text>
            )}

            {/* End Date */}
            <Text style={styles.label}>End Date </Text>
            {Platform.OS === "web" ? (
              <View style={styles.dateInputContainer}>
                <input
                  type="date"
                  value={endDate ? endDate.toISOString().split("T")[0] : ""}
                  onChange={(e) => {
                    const value = e.target.value;
                    if (value) {
                      const date = new Date(value + "T00:00:00");
                      if (!isNaN(date.getTime())) {
                        setEndDate(date);
                      }
                    } else {
                      setEndDate(null);
                    }
                  }}
                  min={
                    startDate
                      ? startDate.toISOString().split("T")[0]
                      : undefined
                  }
                  style={{
                    width: "100%",
                    padding: 14,
                    fontSize: 16,
                    border: "none",
                    outline: "none",
                    backgroundColor: "transparent",
                    color: "#333",
                    cursor: "pointer",
                  }}
                />
              </View>
            ) : (
              <>
                <TouchableOpacity
                  style={styles.datePickerButton}
                  onPress={() => setShowEndDatePicker(true)}
                >
                  <IconSymbol name="calendar" size={20} color="#2E7D32" />
                  <Text
                    style={[
                      styles.datePickerButtonText,
                      !endDate && styles.placeholderText,
                    ]}
                  >
                    {endDate
                      ? endDate.toLocaleDateString("en-US", {
                          weekday: "short",
                          year: "numeric",
                          month: "short",
                          day: "numeric",
                        })
                      : "Select end date"}
                  </Text>
                </TouchableOpacity>
                {showEndDatePicker && (
                  <DateTimePicker
                    value={endDate || startDate || new Date()}
                    mode="date"
                    display={Platform.OS === "ios" ? "spinner" : "default"}
                    onChange={(
                      event: DateTimePickerEvent,
                      selectedDate?: Date,
                    ) => {
                      setShowEndDatePicker(Platform.OS === "ios");
                      if (event.type === "set" && selectedDate) {
                        setEndDate(selectedDate);
                      }
                    }}
                    minimumDate={startDate || new Date()}
                  />
                )}
              </>
            )}
            {endDate && Platform.OS === "web" && (
              <Text style={styles.dateDisplayText}>
                âœ“{" "}
                {endDate.toLocaleDateString("en-US", {
                  weekday: "short",
                  year: "numeric",
                  month: "short",
                  day: "numeric",
                })}
              </Text>
            )}

            {/* Phase (CanopyNet) */}
            <Text style={styles.label}>Phase </Text>
            {phasesLoading ? (
              <View style={styles.workerLoadingBox}>
                <ActivityIndicator size="small" color="#2E7D32" />
                <Text style={styles.workerLoadingText}>Loading phases…</Text>
              </View>
            ) : phases.length === 0 ? (
              <View style={styles.workerEmptyBox}>
                <Text style={styles.workerEmptyText}>
                  No phases available. Check CanopyNet connection.
                </Text>
              </View>
            ) : (
              <View style={styles.verticalOptionsContainer}>
                {phases.map((phase) => (
                  <TouchableOpacity
                    key={phase.id}
                    style={[
                      styles.optionButton,
                      selectedPhase?.id === phase.id && styles.optionButtonActive,
                    ]}
                    onPress={() => handleSelectPhase(phase)}
                  >
                    <Text
                      style={[
                        styles.optionText,
                        selectedPhase?.id === phase.id && styles.optionTextActive,
                      ]}
                    >
                      {phase.name}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>
            )}

            {/* Area / Block (within selected phase) */}
            {selectedPhase && (
              <>
                <Text style={styles.label}>Area / Block </Text>
                {phaseBlocks.length === 0 ? (
                  <View style={styles.workerEmptyBox}>
                    <Text style={styles.workerEmptyText}>
                      No blocks in {selectedPhase.name}.
                    </Text>
                  </View>
                ) : (
                  <View style={styles.blockContainer}>
                    <ScrollView
                      style={{ maxHeight: 200 }}
                      showsVerticalScrollIndicator
                      nestedScrollEnabled
                    >
                      {phaseBlocks.map((block) => (
                        <TouchableOpacity
                          key={block.id}
                          style={[
                            styles.blockItem,
                            selectedArea?.id === block.id &&
                              styles.blockItemActive,
                          ]}
                          onPress={() => setSelectedArea(block)}
                        >
                          <Text
                            style={[
                              styles.blockText,
                              selectedArea?.id === block.id &&
                                styles.blockTextActive,
                            ]}
                          >
                            {block.name}
                          </Text>
                        </TouchableOpacity>
                      ))}
                    </ScrollView>
                  </View>
                )}
              </>
            )}

            {/* Asset / Equipment (from CanopyNet) */}
            <Text style={styles.label}>Asset / Equipment </Text>
            {canopyAssetsLoading ? (
              <View style={styles.workerLoadingBox}>
                <ActivityIndicator size="small" color="#2E7D32" />
                <Text style={styles.workerLoadingText}>Loading equipment…</Text>
              </View>
            ) : assetOptions.length === 0 ? (
              <View style={styles.workerEmptyBox}>
                <Text style={styles.workerEmptyText}>
                  No assets available. Check CanopyNet connection.
                </Text>
              </View>
            ) : (
              <View style={styles.verticalOptionsContainer}>
                {assetOptions.map((asset) => (
                  <TouchableOpacity
                    key={asset.id}
                    style={[
                      styles.optionButton,
                      selectedAsset?.id === asset.id && styles.optionButtonActive,
                    ]}
                    onPress={() => setSelectedAsset(asset)}
                  >
                    <Text
                      style={[
                        styles.optionText,
                        selectedAsset?.id === asset.id && styles.optionTextActive,
                      ]}
                    >
                      {asset.name}
                      {asset.type ? `  ·  ${asset.type}` : ''}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>
            )}

            {/* Selected Asset Summary */}
            {selectedAsset && (
              <View style={styles.summaryBox}>
                <IconSymbol name="wrench.fill" size={16} color="#2E7D32" />
                <Text style={styles.summaryText}>
                  Using: {selectedAsset.name}
                </Text>
              </View>
            )}

            {/* Create Button */}
            <TouchableOpacity
              style={[
                styles.createTaskButton,
                submitting && styles.buttonDisabled,
              ]}
              onPress={onSubmit}
              disabled={submitting}
            >
              {submitting ? (
                <ActivityIndicator color="#FFFFFF" />
              ) : (
                <>
                  <IconSymbol
                    name="checkmark.circle.fill"
                    size={20}
                    color="#FFFFFF"
                  />
                  <Text style={styles.createTaskButtonText}>
                    Create & Assign Task
                  </Text>
                </>
              )}
            </TouchableOpacity>

            {/* Cancel Button */}
            <TouchableOpacity
              style={styles.cancelButton}
              onPress={() => {
                onClose();
              }}
            >
              <Text style={styles.cancelButtonText}>Cancel</Text>
            </TouchableOpacity>

            <View style={{ height: 40 }} />
          </ScrollView>
        </SafeAreaView>
      </Modal>
  );
}
