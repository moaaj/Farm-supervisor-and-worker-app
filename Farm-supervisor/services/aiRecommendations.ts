// AI Recommendations Service
// This service simulates AI-powered recommendations for the supervisor app

export interface Recommendation {
  id: string;
  type:
    | "task_assignment"
    | "maintenance"
    | "optimization"
    | "alert"
    | "productivity";
  title: string;
  description: string;
  priority: "high" | "medium" | "low";
  confidence: number; // 0-100
  impact: "high" | "medium" | "low";
  category: string;
  actionable: boolean;
  estimatedSavings?: string;
  timeToImplement?: string;
  relatedEntities: {
    workers?: string[];
    assets?: string[];
    areas?: string[];
    tasks?: string[];
  };
  aiInsight: string;
  createdAt: string;
}

export interface AIAnalytics {
  totalRecommendations: number;
  implementedRecommendations: number;
  potentialSavings: string;
  efficiencyGain: number;
  lastAnalysis: string;
}

class AIRecommendationService {
  private mockRecommendations: Recommendation[] = [];

  private mockAnalytics: AIAnalytics = {
    totalRecommendations: 0,
    implementedRecommendations: 0,
    potentialSavings: "$0",
    efficiencyGain: 0,
    lastAnalysis: new Date().toISOString(),
  };

  constructor() {
    // Seed some sensible mock recommendations so UI shows meaningful data
    const now = new Date();
    const base: Recommendation[] = [
      {
        id: "rec-1",
        type: "task_assignment",
        title: "Assign extra harvester",
        description:
          "Recommend assigning an additional harvester to Block A to meet expected throughput.",
        priority: "high",
        confidence: 88,
        impact: "high",
        category: "operations",
        actionable: true,
        estimatedSavings: "$120/day",
        timeToImplement: "1 day",
        relatedEntities: { workers: ["1", "2"], areas: ["Block A"] },
        aiInsight: "Predicted throughput drop without extra resource",
        createdAt: now.toISOString(),
      },
      {
        id: "rec-2",
        type: "maintenance",
        title: "Schedule sprayer maintenance",
        description:
          "Sprayer S-03 shows signs of heavy use; schedule preventive maintenance to avoid downtime.",
        priority: "medium",
        confidence: 72,
        impact: "medium",
        category: "maintenance",
        actionable: true,
        estimatedSavings: "$40/day",
        timeToImplement: "2 days",
        relatedEntities: { assets: ["3"] },
        aiInsight: "Usage hours exceeded threshold",
        createdAt: now.toISOString(),
      },
      {
        id: "rec-3",
        type: "optimization",
        title: "Adjust irrigation schedule",
        description:
          "Shift irrigation by 2 hours to reduce overlap with peak evaporation periods.",
        priority: "high",
        confidence: 80,
        impact: "high",
        category: "efficiency",
        actionable: true,
        estimatedSavings: "$60/week",
        timeToImplement: "30 minutes",
        relatedEntities: { areas: ["Block B"] },
        aiInsight: "Weather and soil moisture forecast support shift",
        createdAt: now.toISOString(),
      },
    ];

    this.mockRecommendations = base;
    this.mockAnalytics = {
      totalRecommendations: this.mockRecommendations.length,
      implementedRecommendations: 0,
      potentialSavings: "$220/day",
      efficiencyGain: 5,
      lastAnalysis: now.toISOString(),
    };
  }

