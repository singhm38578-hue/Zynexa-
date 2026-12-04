import { GoogleGenAI, Type } from '@google/genai';

const MODEL_NAME = 'gemini-4-hydrogen';

let cachedClient: GoogleGenAI | null = null;

function getClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    const err = new Error(
      'Gemini API key is not configured on the server. Please configure GEMINI_API_KEY in Settings > Secrets.'
    ) as Error & { statusCode?: number };
    err.statusCode = 503;
    throw err;
  }
  if (!cachedClient) {
    cachedClient = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
  }
  return cachedClient;
}

function formatGeminiError(error: unknown): { status: number; message: string } {
  const rawMessage = error instanceof Error ? error.message : String(error);
  const statusCode =
    typeof error === 'object' && error !== null && 'statusCode' in error && typeof (error as { statusCode?: unknown }).statusCode === 'number'
      ? (error as { statusCode: number }).statusCode
      : typeof error === 'object' && error !== null && 'status' in error && typeof (error as { status?: unknown }).status === 'number'
        ? (error as { status: number }).status
        : 500;

  if (rawMessage.includes('API_KEY_INVALID') || rawMessage.includes('PERMISSION_DENIED') || statusCode === 403) {
    return {
      status: 403,
      message: 'Gemini API access was denied. Please check your GEMINI_API_KEY in Settings > Secrets.',
    };
  }
  if (rawMessage.includes('RESOURCE_EXHAUSTED') || statusCode === 429) {
    return {
      status: 429,
      message: 'Gemini API rate limit or quota reached. Please wait a moment and retry.',
    };
  }
  if (statusCode === 503) {
    return {
      status: 503,
      message: rawMessage,
    };
  }
  return {
    status: statusCode >= 400 && statusCode < 600 ? statusCode : 502,
    message: rawMessage || 'Unable to reach Gemini AI right now. Please retry.',
  };
}

async function withRetry<T>(fn: () => Promise<T>, maxAttempts = 2): Promise<T> {
  let lastError: unknown;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await fn();
    } catch (error) {
      lastError = error;
      const msg = error instanceof Error ? error.message : String(error);
      const isTransient = msg.includes('503') || msg.includes('UNAVAILABLE') || msg.includes('fetch failed');
      if (!isTransient || attempt === maxAttempts) {
        throw error;
      }
      await new Promise((resolve) => setTimeout(resolve, 600 * attempt));
    }
  }
  throw lastError;
}

export interface ThinkMessageInput {
  role: 'user' | 'assistant';
  content: string;
}

export async function runThink(input: {
  message: string;
  history: ThinkMessageInput[];
  userName?: string;
}): Promise<{ reply: string; suggestedTitle?: string }> {
  const ai = getClient();

  const historyContents = input.history.slice(-14).map((m) => ({
    role: m.role === 'assistant' ? 'model' : 'user',
    parts: [{ text: m.content.slice(0, 6000) }],
  }));

  historyContents.push({
    role: 'user',
    parts: [{ text: input.message.slice(0, 6000) }],
  });

  const systemInstruction = [
    'You are ZYNEXA, a sharp, thoughtful, and grounded Personal AI Life Operating System ("Your Second Brain").',
    input.userName ? `You are assisting ${input.userName}.` : '',
    'In the THINK module, help the user reason clearly through questions, decisions, trade-offs, and complex problems.',
    'Give clear, structured, practical Markdown responses without fluff, hype, or fabricated facts.',
    'Never claim you executed an external action (like sending an email or modifying external apps) in THINK.',
  ]
    .filter(Boolean)
    .join(' ');

  const response = await withRetry(() =>
    ai.models.generateContent({
      model: MODEL_NAME,
      contents: historyContents,
      config: {
        systemInstruction,
      },
    })
  );

  const reply = response.text?.trim();
  if (!reply) {
    throw new Error('Gemini returned an empty response. Please try again.');
  }

  let suggestedTitle: string | undefined;
  if (input.history.length === 0) {
    const clean = input.message.replace(/\s+/g, ' ').trim();
    suggestedTitle = clean.length > 56 ? `${clean.slice(0, 53)}...` : clean;
  }

  return { reply, suggestedTitle };
}

export interface GeneratedPlanResult {
  title: string;
  summary: string;
  timeframe: string;
  steps: {
    id: string;
    title: string;
    details: string;
    estimatedDuration: string;
  }[];
}

