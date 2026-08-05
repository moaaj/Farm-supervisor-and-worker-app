export interface AIAnalysisResult {
  verified: boolean;
  confidence: number;
  category: string;
  detected_items?: string[];
  work_evidence?: string[];
  quality_issues?: string[];
  summary: string;
}

export interface WorkPhotoSubmission {
  id: string;
  taskId: string;
  taskTitle: string;
  imageUri: string;
  imageUrl?: string;
  caption: string;
  timestamp: Date;
  aiResult: AIAnalysisResult | null;
  gpsVerified: boolean | null;
  gpsDistance: number | null;
}

export interface TaskNote {
  id: string;
  text: string;
  progress: number;
  timestamp: Date;
  userName: string;
}

export interface GPSLocation {
  latitude: number;
  longitude: number;
  accuracy: number | null;
}