  /**
   * Get all AI recommendations
   */
  async getRecommendations(filters?: {
    type?: string;
    priority?: string;
    category?: string;
  }): Promise<Recommendation[]> {
    // Simulate API delay
    await new Promise((resolve) => setTimeout(resolve, 800));

    let filtered = [...this.mockRecommendations];

    if (filters?.type) {
      filtered = filtered.filter((rec) => rec.type === filters.type);
    }
    if (filters?.priority) {
      filtered = filtered.filter((rec) => rec.priority === filters.priority);
    }
    if (filters?.category) {
      filtered = filtered.filter((rec) => rec.category === filters.category);
    }

    return filtered.sort((a, b) => {
      // Sort by priority (high -> medium -> low) then by confidence
      const priorityOrder = { high: 3, medium: 2, low: 1 };
      const aPriority = priorityOrder[a.priority];
      const bPriority = priorityOrder[b.priority];

      if (aPriority !== bPriority) {
        return bPriority - aPriority;
      }
      return b.confidence - a.confidence;
    });
  }

  /**
   * Get AI analytics summary
   */
  async getAnalytics(): Promise<AIAnalytics> {
    await new Promise((resolve) => setTimeout(resolve, 500));
    return this.mockAnalytics;
  }

  /**
   * Get recommendations for specific entity
   */
  async getRecommendationsForEntity(
    entityType: "worker" | "asset" | "area" | "task",
    entityId: string,
  ): Promise<Recommendation[]> {
    await new Promise((resolve) => setTimeout(resolve, 600));

    return this.mockRecommendations.filter((rec) => {
      const entities = rec.relatedEntities;
      switch (entityType) {
        case "worker":
          return entities.workers?.includes(entityId);
        case "asset":
          return entities.assets?.includes(entityId);
        case "area":
          return entities.areas?.includes(entityId);
        case "task":
          return entities.tasks?.includes(entityId);
        default:
          return false;
      }
    });
  }

  /**
   * Mark recommendation as implemented
   */
  async implementRecommendation(recommendationId: string): Promise<boolean> {
    await new Promise((resolve) => setTimeout(resolve, 300));

    // In real app, this would update the backend
    console.log(`Implementing recommendation: ${recommendationId}`);

    // Update analytics
    this.mockAnalytics.implementedRecommendations += 1;

    return true;
  }

  /**
   * Dismiss recommendation
   */
  async dismissRecommendation(recommendationId: string): Promise<boolean> {
    await new Promise((resolve) => setTimeout(resolve, 200));

    // Remove from mock data
    const index = this.mockRecommendations.findIndex(
      (rec) => rec.id === recommendationId,
    );
    if (index > -1) {
      this.mockRecommendations.splice(index, 1);
      return true;
    }

    return false;
  }

  /**
   * Generate new recommendations (simulate AI analysis)
   */
  async generateNewRecommendations(): Promise<Recommendation[]> {
    await new Promise((resolve) => setTimeout(resolve, 600));

    // Simulate generating one new recommendation and updating analytics
    const now = new Date();
    const newRec: Recommendation = {
      id: `rec-${Date.now()}`,
      type: "productivity",
      title: "Re-balance worker shifts",
      description:
        "Stagger worker shifts across Block A and Block B to reduce idle time and increase throughput.",
      priority: "high",
      confidence: 76,
      impact: "medium",
      category: "operations",
      actionable: true,
      estimatedSavings: "$30/day",
      timeToImplement: "1 day",
      relatedEntities: { workers: [] },
      aiInsight: "Shift overlap identified in recent logs",
      createdAt: now.toISOString(),
    };

    this.mockRecommendations.unshift(newRec);
    // keep list to reasonable size
    if (this.mockRecommendations.length > 25) {
      this.mockRecommendations = this.mockRecommendations.slice(0, 25);
    }

    // Update analytics
    const total = this.mockRecommendations.length;
    const potentialSavingsNumber = 220 + 30; // simple additive mock
    this.mockAnalytics = {
      totalRecommendations: total,
      implementedRecommendations: this.mockAnalytics.implementedRecommendations,
      potentialSavings: `$${potentialSavingsNumber}/day`,
      efficiencyGain: Math.min(20, this.mockAnalytics.efficiencyGain + 1),
      lastAnalysis: now.toISOString(),
    };

    return [newRec, ...this.mockRecommendations];
  }
}

export const aiRecommendationService = new AIRecommendationService();
