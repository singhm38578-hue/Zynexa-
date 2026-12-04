import React, { useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Loader2,
  Lock,
  PlusCircle,
  RotateCcw,
  ShieldCheck,
  Trash2,
  TrendingUp,
} from 'lucide-react';
import { useZynexa } from '../../context/ZynexaContext';
import { callImproveApi } from '../../lib/api';
import { formatFirestoreUserError } from '../../lib/firebase';
import {
  formatRelativeDate,
  type ModuleView,
  type PlanCategory,
} from '../../types/zynexa';

interface ImproveModuleProps {
  onNavigate: (view: ModuleView) => void;
}

const FOCUS_AREAS: PlanCategory[] = ['Study', 'Work', 'Business', 'Personal'];

export const ImproveModule: React.FC<ImproveModuleProps> = ({ onNavigate }) => {
  const {
    profile,
    metrics,
    conversations,
    plans,
    creations,
    actions,
    checkins,
    insights,
    updateAnalyticsApproval,
    createCheckin,
    deleteCheckin,
    createInsight,
    deleteInsight,
  } = useZynexa();

  const [updatingConsent, setUpdatingConsent] = useState(false);
  const [analyzing, setAnalyzing] = useState(false);
  const [userNote, setUserNote] = useState('');
  const [error, setError] = useState<string | null>(null);

  // Manual Progress Check-in Form
  const [focusArea, setFocusArea] = useState<PlanCategory>('Work');
  const [energyLevel, setEnergyLevel] = useState<number>(4);
  const [checkinNote, setCheckinNote] = useState('');
  const [savingCheckin, setSavingCheckin] = useState(false);

  const isApproved = Boolean(profile?.analyticsApproved);

  const handleToggleConsent = async () => {
    setUpdatingConsent(true);
    setError(null);
    try {
      await updateAnalyticsApproval(!isApproved);
    } catch (err) {
      setError(formatFirestoreUserError(err, 'Unable to update consent preference.'));
    } finally {
      setUpdatingConsent(false);
    }
  };

  const handleSaveCheckin = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = checkinNote.trim();
    if (trimmed.length < 3) {
      setError('Enter a brief progress note (at least 3 characters).');
      return;
    }
    setSavingCheckin(true);
    setError(null);
    try {
      await createCheckin({
        focusArea,
        energyLevel,
        note: trimmed,
      });
      setCheckinNote('');
    } catch (err) {
      setError(formatFirestoreUserError(err, 'Unable to save progress check-in.'));
    } finally {
      setSavingCheckin(false);
    }
  };

  const handleDeleteCheckin = async (checkinId: string) => {
    setError(null);
    try {
      await deleteCheckin(checkinId);
    } catch (err) {
      setError(formatFirestoreUserError(err, 'Could not delete check-in.'));
    }
  };

  const handleDeleteInsight = async (insightId: string) => {
    setError(null);
    try {
      await deleteInsight(insightId);
    } catch (err) {
      setError(formatFirestoreUserError(err, 'Could not delete insight report.'));
    }
  };

  const buildGroundedActivitySummary = (): string => {
    const sections: string[] = [];
    if (plans.length > 0) {
      sections.push(
        `Recent Plans:\n${plans
          .slice(0, 5)
          .map(
            (p) =>
              `- [${p.category}] "${p.title}" (${p.completedStepsCount}/${p.totalStepsCount} steps done, timeframe: ${p.timeframe})`
          )
          .join('\n')}`
      );
    }
    if (conversations.length > 0) {
      sections.push(
        `Recent THINK Sessions:\n${conversations
          .slice(0, 5)
          .map((c) => `- "${c.title}" (${c.messageCount} turns)`)
          .join('\n')}`
      );
    }
    if (creations.length > 0) {
      sections.push(
        `Recent CREATE Documents:\n${creations
          .slice(0, 5)
          .map((c) => `- [${c.contentType}] "${c.title}"`)
          .join('\n')}`
      );
    }
    if (actions.length > 0) {
      sections.push(
        `Recent EXECUTE Actions:\n${actions
          .slice(0, 5)
          .map((a) => `- [${a.status}] "${a.title}" (${a.actionType})`)
          .join('\n')}`
      );
    }
    if (checkins.length > 0) {
      sections.push(
        `Recent User Check-ins:\n${checkins
          .slice(0, 6)
          .map((ch) => `- [${ch.focusArea} · Energy ${ch.energyLevel}/5] ${ch.note}`)
          .join('\n')}`
      );
    }
    return sections.join('\n\n');
  };

  const handleRunAnalysis = async () => {
    if (!isApproved) {
      setError('Approve progress analysis above before running AI insights.');
      return;
    }
    setAnalyzing(true);
    setError(null);
    try {
      const summaryContext = buildGroundedActivitySummary();
      const result = await callImproveApi({
        metrics,
        recentActivitySummary: summaryContext,
        userNote: userNote.trim() || undefined,
      });

      await createInsight({
        summary: result.summary,
        strengths: result.strengths,
        bottlenecks: result.bottlenecks,
        recommendations: result.recommendations,
        userNote: userNote.trim(),
        metricsSnapshot: metrics,
      });
      setUserNote('');
    } catch (err) {
      setError(formatFirestoreUserError(err, 'Unable to generate or save progress insights.'));
    } finally {
      setAnalyzing(false);
    }
  };

  const stepCompletionRate =
    metrics.totalPlanSteps > 0
      ? `${Math.round((metrics.completedPlanSteps / metrics.totalPlanSteps) * 100)}%`
      : 'No steps yet';

  return (
    <div className="space-y-6 pb-8">
      <div>
        <p className="text-xs font-medium tracking-[0.18em] text-violet-300">IMPROVE</p>
        <h1 className="text-2xl sm:text-3xl font-semibold text-white mt-1">
          Progress Insights & Continuous Growth
        </h1>
        <p className="text-sm text-slate-400 mt-1">
          Review real workspace activity, log reflections, and generate practical recommendations
          only when you approve progress analysis.
        </p>
      </div>

      {/* Explicit Consent Control */}
      <section className="glass-surface rounded-2xl p-5 sm:p-6 flex flex-col md:flex-row md:items-center justify-between gap-4 border border-violet-400/20">
        <div className="flex items-start gap-3.5">
          <div
            className={`mt-0.5 shrink-0 ${isApproved ? 'text-emerald-400' : 'text-violet-300'}`}
          >
            {isApproved ? <ShieldCheck className="w-6 h-6" /> : <Lock className="w-6 h-6" />}
          </div>
          <div>
            <h2 className="text-base font-semibold text-white">
              {isApproved
                ? 'Activity Analysis Approved'
                : 'User Approval Required for Activity Analysis'}
            </h2>
            <p className="text-xs sm:text-sm text-slate-300 leading-relaxed mt-1 max-w-2xl">
              {isApproved
                ? 'You have granted ZYNEXA permission to summarize your real THINK, PLAN, CREATE, EXECUTE, and check-in activity when you request an insight report.'
                : 'ZYNEXA will not send your activity summary for AI progress analysis until you explicitly enable permission below. You can revoke approval at any time.'}
            </p>
          </div>
        </div>

        <button
          type="button"
          disabled={updatingConsent}
          onClick={() => void handleToggleConsent()}
          className={`px-4 py-2.5 rounded-xl text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 self-start md:self-auto ${
            isApproved
              ? 'bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200'
              : 'bg-gradient-to-r from-violet-600 to-blue-600 hover:from-violet-500 hover:to-blue-500 text-white'
          }`}
        >
          {updatingConsent
            ? 'Updating...'
            : isApproved
              ? 'Revoke Analysis Permission'
              : 'Approve Activity Analysis'}
        </button>
      </section>

      {/* Verified Real Activity Metrics (Zero Fabricated Scores) */}
      <section className="glass-surface rounded-2xl p-5 sm:p-6">
        <div className="flex items-baseline justify-between gap-4 mb-4">
          <h2 className="text-sm font-semibold text-white">Verified Workspace Activity</h2>
          <span className="text-xs text-slate-400">Live from your private Firestore records</span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-800/80">
          <div className="pt-2 sm:pt-0 sm:pl-0">
            <p className="text-xs text-slate-400">THINK Sessions</p>
            <p className="text-2xl font-semibold font-mono tabular-nums text-white mt-1">
              {metrics.conversationsCount}
            </p>
          </div>
          <div className="pt-2 sm:pt-0 sm:pl-4">
            <p className="text-xs text-slate-400">Plan Step Completion</p>
            <p className="text-2xl font-semibold font-mono tabular-nums text-cyan-300 mt-1">
              {stepCompletionRate}
            </p>
            <p className="text-[11px] text-slate-500 font-mono tabular-nums mt-0.5">
              {metrics.completedPlanSteps}/{metrics.totalPlanSteps} steps
            </p>
          </div>
          <div className="pt-2 sm:pt-0 sm:pl-4">
            <p className="text-xs text-slate-400">CREATE Documents</p>
            <p className="text-2xl font-semibold font-mono tabular-nums text-white mt-1">
              {metrics.creationsCount}
            </p>
          </div>
          <div className="pt-2 sm:pt-0 sm:pl-4">
            <p className="text-xs text-slate-400">EXECUTE Completed</p>
            <p className="text-2xl font-semibold font-mono tabular-nums text-white mt-1">
              {metrics.executedActionsCount}
            </p>
            <p className="text-[11px] text-slate-500 font-mono tabular-nums mt-0.5">
              {metrics.pendingActionsCount} pending
            </p>
          </div>
          <div className="pt-2 sm:pt-0 sm:pl-4">
            <p className="text-xs text-slate-400">Progress Check-ins</p>
            <p className="text-2xl font-semibold font-mono tabular-nums text-white mt-1">
              {metrics.checkinsCount}
            </p>
          </div>
        </div>
      </section>

      {error && (
        <div
          role="alert"
          className="rounded-xl border border-rose-400/35 bg-rose-950/40 px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
        >
          <div className="flex items-start gap-2 text-sm text-rose-200">
            <AlertCircle className="w-4 h-4 mt-0.5 shrink-0 text-rose-300" />
            <span>{error}</span>
          </div>
          {isApproved && (
            <button
              type="button"
              onClick={() => void handleRunAnalysis()}
              disabled={analyzing}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-rose-500/20 hover:bg-rose-500/30 border border-rose-400/40 text-xs font-medium text-rose-100 transition-colors cursor-pointer whitespace-nowrap self-start sm:self-auto"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Retry Analysis</span>
            </button>
          )}
        </div>
      )}

      {/* Two-Column Action Row: Log Check-in + Generate Insights */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        {/* Log Check-in */}
        <section className="lg:col-span-5 glass-surface rounded-2xl p-5 sm:p-6 flex flex-col justify-between space-y-4">
          <div className="space-y-4">
            <div>
              <h2 className="text-base font-semibold text-white">Log a Progress Check-in</h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Capture wins, friction, or focus energy so your insights reflect real life outside
                the app too.
              </p>
            </div>

            <form onSubmit={handleSaveCheckin} className="space-y-3.5">
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label htmlFor="checkin-area" className="block text-xs font-medium text-slate-300">
                    Focus Area
                  </label>
                  <select
                    id="checkin-area"
                    value={focusArea}
                    onChange={(e) => setFocusArea(e.target.value as PlanCategory)}
                    className="w-full rounded-xl bg-[#060B18]/90 border border-slate-700/80 px-3 py-2 text-xs text-slate-100 focus:border-violet-400/60 focus:outline-none"
                  >
                    {FOCUS_AREAS.map((area) => (
                      <option key={area} value={area} className="bg-[#090F20]">
                        {area}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1">
                  <span className="block text-xs font-medium text-slate-300">
                    Energy ({energyLevel}/5)
                  </span>
                  <div className="grid grid-cols-5 gap-1 p-1 rounded-xl bg-[#060B18]/90 border border-slate-800">
                    {[1, 2, 3, 4, 5].map((lvl) => (
                      <button
                        key={lvl}
                        type="button"
                        onClick={() => setEnergyLevel(lvl)}
                        className={`py-1 rounded-md text-xs font-mono tabular-nums transition-colors cursor-pointer ${
                          energyLevel === lvl
                            ? 'bg-violet-600 text-white'
                            : 'text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        {lvl}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <textarea
                rows={3}
                value={checkinNote}
                onChange={(e) => setCheckinNote(e.target.value)}
                maxLength={800}
                placeholder="What moved forward today, or what slowed you down?"
                className="w-full rounded-xl bg-[#060B18]/90 border border-slate-700/80 focus:border-violet-400/60 focus:outline-none px-3.5 py-2.5 text-sm text-slate-100 placeholder:text-slate-500 resize-none"
              />

              <button
                type="submit"
                disabled={savingCheckin || checkinNote.trim().length < 3}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-semibold text-white transition-colors disabled:opacity-40 cursor-pointer"
              >
                {savingCheckin ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <PlusCircle className="w-4 h-4" />
                )}
                <span>Save Check-in</span>
              </button>
            </form>
          </div>

          {checkins.length > 0 && (
            <div className="pt-4 border-t border-slate-800/80 space-y-2 max-h-44 overflow-y-auto pr-1">
              {checkins.slice(0, 5).map((ch) => (
                <div
                  key={ch.id}
                  className="flex items-start justify-between gap-2 text-xs text-slate-300"
                >
                  <div className="min-w-0">
                    <p className="text-[11px] text-slate-400 tabular-nums">
                      {ch.focusArea} · Energy {ch.energyLevel}/5 ·{' '}
                      {formatRelativeDate(ch.createdAt)}
                    </p>
                    <p className="text-slate-200 mt-0.5 leading-relaxed">{ch.note}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleDeleteCheckin(ch.id)}
                    aria-label="Delete check-in"
                    className="text-slate-600 hover:text-rose-400 p-0.5 shrink-0 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Generate Grounded Insight */}
        <section className="lg:col-span-7 glass-surface rounded-2xl p-5 sm:p-6 flex flex-col justify-between space-y-4">
          <div className="space-y-4">
            <div>
              <h2 className="text-base font-semibold text-white">Generate Progress Insights</h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Analyze your verified metrics, active plans, completed steps, and recent check-ins
                to surface practical next adjustments.
              </p>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="improve-focus" className="block text-xs font-medium text-slate-300">
                Optional Question or Focus for This Review
              </label>
              <textarea
                id="improve-focus"
                rows={3}
                value={userNote}
                onChange={(e) => setUserNote(e.target.value)}
                maxLength={1000}
                disabled={!isApproved || analyzing}
                placeholder="e.g., Where am I stalling on my current plans, and what should I simplify next week?"
                className="w-full rounded-xl bg-[#060B18]/90 border border-slate-700/80 focus:border-violet-400/60 focus:outline-none px-4 py-3 text-sm text-slate-100 placeholder:text-slate-500 resize-none disabled:opacity-50"
              />
            </div>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2 border-t border-slate-800/80">
            <p className="text-xs text-slate-400">
              {isApproved
                ? 'Ready to analyze your approved workspace data.'
                : 'Enable analysis permission at the top to unlock insights.'}
            </p>
            <button
              type="button"
              disabled={!isApproved || analyzing}
              onClick={() => void handleRunAnalysis()}
              className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-violet-600 via-blue-600 to-cyan-500 hover:from-violet-500 hover:to-cyan-400 text-white text-sm font-semibold transition-all disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer whitespace-nowrap shrink-0"
            >
              {analyzing ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Analyzing Progress...</span>
                </>
              ) : (
                <>
                  <TrendingUp className="w-4 h-4" />
                  <span>Analyze Approved Progress</span>
                </>
              )}
            </button>
          </div>
        </section>
      </div>

      {/* Saved Progress Insight Reports */}
      <section className="space-y-4">
        <div className="flex items-baseline justify-between">
          <h2 className="text-base font-semibold text-white">Saved Insight Reports</h2>
          <span className="text-xs text-slate-500 tabular-nums">{insights.length} reports</span>
        </div>

        {insights.length === 0 ? (
          <div className="glass-surface rounded-2xl p-12 text-center">
            <TrendingUp className="w-8 h-8 text-violet-300/70 mx-auto mb-3" />
            <h3 className="text-base font-semibold text-white">No insight reports yet</h3>
            <p className="text-sm text-slate-400 max-w-md mx-auto mt-1.5 leading-relaxed">
              Approve activity analysis above and run your first progress review to see grounded
              strengths, bottlenecks, and practical improvements.
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            {insights.map((report) => (
              <article key={report.id} className="glass-surface rounded-2xl p-5 sm:p-6 space-y-5">
                <div className="flex items-start justify-between gap-4 pb-4 border-b border-slate-800/80">
                  <div className="space-y-1">
                    <p className="text-xs text-slate-400 tabular-nums">
                      Snapshot · {formatRelativeDate(report.createdAt)} ·{' '}
                      {report.metricsSnapshot.completedPlanSteps}/
                      {report.metricsSnapshot.totalPlanSteps} plan steps ·{' '}
                      {report.metricsSnapshot.executedActionsCount} executed tasks
                    </p>
                    <p className="text-sm sm:text-base text-slate-100 leading-relaxed">
                      {report.summary}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleDeleteInsight(report.id)}
                    aria-label="Delete insight report"
                    className="p-2 rounded-lg text-slate-500 hover:text-rose-300 hover:bg-rose-500/10 transition-colors cursor-pointer shrink-0"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                  <div className="space-y-2">
                    <h3 className="text-xs font-semibold tracking-wider text-emerald-300">
                      What Is Working
                    </h3>
                    <ul className="space-y-2">
                      {report.strengths.map((s, idx) => (
                        <li
                          key={idx}
                          className="text-sm text-slate-300 leading-relaxed flex items-start gap-2"
                        >
                          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                          <span>{s}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  <div className="space-y-2">
                    <h3 className="text-xs font-semibold tracking-wider text-amber-300">
                      Observed Friction & Gaps
                    </h3>
                    <ul className="space-y-2">
                      {report.bottlenecks.map((b, idx) => (
                        <li
                          key={idx}
                          className="text-sm text-slate-300 leading-relaxed flex items-start gap-2"
                        >
                          <AlertCircle className="w-4 h-4 text-amber-300 shrink-0 mt-0.5" />
                          <span>{b}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>

                {report.recommendations.length > 0 && (
                  <div className="pt-4 border-t border-slate-800/80 space-y-3">
                    <h3 className="text-xs font-semibold tracking-wider text-cyan-300">
                      Practical Next Improvements
                    </h3>
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                      {report.recommendations.map((rec, idx) => {
                        const targetView = rec.module.toLowerCase() as ModuleView;
                        return (
                          <div
                            key={idx}
                            className="rounded-xl bg-[#060B18]/80 border border-slate-800/90 p-4 flex flex-col justify-between gap-3"
                          >
                            <div>
                              <p className="text-[11px] font-medium text-violet-300">
                                {rec.module}
                              </p>
                              <h4 className="text-sm font-semibold text-white mt-1">{rec.title}</h4>
                              <p className="text-xs text-slate-400 leading-relaxed mt-1">
                                {rec.action}
                              </p>
                            </div>
                            <button
                              type="button"
                              onClick={() => onNavigate(targetView)}
                              className="inline-flex items-center gap-1.5 text-xs font-medium text-cyan-300 hover:text-cyan-200 transition-colors cursor-pointer self-start"
                            >
                              <span>Open {rec.module}</span>
                              <ArrowRight className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </article>
            ))}
          </div>
        )}
      </section>
    </div>
  );
};