export async function runPlan(input: {
  goal: string;
  category: 'Study' | 'Work' | 'Business' | 'Personal';
  timeframe: string;
  context?: string;
}): Promise<GeneratedPlanResult> {
  const ai = getClient();

  const prompt = [
    `Create a personalized, realistic, actionable plan for this ${input.category} goal:`,
    `Goal: ${input.goal}`,
    `Target timeframe: ${input.timeframe}`,
    input.context ? `Additional context: ${input.context}` : '',
    'Break this down into 5 to 10 clear, sequential, actionable steps with concrete details and realistic time estimates.',
  ]
    .filter(Boolean)
    .join('\n');

  const response = await withRetry(() =>
    ai.models.generateContent({
      model: MODEL_NAME,
      contents: prompt,
      config: {
        systemInstruction:
          'You are ZYNEXA PLAN, an executive strategist and personal roadmap architect. Produce crisp, practical plans tailored to the user goal and timeframe.',
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            title: { type: Type.STRING, description: 'Concise title of the plan (max 100 chars).' },
            summary: { type: Type.STRING, description: 'Two-sentence strategic overview of the plan.' },
            timeframe: { type: Type.STRING, description: 'Clear timeframe label such as "4 Weeks" or "30 Days".' },
            steps: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  title: { type: Type.STRING, description: 'Actionable step heading (max 120 chars).' },
                  details: { type: Type.STRING, description: 'Concrete guidance on how to complete this step.' },
                  estimatedDuration: { type: Type.STRING, description: 'Realistic effort estimate like "45 min" or "2 days".' },
                },
                required: ['title', 'details', 'estimatedDuration'],
              },
            },
          },
          required: ['title', 'summary', 'timeframe', 'steps'],
        },
      },
    })
  );

  const raw = response.text?.trim();
  if (!raw) {
    throw new Error('Gemini returned an empty plan response.');
  }
  const parsed = JSON.parse(raw) as Omit<GeneratedPlanResult, 'steps'> & {
    steps: { title: string; details: string; estimatedDuration: string }[];
  };

  if (!parsed.title || !Array.isArray(parsed.steps) || parsed.steps.length === 0) {
    throw new Error('Generated plan was incomplete. Please retry.');
  }

  return {
    title: String(parsed.title).slice(0, 120),
    summary: String(parsed.summary || '').slice(0, 600),
    timeframe: String(parsed.timeframe || input.timeframe).slice(0, 80),
    steps: parsed.steps.slice(0, 20).map((s, idx) => ({
      id: `step_${Date.now()}_${idx + 1}`,
      title: String(s.title || `Step ${idx + 1}`).slice(0, 140),
      details: String(s.details || '').slice(0, 600),
      estimatedDuration: String(s.estimatedDuration || '30 min').slice(0, 50),
    })),
  };
}

export interface GeneratedCreationResult {
  title: string;
  content: string;
}

export async function runCreate(input: {
  prompt: string;
  contentType: string;
  tone: string;
  audience?: string;
}): Promise<GeneratedCreationResult> {
  const ai = getClient();

  const userPrompt = [
    `Content Type: ${input.contentType}`,
    `Tone: ${input.tone}`,
    input.audience ? `Target Audience: ${input.audience}` : '',
    `Instructions: ${input.prompt}`,
    'Produce polished, ready-to-use structured Markdown content that the user can immediately review, edit, and apply.',
  ]
    .filter(Boolean)
    .join('\n');

  const response = await withRetry(() =>
    ai.models.generateContent({
      model: MODEL_NAME,
      contents: userPrompt,
      config: {
        systemInstruction:
          'You are ZYNEXA CREATE, an expert editor and digital content studio. Generate well-structured, high-signal documents, written materials, proposals, emails, and guides with clean Markdown formatting.',
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            title: { type: Type.STRING, description: 'Clear document title (max 120 chars).' },
            content: { type: Type.STRING, description: 'Full structured Markdown content.' },
          },
          required: ['title', 'content'],
        },
      },
    })
  );

  const raw = response.text?.trim();
  if (!raw) {
    throw new Error('Gemini returned an empty creation response.');
  }
  const parsed = JSON.parse(raw) as GeneratedCreationResult;
  if (!parsed.title || !parsed.content) {
    throw new Error('Generated content was incomplete. Please retry.');
  }
  return {
    title: String(parsed.title).slice(0, 140),
    content: String(parsed.content).slice(0, 20000),
  };
}

