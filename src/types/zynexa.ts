import type { Timestamp } from 'firebase/firestore';

export type ModuleView = 'dashboard' | 'think' | 'plan' | 'create' | 'execute' | 'improve';

export type PlanCategory = 'Study' | 'Work' | 'Business' | 'Personal';

export type ExecutionActionType =
  | 'email_draft'
  | 'calendar_ics'
  | 'markdown_export'
  | 'csv_export'
  | 'checklist_plan'
  | 'external_handoff';

export type ExecutionCapability = 'direct_local_action' | 'manual_handoff';

export type ExecutionStatus = 'pending_approval' | 'executed' | 'manual_handoff' | 'rejected';

export interface UserProfile {
  uid: string;
  displayName: string;
  email: string;
  photoURL: string;
  analyticsApproved: boolean;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface Conversation {
  id: string;
  userId: string;
  title: string;
  lastMessagePreview: string;
  messageCount: number;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface ChatMessage {
  id: string;
  userId: string;
  conversationId: string;
  role: 'user' | 'assistant';
  content: string;
  createdAt?: Timestamp | null;
}

export interface PlanStep {
  id: string;
  title: string;
  details: string;
  estimatedDuration: string;
  completed: boolean;
}

export interface PlanItem {
  id: string;
  userId: string;
  title: string;
  category: PlanCategory;
  summary: string;
  timeframe: string;
  steps: PlanStep[];
  completedStepsCount: number;
  totalStepsCount: number;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface CreationItem {
  id: string;
  userId: string;
  title: string;
  contentType: string;
  tone: string;
  prompt: string;
  content: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface ExecutionActionItem {
  id: string;
  userId: string;
  requestText: string;
  title: string;
  actionType: ExecutionActionType;
  executionCapability: ExecutionCapability;
  proposedSummary: string;
  payloadPreview: string;
  honestyNote: string;
  mailtoRecipient: string;
  mailtoSubject: string;
  fileName: string;
  status: ExecutionStatus;
  executionResult: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface InsightRecommendation {
  title: string;
  action: string;
  module: 'THINK' | 'PLAN' | 'CREATE' | 'EXECUTE' | 'IMPROVE';
}

export interface WorkspaceMetricsSnapshot {
  conversationsCount: number;
  plansCount: number;
  totalPlanSteps: number;
  completedPlanSteps: number;
  creationsCount: number;
  executedActionsCount: number;
  pendingActionsCount: number;
  rejectedActionsCount: number;
  checkinsCount: number;
}

export interface ProgressInsightItem {
  id: string;
  userId: string;
  summary: string;
  strengths: string[];
  bottlenecks: string[];
  recommendations: InsightRecommendation[];
  userNote: string;
  metricsSnapshot: WorkspaceMetricsSnapshot;
  createdAt?: Timestamp | null;
}

export interface ActivityCheckinItem {
  id: string;
  userId: string;
  focusArea: PlanCategory;
  energyLevel: number;
  note: string;
  createdAt?: Timestamp | null;
}

export const FIELD_LIMITS = {
  userDisplayName: 120,
  conversationTitle: 140,
  conversationPreview: 300,
  messageContent: 20000,
  planTitle: 140,
  planSummary: 1000,
  planTimeframe: 100,
  planMaxSteps: 30,
  creationTitle: 160,
  creationPrompt: 3000,
  creationContent: 25000,
  actionRequest: 2000,
  actionTitle: 140,
  actionPayload: 15000,
  actionResult: 600,
  checkinNote: 800,
  insightNote: 1000,
} as const;

export function timestampToMillis(ts?: Timestamp | null): number {
  if (!ts) return 0;
  if (typeof ts.toMillis === 'function') return ts.toMillis();
  return 0;
}

export function formatRelativeDate(ts?: Timestamp | null): string {
  const ms = timestampToMillis(ts);
  if (!ms) return 'Just now';
  const diff = Date.now() - ms;
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return 'Just now';
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  if (days < 7) return `${days}d ago`;
  return new Date(ms).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

export function createSafeDocId(prefix: string): string {
  const rand =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/-/g, '').slice(0, 14)
      : Math.random().toString(36).slice(2, 12);
  return `${prefix}_${Date.now()}_${rand}`.replace(/[^a-zA-Z0-9_-]/g, '');
}
