import type {
  ExecutionActionType,
  ExecutionCapability,
  InsightRecommendation,
  PlanCategory,
  WorkspaceMetricsSnapshot,
} from '../types/zynexa';

async function postJson<TResponse>(url: string, body: unknown): Promise<TResponse> {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });

  const data = (await res.json().catch(() => null)) as { error?: string } | null;
  if (!res.ok) {
    throw new Error(data?.error || `Request failed with status ${res.status}. Please retry.`);
  }
  return data as TResponse;
}

export function callThinkApi(payload: {
  message: string;
  history: { role: 'user' | 'assistant'; content: string }[];
  userName?: string;
}) {
  return postJson<{ reply: string; suggestedTitle?: string }>('/api/ai/think', payload);
}

export function callPlanApi(payload: {
  goal: string;
  category: PlanCategory;
  timeframe: string;
  context?: string;
}) {
  return postJson<{
    title: string;
    summary: string;
    timeframe: string;
    steps: { id: string; title: string; details: string; estimatedDuration: string }[];
  }>('/api/ai/plan', payload);
}

export function callCreateApi(payload: {
  prompt: string;
  contentType: string;
  tone: string;
  audience?: string;
}) {
  return postJson<{ title: string; content: string }>('/api/ai/create', payload);
}

export function callExecuteApi(payload: { requestText: string }) {
  return postJson<{
    title: string;
    actionType: ExecutionActionType;
    executionCapability: ExecutionCapability;
    proposedSummary: string;
    payloadPreview: string;
    honestyNote: string;
    mailtoRecipient?: string;
    mailtoSubject?: string;
    fileName?: string;
  }>('/api/ai/execute', payload);
}

export function callImproveApi(payload: {
  metrics: WorkspaceMetricsSnapshot;
  recentActivitySummary: string;
  userNote?: string;
}) {
  return postJson<{
    summary: string;
    strengths: string[];
    bottlenecks: string[];
    recommendations: InsightRecommendation[];
  }>('/api/ai/improve', payload);
}