export interface ProposedExecutionResult {
  title: string;
  actionType: 'email_draft' | 'calendar_ics' | 'markdown_export' | 'csv_export' | 'checklist_plan' | 'external_handoff';
  executionCapability: 'direct_local_action' | 'manual_handoff';
  proposedSummary: string;
  payloadPreview: string;
  honestyNote: string;
  mailtoRecipient?: string;
  mailtoSubject?: string;
  fileName?: string;
}

export async function runExecuteProposal(input: {
  requestText: string;
}): Promise<ProposedExecutionResult> {
  const ai = getClient();

  const prompt = [
    `User task request: "${input.requestText}"`,
    '',
    'Analyze this digital task and prepare a transparent, honest execution proposal.',
    'Choose the most accurate actionType and executionCapability:',
    '- "email_draft" + "direct_local_action": Prepares an email body, subject, and recipient so after user approval, ZYNEXA opens their local mail client (mailto:) and copies the draft.',
    '- "calendar_ics" + "direct_local_action": Generates a valid iCalendar (.ics) file content (BEGIN:VCALENDAR ... END:VCALENDAR) that downloads cleanly on approval.',
    '- "markdown_export" + "direct_local_action": Prepares a complete structured Markdown document (.md) to export/download on approval.',
    '- "csv_export" + "direct_local_action": Prepares valid CSV tabular data (.csv) to export/download on approval.',
    '- "checklist_plan" + "direct_local_action": Prepares an executable step-by-step checklist ready to save directly into the user ZYNEXA Plan module on approval.',
    '- "external_handoff" + "manual_handoff": Use this whenever the user asks to perform an action in an external service that ZYNEXA is NOT connected to (e.g., sending Slack/WhatsApp/SMS, posting to social media, banking, booking flights, editing Google Docs/Notion directly, calling third-party APIs). Be 100% honest in honestyNote that ZYNEXA has no connected integration for that external service and will NOT pretend the action was sent; instead, prepare the exact ready-to-paste payload for manual handoff.',
  ].join('\n');

  const response = await withRetry(() =>
    ai.models.generateContent({
      model: MODEL_NAME,
      contents: prompt,
      config: {
        systemInstruction:
          'You are ZYNEXA EXECUTE, a safety-first, strictly honest task execution engine. Always show the exact proposed action before approval and never claim external integrations exist when they do not.',
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            title: { type: Type.STRING, description: 'Short action title (max 100 chars).' },
            actionType: {
              type: Type.STRING,
              enum: [
                'email_draft',
                'calendar_ics',
                'markdown_export',
                'csv_export',
                'checklist_plan',
                'external_handoff',
              ],
            },
            executionCapability: {
              type: Type.STRING,
              enum: ['direct_local_action', 'manual_handoff'],
            },
            proposedSummary: {
              type: Type.STRING,
              description: 'Exact description of what will happen if the user approves.',
            },
            payloadPreview: {
              type: Type.STRING,
              description: 'The exact content, file payload, ICS block, CSV rows, or message draft.',
            },
            honestyNote: {
              type: Type.STRING,
              description: 'Clear disclosure of real execution boundaries and whether any external app is required.',
            },
            mailtoRecipient: { type: Type.STRING, description: 'Email recipient if actionType is email_draft.' },
            mailtoSubject: { type: Type.STRING, description: 'Email subject if actionType is email_draft.' },
            fileName: { type: Type.STRING, description: 'Suggested filename like schedule.ics or report.md when exporting a file.' },
          },
          required: [
            'title',
            'actionType',
            'executionCapability',
            'proposedSummary',
            'payloadPreview',
            'honestyNote',
          ],
        },
      },
    })
  );

  const raw = response.text?.trim();
  if (!raw) {
    throw new Error('Gemini returned an empty execution proposal.');
  }
  const parsed = JSON.parse(raw) as ProposedExecutionResult;
  if (!parsed.title || !parsed.payloadPreview) {
    throw new Error('Execution proposal was incomplete. Please retry.');
  }

  return {
    title: String(parsed.title).slice(0, 120),
    actionType: parsed.actionType,
    executionCapability: parsed.executionCapability,
    proposedSummary: String(parsed.proposedSummary || '').slice(0, 800),
    payloadPreview: String(parsed.payloadPreview || '').slice(0, 12000),
    honestyNote: String(parsed.honestyNote || '').slice(0, 600),
    mailtoRecipient: parsed.mailtoRecipient ? String(parsed.mailtoRecipient).slice(0, 180) : '',
    mailtoSubject: parsed.mailtoSubject ? String(parsed.mailtoSubject).slice(0, 180) : '',
    fileName: parsed.fileName ? String(parsed.fileName).slice(0, 120) : '',
  };
}

