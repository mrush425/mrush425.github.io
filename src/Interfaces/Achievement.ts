export interface AchievementTier {
  label: string;
  requirement: string;
}

export interface AchievementEvent {
  tier: number;
  year: number;
  week?: number;
  detail: string;
  detailParts?: Array<string | { userId: string }>;
}

export interface Achievement {
  id: string;
  name: string;
  emoji: string;
  image?: string;
  category: string;
  description: string;
  tiers: AchievementTier[];
  events: AchievementEvent[];
  progress?: string;
  notImplemented?: boolean;
  unavailable?: string;
}
