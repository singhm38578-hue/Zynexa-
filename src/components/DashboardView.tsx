import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  BrainCircuit,
  CheckSquare,
  FilePenLine,
  Loader2,
  RotateCcw,
  Send,
  ShieldCheck,
  TrendingUp,
} from 'lucide-react';
import { useZynexa } from '../context/ZynexaContext';
import { formatRelativeDate, type ModuleView } from '../types/zynexa';

interface DashboardViewProps {
  onNavigate: (view: ModuleView) => void;
  onLaunchThinkPrompt: (prompt: string) => Promise<void>;
}

function getGreeting(): string {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 18) return 'Good afternoon';
  return 'Good evening';
}

const STARTER_PROMPTS = [
  'Help me think through my top 3 priorities for this week',
  'Break down a tricky decision I am facing into clear trade-offs',
  'How should I structure a focused 90-minute deep work block today?',
];

export const DashboardView: React.FC<DashboardViewProps> = ({
  onNavigate,
  onLaunchThinkPrompt,
}) => {
  const { user, profile, metrics, plans, creations, actions, dataLoading, dataError, retrySync } =
    useZynexa();
  const [quickPrompt, setQuickPrompt] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [avatarFailed, setAvatarFailed] = useState(false);

  const displayName = (profile?.displayName || user?.displayName || 'ZYNEXA Member').trim();
  const email = (profile?.email || user?.email || '').trim();
  const photoURL = (profile?.photoURL || user?.photoURL || '').trim();
  const firstName = displayName.split(/\s+/)[0] || 'there';
  const initials = displayName
    .split(/\s+/)
    .slice(0, 2)
    .map((n) => n[0]?.toUpperCase() ?? '')
    .join('');

  useEffect(() => {
    setAvatarFailed(false);
  }, [photoURL]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = quickPrompt.trim();
    if (!trimmed) {
      setError('Enter a question, thought, or problem for ZYNEXA to analyze.');
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      await onLaunchThinkPrompt(trimmed);
      setQuickPrompt('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to send prompt right now.');
    } finally {
      setSubmitting(false);
    }
  };

  const featureCards: {
    id: ModuleView;
    title: string;
    subtitle: string;
    meta: string;
    icon: React.ComponentType<{ className?: string }>;
    accentClass: string;
    borderGlow: string;
  }[] = [
    {
      id: 'think',
      title: 'THINK',
      subtitle: 'Reason through questions, decisions, and complex problems with contextual memory.',
      meta: `${metrics.conversationsCount} ${metrics.conversationsCount === 1 ? 'session' : 'sessions'}`,
      icon: BrainCircuit,
      accentClass: 'text-cyan-300',
      borderGlow: 'hover:border-cyan-400/45',
    },
    {
      id: 'plan',
      title: 'PLAN',
      subtitle: 'Turn study, work, business, or personal goals into structured, trackable steps.',
      meta: `${metrics.plansCount} ${metrics.plansCount === 1 ? 'plan' : 'plans'} · ${metrics.completedPlanSteps}/${metrics.totalPlanSteps} steps done`,
      icon: CheckSquare,
      accentClass: 'text-blue-400',
      borderGlow: 'hover:border-blue-400/45',
    },
    {
      id: 'create',
      title: 'CREATE',
      subtitle: 'Generate, edit, and export structured documents, briefs, notes, and work materials.',
      meta: `${metrics.creationsCount} ${metrics.creationsCount === 1 ? 'document' : 'documents'} saved`,
      icon: FilePenLine,
      accentClass: 'text-purple-400',
      borderGlow: 'hover:border-purple-400/45',
    },
    {
      id: 'execute',
      title: 'EXECUTE',
      subtitle: 'Preview proposed digital tasks and approve every action before execution.',
      meta: `${metrics.pendingActionsCount} pending · ${metrics.executedActionsCount} completed`,
      icon: ShieldCheck,
      accentClass: 'text-sky-300',
      borderGlow: 'hover:border-sky-400/45',
    },
    {
      id: 'improve',
      title: 'IMPROVE',
      subtitle: 'Review grounded insights and practical adjustments from user-approved activity.',
      meta: profile?.analyticsApproved
        ? `Analysis approved · ${metrics.checkinsCount} check-ins`
        : 'Approval required to analyze',
      icon: TrendingUp,
      accentClass: 'text-violet-300',
      borderGlow: 'hover:border-violet-400/45',
    },
  ];

  const latestPlan = plans[0];
  const latestCreation = creations[0];
  const pendingAction = actions.find((a) => a.status === 'pending_approval');

  return (
    <div className="space-y-8 pb-8">
      {/* Personal Greeting & User Profile Identity */}
      <section className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="space-y-2 min-w-0">
          <p className="text-xs font-medium tracking-[0.2em] text-cyan-300">
            YOUR INTELLIGENCE. YOUR WORLD.
          </p>
          <h1 className="text-3xl sm:text-4xl font-semibold tracking-tight text-white">
            {getGreeting()}, {firstName}.
          </h1>
          <p className="text-sm sm:text-base text-slate-400 max-w-2xl">
            Your second brain is ready. Ask a question below or open one of your five core modules.
          </p>
        </div>

        <div
          data-testid="dashboard-user-profile"
          className="glass-surface rounded-2xl px-4 py-3 flex items-center gap-3 self-start sm:self-center shrink-0 max-w-full"
        >
          {photoURL && !avatarFailed ? (
            <img
              src={photoURL}
              alt={displayName}
              referrerPolicy="no-referrer"
              onError={() => setAvatarFailed(true)}
              className="w-10 h-10 rounded-full object-cover border border-cyan-400/35 shrink-0"
            />
          ) : (
            <div className="w-10 h-10 rounded-full bg-blue-600/25 border border-cyan-400/35 flex items-center justify-center text-xs font-semibold text-cyan-200 shrink-0">
              {initials || 'Z'}
            </div>
          )}
          <div className="min-w-0">
            <p className="text-sm font-semibold text-white truncate">{displayName}</p>
            {email && <p className="text-xs text-slate-400 truncate">{email}</p>}
          </div>
        </div>
      </section>

      {dataError && (
        <div
          role="alert"
          className="rounded-2xl border border-rose-400/35 bg-rose-950/40 px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
        >
          <div className="flex items-start gap-2.5 text-sm text-rose-200">
            <AlertCircle className="w-4 h-4 mt-0.5 shrink-0 text-rose-300" />
            <span>{dataError}</span>
          </div>
          <button
            type="button"
            onClick={retrySync}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-rose-500/20 hover:bg-rose-500/30 border border-rose-400/40 text-xs font-medium text-rose-100 transition-colors cursor-pointer whitespace-nowrap shrink-0 self-start sm:self-auto"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Retry Sync</span>
          </button>
        </div>
      )}

      {/* Central AI Assistant Interface (Focal Anchor) */}
      <section className="glass-surface rounded-2xl p-5 sm:p-7 border border-cyan-400/20">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-4">
          <div>
            <h2 className="text-lg font-semibold text-white">ZYNEXA Assistant</h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Start a new conversation directly in THINK — persisted privately to your workspace
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('think')}
            className="text-xs font-medium text-cyan-300 hover:text-cyan-200 inline-flex items-center gap-1.5 self-start sm:self-auto transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <span>Open full THINK workspace</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3">
          <div className="relative">
            <textarea
              value={quickPrompt}
              onChange={(e) => {
                setQuickPrompt(e.target.value);
                if (error) setError(null);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  void handleSubmit(e);
                }
              }}
              rows={3}
              maxLength={6000}
              disabled={submitting}
              placeholder="Ask ZYNEXA to reason through a decision, organize a complex thought, or solve a problem..."
              className="w-full rounded-xl bg-[#060B18]/90 border border-slate-700/80 focus:border-cyan-400/60 focus:outline-none focus:ring-2 focus:ring-cyan-500/20 px-4 py-3.5 pr-14 text-sm sm:text-base text-slate-100 placeholder:text-slate-500 resize-none transition-colors"
            />
            <button
              type="submit"
              disabled={submitting || !quickPrompt.trim()}
              aria-label="Send message to ZYNEXA"
              className="absolute right-3 bottom-3 w-10 h-10 rounded-lg bg-gradient-to-r from-blue-600 to-cyan-500 hover:from-blue-500 hover:to-cyan-400 text-white flex items-center justify-center transition-all disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
            >
              {submitting ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Send className="w-4 h-4" />
              )}
            </button>
          </div>

          {error && (
            <p role="alert" className="text-xs text-rose-300">
              {error}
            </p>
          )}

          <div className="flex flex-wrap gap-2 pt-1">
            {STARTER_PROMPTS.map((starter) => (
              <button
                key={starter}
                type="button"
                disabled={submitting}
                onClick={() => setQuickPrompt(starter)}
                className="text-left text-xs text-slate-300 hover:text-white bg-slate-900/70 hover:bg-slate-800/80 border border-slate-800 hover:border-cyan-400/30 rounded-lg px-3 py-2 transition-colors cursor-pointer"
              >
                {starter}
              </button>
            ))}
          </div>
        </form>
      </section>

      {/* Five Core Module Cards */}
      <section className="space-y-4">
        <div className="flex items-baseline justify-between gap-4">
          <h2 className="text-lg font-semibold text-white">Core Modules</h2>
          <span className="text-xs text-slate-400 tabular-nums">5 active systems</span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {featureCards.map((card) => {
            const Icon = card.icon;
            return (
              <button
                key={card.id}
                type="button"
                onClick={() => onNavigate(card.id)}
                className={`glass-surface-interactive ${card.borderGlow} rounded-2xl p-5 text-left flex flex-col justify-between min-h-[168px] group cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/60`}
              >
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5">
                      <Icon className={`w-5 h-5 ${card.accentClass}`} />
                      <h3 className="text-base font-semibold tracking-wide text-white">
                        {card.title}
                      </h3>
                    </div>
                    <ArrowRight className="w-4 h-4 text-slate-500 group-hover:text-cyan-300 group-hover:translate-x-0.5 transition-all" />
                  </div>
                  <p className="text-sm text-slate-300 leading-relaxed">{card.subtitle}</p>
                </div>

                <div className="pt-4 mt-4 border-t border-slate-800/80 flex items-center justify-between text-xs text-slate-400 tabular-nums">
                  <span>{dataLoading ? 'Syncing workspace...' : card.meta}</span>
                  <span className="text-slate-300 group-hover:text-white font-medium">Open</span>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Active Continuity Strip (Real Firestore Items Only) */}
      {(latestPlan || latestCreation || pendingAction) && (
        <section className="space-y-3">
          <h2 className="text-base font-semibold text-white">Recent Workspace Items</h2>
          <div className="glass-surface rounded-2xl divide-y divide-slate-800/80">
            {pendingAction && (
              <div className="p-4 sm:px-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-xs text-amber-300 font-medium">
                    EXECUTE · Waiting for your approval
                  </p>
                  <p className="text-sm font-medium text-white truncate mt-0.5">
                    {pendingAction.title}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigate('execute')}
                  className="px-3.5 py-2 rounded-lg bg-sky-500/15 hover:bg-sky-500/25 border border-sky-400/30 text-sky-200 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 self-start sm:self-auto"
                >
                  Review proposal
                </button>
              </div>
            )}

            {latestPlan && (
              <div className="p-4 sm:px-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-xs text-slate-400 tabular-nums">
                    PLAN · {latestPlan.category} · {latestPlan.completedStepsCount}/
                    {latestPlan.totalStepsCount} steps completed ·{' '}
                    {formatRelativeDate(latestPlan.updatedAt)}
                  </p>
                  <p className="text-sm font-medium text-white truncate mt-0.5">
                    {latestPlan.title}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigate('plan')}
                  className="text-xs font-medium text-blue-300 hover:text-blue-200 transition-colors cursor-pointer whitespace-nowrap shrink-0 self-start sm:self-auto"
                >
                  Continue plan
                </button>
              </div>
            )}

            {latestCreation && (
              <div className="p-4 sm:px-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-xs text-slate-400">
                    CREATE · {latestCreation.contentType} ·{' '}
                    {formatRelativeDate(latestCreation.updatedAt)}
                  </p>
                  <p className="text-sm font-medium text-white truncate mt-0.5">
                    {latestCreation.title}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigate('create')}
                  className="text-xs font-medium text-purple-300 hover:text-purple-200 transition-colors cursor-pointer whitespace-nowrap shrink-0 self-start sm:self-auto"
                >
                  Open draft
                </button>
              </div>
            )}
          </div>
        </section>
      )}
    </div>
  );
};
