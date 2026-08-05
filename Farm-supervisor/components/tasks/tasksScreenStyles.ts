import {
  BorderRadius,
  Colors,
  FontSizes,
  FontWeights,
  Palette,
  Shadows,
  Spacing,
  Typography,
} from '@/constants/theme';
import { StyleSheet } from 'react-native';

export const MIN_TOUCH_SIZE = 44;

export const tasksScreenStyles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Palette.background,
  },

  loadingContainer: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    backgroundColor: "#F8FAFE",
  },

  loadingText: {
    marginTop: 16,
    fontSize: 16,
    color: "#666",
  },

  header: {
    backgroundColor: Colors.light.card,
    paddingTop: Spacing.md,
    paddingBottom: Spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: Colors.light.borderLight,
  },

  headerTop: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 16,
  },

  headerTitle: {
    ...Typography.title,
    color: Palette.textPrimary,
  },

  headerActions: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },

  quickCreateButton: {
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm,
    borderRadius: BorderRadius.full,
    backgroundColor: Colors.light.successLight,
    justifyContent: "center",
    minHeight: MIN_TOUCH_SIZE,
  },

  quickCreateText: {
    ...Typography.subtitle,
    fontSize: FontSizes.sm,
    color: Palette.primary,
  },

  createButton: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: Palette.primary,
    justifyContent: "center",
    alignItems: "center",
    minHeight: MIN_TOUCH_SIZE,
    minWidth: MIN_TOUCH_SIZE,
    ...Shadows.md,
  },

  plusIcon: {
    fontSize: 32,
    fontWeight: "300",
    color: "#FFFFFF",
    marginTop: -2,
  },

  searchContainer: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#F5F5F5",
    borderRadius: 12,
    paddingHorizontal: 16,
    marginBottom: 16,
  },

  searchInput: {
    flex: 1,
    paddingVertical: 12,
    paddingLeft: 12,
    fontSize: 16,
    color: "#333",
  },

  filterContainer: {
    flexDirection: "row",
  },

  filterTab: {
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm,
    marginRight: Spacing.sm,
    borderRadius: BorderRadius.full,
    backgroundColor: Colors.light.backgroundSecondary,
    minHeight: MIN_TOUCH_SIZE,
    justifyContent: "center",
  },

  filterTabActive: {
    backgroundColor: Palette.primary,
  },

  filterText: {
    ...Typography.subtitle,
    fontSize: FontSizes.sm,
    color: Palette.textSecondary,
  },

  filterTextActive: {
    color: "#FFFFFF",
  },

  listContainer: {
    padding: Spacing.lg,
    paddingBottom: 100,
  },

  pageAiSection: {
    marginBottom: 20,
    backgroundColor: "#F3E5F5",
    borderRadius: 16,
    padding: 16,
    borderLeftWidth: 4,
    borderLeftColor: "#9C27B0",
  },
  pageAiHeader: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 12,
  },
  pageAiIconContainer: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: "rgba(156, 39, 176, 0.2)",
    justifyContent: "center",
    alignItems: "center",
    marginRight: 12,
  },
  pageAiTitle: {
    fontSize: 16,
    fontWeight: "700",
    color: "#1A237E",
  },
  pageAiSubtitle: {
    fontSize: 13,
    color: "#666",
    marginTop: 2,
  },
  pageAiScroll: {
    marginHorizontal: -4,
  },
  pageAiWorkerCard: {
    width: 140,
    backgroundColor: "#FFFFFF",
    borderRadius: 12,
    padding: 12,
    marginRight: 12,
    borderWidth: 1,
    borderColor: "#E0E0E0",
  },
  pageAiTopCard: {
    borderColor: "#9C27B0",
    borderWidth: 2,
  },
  pageAiWorkerTop: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  pageAiWorkerName: {
    fontSize: 14,
    fontWeight: "600",
    color: "#1A237E",
    flex: 1,
  },
  pageAiBestBadge: {
    backgroundColor: "#9C27B0",
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
  },
  pageAiBestBadgeText: {
    fontSize: 10,
    fontWeight: "700",
    color: "#FFFFFF",
  },
  pageAiWorkerMeta: {
    flexDirection: "row",
    alignItems: "center",
    marginTop: 8,
    gap: 8,
  },
  pageAiWorkerScore: {
    fontSize: 14,
    fontWeight: "700",
    color: "#9C27B0",
  },
  pageAiWorkerTasks: {
    fontSize: 11,
    color: "#666",
  },
  pageAiWorkerAvail: {
    fontSize: 11,
    color: "#4CAF50",
    marginTop: 4,
  },

  taskCard: {
    backgroundColor: Colors.light.card,
    borderRadius: BorderRadius.lg,
    marginBottom: Spacing.md,
    ...Shadows.sm,
    borderWidth: 1,
    borderColor: Colors.light.borderLight,
    overflow: "hidden",
    padding: 0,
  },

  taskCardContent: {
    padding: Spacing.md,
  },

  deleteButton: {
    backgroundColor: "#F44336",
    width: 50,
    justifyContent: "center",
    alignItems: "center",
  },
  deleteButtonDisabled: {
    opacity: 0.6,
  },
  errorBanner: {
    marginBottom: 12,
    backgroundColor: "#FDECEC",
    borderColor: "#F5C2C0",
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  errorBannerText: {
    color: "#B42318",
    fontSize: 13,
    fontWeight: "600",
  },

  taskHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    marginBottom: 12,
  },
  taskHeaderModern: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    marginBottom: Spacing.xs,
    gap: Spacing.sm,
  },
  statusBadgeModern: {
    paddingHorizontal: Spacing.sm,
    paddingVertical: 4,
    borderRadius: BorderRadius.full,
    alignSelf: "flex-start",
  },
  taskSubRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: Spacing.sm,
  },
  taskSubtitle: {
    ...Typography.body,
    color: Palette.textSecondary,
    flex: 1,
    marginRight: Spacing.sm,
  },
  taskAssignedTime: {
    ...Typography.caption,
    color: Colors.light.textMuted,
  },

  taskTitleRow: {
    flex: 1,
    marginRight: 12,
  },

  taskTitle: {
    ...Typography.subtitle,
    color: Palette.textPrimary,
    marginBottom: Spacing.xs,
  },

  priorityBadge: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 12,
    alignSelf: "flex-start",
  },

  priorityText: {
    fontSize: 11,
    fontWeight: "bold",
    color: "#FFFFFF",
  },

  statusBadge: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 16,
  },

  statusText: {
    fontSize: 12,
    fontWeight: "600",
    color: "#FFFFFF",
  },

  taskDetails: {
    flexDirection: "row",
    marginBottom: 12,
  },

  taskDetailRow: {
    flexDirection: "row",
    alignItems: "center",
    flex: 1,
  },

  taskDetailText: {
    ...Typography.body,
    fontSize: FontSizes.sm,
    color: Palette.textSecondary,
    marginLeft: 6,
  },

  taskMeta: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 12,
  },
  taskMetaModern: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: Spacing.sm,
    marginBottom: Spacing.sm,
  },
  metaChip: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: Spacing.sm,
    paddingVertical: 6,
    borderRadius: BorderRadius.full,
    backgroundColor: Colors.light.backgroundSecondary,
    gap: 4,
  },
  metaChipText: {
    ...Typography.caption,
    color: Palette.textSecondary,
  },

  taskMetaItem: {
    flexDirection: "row",
    alignItems: "center",
  },

  taskMetaText: {
    ...Typography.caption,
    color: Colors.light.textMuted,
    marginLeft: 4,
  },

  progressContainer: {
    flexDirection: "row",
    alignItems: "center",
    marginTop: 12,
  },
  progressContainerModern: {
    marginBottom: Spacing.sm,
  },
  progressInfoRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 6,
  },
  progressLabel: {
    ...Typography.caption,
    color: Palette.textSecondary,
  },
  progressBarModern: {
    height: 8,
    width: "100%",
    borderRadius: BorderRadius.full,
    backgroundColor: Colors.light.backgroundSecondary,
    overflow: "hidden",
  },
  progressFillModern: {
    height: "100%",
    backgroundColor: Palette.primary,
    borderRadius: BorderRadius.full,
  },
  endorseButton: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    backgroundColor: "#00897B",
    borderRadius: BorderRadius.md,
    paddingVertical: Spacing.sm,
    marginBottom: Spacing.sm,
    minHeight: MIN_TOUCH_SIZE,
  },
  endorseButtonText: {
    ...Typography.subtitle,
    fontSize: FontSizes.sm,
    color: "#FFFFFF",
  },
  taskActionsRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: Spacing.sm,
  },
  viewDetailsButton: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    backgroundColor: Palette.primary,
    borderRadius: BorderRadius.md,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm,
    flex: 1,
    minHeight: MIN_TOUCH_SIZE,
  },
  viewDetailsText: {
    ...Typography.subtitle,
    fontSize: FontSizes.sm,
    color: "#FFFFFF",
  },
  deleteIconButton: {
    width: 36,
    height: 36,
    borderRadius: BorderRadius.md,
    borderWidth: 1,
    borderColor: Colors.light.errorLight,
    backgroundColor: "#FFFFFF",
    alignItems: "center",
    justifyContent: "center",
    minHeight: MIN_TOUCH_SIZE,
    minWidth: MIN_TOUCH_SIZE,
  },
  skeletonContainer: {
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.md,
  },
  taskSkeletonCard: {
    backgroundColor: Colors.light.card,
    borderRadius: BorderRadius.lg,
    borderWidth: 1,
    borderColor: Colors.light.borderLight,
    padding: Spacing.md,
    marginBottom: Spacing.md,
  },
  skeletonTitle: {
    height: 18,
    width: "70%",
    borderRadius: 8,
    backgroundColor: Colors.light.backgroundSecondary,
    marginBottom: Spacing.sm,
  },
  skeletonMetaRow: {
    flexDirection: "row",
    gap: Spacing.sm,
    marginBottom: Spacing.sm,
  },
  skeletonChip: {
    height: 24,
    width: 90,
    borderRadius: BorderRadius.full,
    backgroundColor: Colors.light.backgroundSecondary,
  },
  skeletonProgress: {
    height: 8,
    borderRadius: BorderRadius.full,
    backgroundColor: Colors.light.backgroundSecondary,
    marginBottom: Spacing.md,
  },
  skeletonButton: {
    height: MIN_TOUCH_SIZE,
    borderRadius: BorderRadius.md,
    backgroundColor: Colors.light.backgroundSecondary,
  },

  progressBar: {
    flex: 1,
    height: 6,
    backgroundColor: "#E0E0E0",
    borderRadius: 3,
    marginRight: 8,
  },

  progressFill: {
    height: "100%",
    backgroundColor: "#2196F3",
    borderRadius: 3,
  },

  progressText: {
    fontSize: 12,
    fontWeight: "600",
    color: "#2196F3",
  },

  emptyContainer: {
    alignItems: "center",
    paddingVertical: 60,
  },

  emptyText: {
    fontSize: 18,
    fontWeight: "600",
    color: "#666",
    marginTop: 16,
  },

  emptySubtext: {
    fontSize: 14,
    color: "#999",
    marginTop: 4,
  },

  // Modal Styles
  modalContainer: {
    flex: 1,
    backgroundColor: "#F8FAFE",
  },

  modalContent: {
    padding: 24,
  },

  modalHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 24,
  },

  closeButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: "#F5F5F5",
    justifyContent: "center",
    alignItems: "center",
  },

  modalTitle: {
    fontSize: 20,
    fontWeight: "bold",
    color: "#1A237E",
  },

  workerLoadingBox: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingVertical: 16,
    paddingHorizontal: 16,
    backgroundColor: "#F3E5F5",
    borderRadius: 12,
    marginBottom: 8,
  },
  workerLoadingText: {
    fontSize: 14,
    color: "#6A1B9A",
  },
  workerEmptyBox: {
    paddingVertical: 12,
    paddingHorizontal: 16,
    backgroundColor: "#f5f5f5",
    borderRadius: 8,
    marginBottom: 8,
  },
  workerEmptyText: {
    fontSize: 14,
    color: "#666",
  },
  label: {
    fontSize: 16,
    fontWeight: "600",
    color: "#333",
    marginBottom: 12,
    marginTop: 16,
  },

  optionsContainer: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 10,
  },

  assignWorkerHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 8,
  },
  aiRecBadge: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#F3E5F5",
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
    gap: 4,
  },
  aiRecBadgeText: {
    fontSize: 11,
    fontWeight: "600",
    color: "#9C27B0",
  },
  optionButtonAiTop: {
    borderColor: "#9C27B0",
    backgroundColor: "#FDF8FE",
  },
  workerOptionWithRec: {
    paddingVertical: 14,
  },
  workerOptionRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    flex: 1,
  },
  workerOptionLeft: {
    flex: 1,
    marginRight: 8,
  },
  aiRecText: {
    fontSize: 12,
    color: "#6A1B9A",
    marginTop: 4,
    lineHeight: 16,
    fontStyle: "italic",
  },
  aiTopChip: {
    backgroundColor: "#9C27B0",
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 6,
  },
  aiTopChipText: {
    fontSize: 11,
    fontWeight: "700",
    color: "#FFFFFF",
  },
  aiScoreText: {
    fontSize: 12,
    fontWeight: "600",
    color: "#9C27B0",
  },
  optionButton: {
    paddingHorizontal: 16,
    paddingVertical: 12,
    backgroundColor: "#F5F5F5",
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#E0E0E0",
  },

  optionButtonActive: {
    backgroundColor: "#2E7D32",
    borderColor: "#2E7D32",
  },

  optionText: {
    fontSize: 14,
    fontWeight: "500",
    color: "#333",
  },

  optionTextActive: {
    color: "#FFFFFF",
  },

  // AI Section
  aiSection: {
    marginTop: 20,
    backgroundColor: "#F3E5F5",
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: "#CE93D8",
  },

  aiHeader: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 16,
  },

  aiIconContainer: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: "#FFFFFF",
    justifyContent: "center",
    alignItems: "center",
    marginRight: 12,
  },

  aiTitle: {
    fontSize: 16,
    fontWeight: "bold",
    color: "#7B1FA2",
  },

  aiSubtitle: {
    fontSize: 12,
    color: "#9C27B0",
    marginTop: 2,
  },

  workerCard: {
    backgroundColor: "#FFFFFF",
    padding: 14,
    borderRadius: 12,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: "#E0E0E0",
  },

  workerCardSelected: {
    borderColor: "#2E7D32",
    borderWidth: 2,
    backgroundColor: "#E8F5E9",
  },

  topRecommendation: {
    borderColor: "#9C27B0",
    borderWidth: 2,
  },

  workerCardHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    marginBottom: 10,
  },

  workerNameRow: {
    flexDirection: "row",
    alignItems: "center",
    flex: 1,
  },

  workerName: {
    fontSize: 17,
    fontWeight: "bold",
    color: "#1A237E",
  },

  topBadge: {
    backgroundColor: "#9C27B0",
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 10,
    marginLeft: 8,
  },

  topBadgeText: {
    color: "#FFFFFF",
    fontSize: 10,
    fontWeight: "bold",
  },

  scoreContainer: {
    alignItems: "center",
    backgroundColor: "#F3E5F5",
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 10,
  },

  scoreLabel: {
    fontSize: 10,
    color: "#7B1FA2",
    fontWeight: "500",
  },

  scoreValue: {
    fontSize: 16,
    fontWeight: "bold",
    color: "#9C27B0",
  },

  workerMetrics: {
    flexDirection: "row",
    marginBottom: 8,
  },

  metricItem: {
    flex: 1,
  },

  metricLabel: {
    fontSize: 11,
    color: "#999",
    marginBottom: 2,
  },

  metricValue: {
    fontSize: 14,
    fontWeight: "600",
    color: "#333",
  },

  currentTasksContainer: {
    backgroundColor: "#FFF8E1",
    padding: 8,
    borderRadius: 8,
    marginTop: 4,
  },

  currentTasksLabel: {
    fontSize: 11,
    color: "#F57C00",
    fontWeight: "600",
  },

  currentTasksText: {
    fontSize: 12,
    color: "#E65100",
    marginTop: 2,
  },

  selectedIndicator: {
    flexDirection: "row",
    alignItems: "center",
    marginTop: 10,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: "#E0E0E0",
  },

  selectedText: {
    marginLeft: 6,
    color: "#2E7D32",
    fontWeight: "600",
    fontSize: 14,
  },

  summaryBox: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#E8F5E9",
    padding: 12,
    borderRadius: 10,
    marginTop: 12,
    gap: 8,
  },

  summaryText: {
    fontSize: 14,
    fontWeight: "600",
    color: "#2E7D32",
  },

  priorityContainer: {
    flexDirection: "row",
    gap: 12,
  },

  priorityButton: {
    flex: 1,
    paddingVertical: 14,
    borderRadius: 12,
    borderWidth: 2,
    alignItems: "center",
  },

  priorityButtonActive: {
    borderWidth: 2,
  },

  priorityButtonText: {
    fontSize: 15,
    fontWeight: "600",
    color: "#666",
  },

  priorityButtonTextActive: {
    color: "#FFFFFF",
  },

  dateInput: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#FFFFFF",
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#E0E0E0",
    paddingHorizontal: 16,
    paddingVertical: 14,
    gap: 12,
  },

  dateInputText: {
    fontSize: 15,
    color: "#333",
  },

  dateInputContainer: {
    backgroundColor: "#FFFFFF",
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#E0E0E0",
    paddingHorizontal: 16,
    paddingVertical: 14,
    marginBottom: 4,
  },

  datePickerButton: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#FFFFFF",
    borderRadius: 12,
    borderWidth: 2,
    borderColor: "#2E7D32",
    paddingHorizontal: 16,
    paddingVertical: 16,
    marginBottom: 8,
    gap: 12,
  },

  datePickerButtonText: {
    fontSize: 16,
    color: "#333",
    fontWeight: "500",
  },

  dateTextInput: {
    fontSize: 15,
    color: "#333",
  },

  dateDisplayText: {
    fontSize: 12,
    color: "#2E7D32",
    marginBottom: 12,
    marginLeft: 4,
  },

  placeholderText: {
    color: "#999",
  },

  createTaskButton: {
    backgroundColor: "#2E7D32",
    padding: 16,
    borderRadius: 12,
    alignItems: "center",
    marginTop: 24,
    flexDirection: "row",
    justifyContent: "center",
    gap: 8,
  },

  createTaskButtonText: {
    color: "#FFFFFF",
    fontSize: 17,
    fontWeight: "bold",
  },

  buttonDisabled: {
    opacity: 0.7,
  },

  cancelButton: {
    backgroundColor: "#F5F5F5",
    padding: 14,
    borderRadius: 12,
    alignItems: "center",
    marginTop: 12,
    borderWidth: 1,
    borderColor: "#E0E0E0",
  },

  cancelButtonText: {
    color: "#666666",
    fontSize: 16,
    fontWeight: "600",
  },
  blockContainer: {
    backgroundColor: "#FFFFFF",
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#E0E0E0",
    padding: 8,
  },

  blockItem: {
    paddingVertical: 14,
    paddingHorizontal: 16,
    borderBottomWidth: 1,
    borderBottomColor: "#F0F0F0",
  },

  blockItemActive: {
    backgroundColor: "#E8F5E9",
    borderRadius: 8,
  },

  blockText: {
    fontSize: 15,
    color: "#333",
  },

  blockTextActive: {
    color: "#2E7D32",
    fontWeight: "600",
  },
  verticalOptionsContainer: {
    flexDirection: "column",
    gap: 10,
  },
});