export interface ProgressInsightResult {
  summary: string;
  strengths: string[];
  bottlenecks: string[];
  recommendations: {
    title: string;
    action: string;
    module: 'THINK' | 'PLAN' | 'CREATE' | 'EXECUTE' | 'IMPROVE';
  }[];
}

export async function runImproveAnalysis(input: {
  metrics: {
    conversationsCount: number;
    plansCount: number;
    totalPlanSteps: number;
    completedPlanSteps: number;
    creationsCount: number;
    executedActionsCount: number;
    pendingActionsCount: number;
    rejectedActionsCount: number;
    checkinsCount: number;
  };
  recentActivitySummary: string;
  userNote?: string;
}): Promise<ProgressInsightResult> {
  const ai = getClient();

  const prompt = [
    'Analyze the user-approved activity data from their ZYNEXA Life OS workspace and provide grounded, practical progress insights.',
    '',
    'Verified Workspace Metrics:',
    JSON.stringify(input.metrics, null, 2),
    '',
    'Recent Activity Context:',
    input.recentActivitySummary || 'No detailed items recorded yet.',
    '',
    input.userNote ? `User Reflection Note: ${input.userNote}` : '',
    '',
    'Rules:',
    '- Base EVERY observation strictly on the real metrics and activity provided above.',
    '- Do NOT invent fake scores, fake percentages of things not measured, or fabricated historical trends.',
    '- If activity is early or sparse, acknowledge that honestly and give concrete first steps to build momentum.',
  ]
    .filter(Boolean)
    .join('\n');

  const response = await withRetry(() =>
    ai.models.generateContent({
      model: MODEL_NAME,
      contents: prompt,
      config: {
        systemInstruction:
          'You are ZYNEXA IMPROVE, a thoughtful personal performance analyst. Provide grounded, constructive, practical insights strictly derived from real user-approved data.',
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            summary: { type: Type.STRING, description: 'Clear 2-3 sentence synthesis of current progress.' },
            strengths: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
              description: '2 to 4 concrete strengths grounded in the real activity data.',
            },
            bottlenecks: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
              description: '2 to 4 observed gaps, unfinished items, or areas needing attention.',
            },
            recommendations: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  title: { type: Type.STRING },
                  action: { type: Type.STRING },
                  module: {
                    type: Type.STRING,
                    enum: ['THINK', 'PLAN', 'CREATE', 'EXECUTE', 'IMPROVE'],
                  },
                },
                required: ['title', 'action', 'module'],
              },
              description: '3 practical next improvements mapped to ZYNEXA modules.',
            },
          },
          required: ['summary', 'strengths', 'bottlenecks', 'recommendations'],
        },
      },
    })
  );

  const raw = response.text?.trim();
  if (!raw) {
    throw new Error('Gemini returned an empty progress analysis.');
  }
  const parsed = JSON.parse(raw) as ProgressInsightResult;
  if (!parsed.summary || !Array.isArray(parsed.recommendations)) {
    throw new Error('Progress insight response was incomplete. Please retry.');
  }

  return {
    summary: String(parsed.summary).slice(0, 1200),
    strengths: (parsed.strengths || []).slice(0, 6).map((s) => String(s).slice(0, 300)),
    bottlenecks: (parsed.bottlenecks || []).slice(0, 6).map((s) => String(s).slice(0, 300)),
    recommendations: (parsed.recommendations || []).slice(0, 6).map((r) => ({
      title: String(r.title || '').slice(0, 120),
      action: String(r.action || '').slice(0, 400),
      module: r.module || 'PLAN',
    })),
  };
}

export { formatGeminiError };
