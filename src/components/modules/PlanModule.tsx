import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckSquare,
  Clock,
  Loader2,
  Plus,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import { useZynexa } from '../../context/ZynexaContext';
import { callPlanApi } from '../../lib/api';
import { formatFirestoreUserError } from '../../lib/firebase';
import { formatRelativeDate, type PlanCategory } from '../../types/zynexa';

const CATEGORIES: PlanCategory[] = ['Study', 'Work', 'Business', 'Personal'];
const TIMEFRAME_PRESETS = ['7 Days', '2 Weeks', '30 Days', '90 Days'];

export const PlanModule: React.FC = () => {
  const { plans, createPlan, togglePlanStep, addCustomPlanStep, deletePlan } = useZynexa();

  const [goal, setGoal] = useState('');
  const [category, setCategory] = useState<PlanCategory>('Work');
  const [timeframe, setTimeframe] = useState('30 Days');
  const [context, setContext] = useState('');

  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [filterCategory, setFilterCategory] = useState<'All' | PlanCategory>('All');
  const [selectedPlanId, setSelectedPlanId] = useState<string | null>(null);

  const [newStepTitle, setNewStepTitle] = useState('');
  const [newStepDuration, setNewStepDuration] = useState('30 min');
  const [addingStep, setAddingStep] = useState(false);
  const [togglingStepId, setTogglingStepId] = useState<string | null>(null);

  const filteredPlans =
    filterCategory === 'All' ? plans : plans.filter((p) => p.category === filterCategory);

  useEffect(() => {
    if (!selectedPlanId && filteredPlans.length > 0) {
      setSelectedPlanId(filteredPlans[0].id);
    } else if (selectedPlanId && !plans.some((p) => p.id === selectedPlanId)) {
      setSelectedPlanId(filteredPlans[0]?.id ?? null);
    }
  }, [plans, filteredPlans, selectedPlanId]);

  const activePlan = plans.find((p) => p.id === selectedPlanId) ?? null;

  const handleGeneratePlan = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const trimmedGoal = goal.trim();
    const trimmedTimeframe = timeframe.trim();
    if (trimmedGoal.length < 3) {
      setError('Describe your goal with at least 3 characters.');
      return;
    }
    if (!trimmedTimeframe) {
      setError('Enter a target timeframe for your plan.');
      return;
    }

    setGenerating(true);
    setError(null);
    try {
      const generated = await callPlanApi({
        goal: trimmedGoal,
        category,
        timeframe: trimmedTimeframe,
        context: context.trim() || undefined,
      });

      const savedId = await createPlan({
        title: generated.title,
        category,
        summary: generated.summary,
        timeframe: generated.timeframe,
        steps: generated.steps,
      });

      setSelectedPlanId(savedId);
      setFilterCategory('All');
      setGoal('');
      setContext('');
    } catch (err) {
      setError(formatFirestoreUserError(err, 'Unable to generate or save plan right now.'));
    } finally {
      setGenerating(false);
    }
  };

  const handleToggleStep = async (stepId: string) => {
    if (!activePlan) return;
    setTogglingStepId(stepId);
    try {
      await togglePlanStep(activePlan, stepId);
    } catch (err) {
      setError(formatFirestoreUserError(err, 'Could not update step.'));
    } finally {
      setTogglingStepId(null);
    }
  };

  const handleAddStep = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activePlan || !newStepTitle.trim()) return;
    setAddingStep(true);
    setError(null);
    try {
      await addCustomPlanStep(activePlan, newStepTitle.trim(), newStepDuration.trim());
      setNewStepTitle('');
    } catch (err) {
      setError(formatFirestoreUserError(err, 'Could not add custom step.'));
    } finally {
      setAddingStep(false);
    }
  };

  const handleDeletePlan = async (planId: string) => {
    try {
      await deletePlan(planId);
      if (selectedPlanId === planId) {
        setSelectedPlanId(null);
      }
    } catch (err) {
      setError(formatFirestoreUserError(err, 'Could not delete plan.'));
    }
  };

  return (
    <div className="space-y-6 pb-8">
      <div>
        <p className="text-xs font-medium tracking-[0.18em] text-blue-400">PLAN</p>
        <h1 className="text-2xl sm:text-3xl font-semibold text-white mt-1">
          Goal & Roadmap Architect
        </h1>
        <p className="text-sm text-slate-400 mt-1">
          Build personalized study, work, business, and personal plans organized into trackable steps.
        </p>
      </div>

      {/* Plan Generator Form */}
      <section className="glass-surface rounded-2xl p-5 sm:p-6">
        <h2 className="text-base font-semibold text-white mb-4">Create a New Plan</h2>
        <form onSubmit={handleGeneratePlan} className="space-y-4">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            <div className="lg:col-span-6 space-y-1.5">
              <label htmlFor="plan-goal" className="block text-xs font-medium text-slate-300">
                Goal
              </label>
              <input
                id="plan-goal"
                type="text"
                value={goal}
                onChange={(e) => {
                  setGoal(e.target.value);
                  if (error) setError(null);
                }}
                maxLength={1000}
                disabled={generating}
                placeholder="e.g., Launch a freelance product design portfolio and land 2 clients"
                className="w-full rounded-xl bg-[#060B18]/90 border border-slate-700/80 focus:border-blue-400/60 focus:outline-none focus:ring-2 focus:ring-blue-500/20 px-4 py-2.5 text-sm text-slate-100 placeholder:text-slate-500"
              />
            </div>

            <div className="lg:col-span-3 space-y-1.5">
              <span className="block text-xs font-medium text-slate-300">Category</span>
              <div className="grid grid-cols-4 gap-1 p-1 rounded-xl bg-[#060B18]/90 border border-slate-800">
                {CATEGORIES.map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    disabled={generating}
                    onClick={() => setCategory(cat)}
                    className={`py-1.5 text-xs font-medium rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
                      category === cat
                        ? 'bg-blue-600 text-white'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {cat}
                  </button>
                ))}
              </div>
            </div>

            <div className="lg:col-span-3 space-y-1.5">
              <label htmlFor="plan-timeframe" className="block text-xs font-medium text-slate-300">
                Timeframe
              </label>
              <input
                id="plan-timeframe"
                type="text"
                value={timeframe}
                onChange={(e) => setTimeframe(e.target.value)}
                maxLength={100}
                disabled={generating}
                placeholder="e.g., 30 Days"
                className="w-full rounded-xl bg-[#060B18]/90 border border-slate-700/80 focus:border-blue-400/60 focus:outline-none focus:ring-2 focus:ring-blue-500/20 px-4 py-2.5 text-sm text-slate-100 placeholder:text-slate-500"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs text-slate-500">Quick timeframes:</span>
            {TIMEFRAME_PRESETS.map((preset) => (
              <button
                key={preset}
                type="button"
                disabled={generating}
                onClick={() => setTimeframe(preset)}
                className={`px-2.5 py-1 rounded-lg text-xs transition-colors cursor-pointer ${
                  timeframe === preset
                    ? 'bg-blue-500/20 text-blue-200 border border-blue-400/40'
                    : 'bg-slate-900/70 text-slate-400 hover:text-slate-200 border border-slate-800'
                }`}
              >
                {preset}
              </button>
            ))}
          </div>

          <div className="space-y-1.5">
            <label htmlFor="plan-context" className="block text-xs font-medium text-slate-300">
              Constraints or Starting Point (optional)
            </label>
            <textarea
              id="plan-context"
              rows={2}
              value={context}
              onChange={(e) => setContext(e.target.value)}
              maxLength={1500}
              disabled={generating}
              placeholder="e.g., I have 90 minutes each weekday evening and a beginner level in TypeScript."
              className="w-full rounded-xl bg-[#060B18]/90 border border-slate-700/80 focus:border-blue-400/60 focus:outline-none focus:ring-2 focus:ring-blue-500/20 px-4 py-2.5 text-sm text-slate-100 placeholder:text-slate-500 resize-none"
            />
          </div>

          {error && (
            <div
              role="alert"
              className="rounded-xl border border-rose-400/35 bg-rose-950/40 px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
            >
              <div className="flex items-start gap-2 text-sm text-rose-200">
                <AlertCircle className="w-4 h-4 mt-0.5 shrink-0 text-rose-300" />
                <span>{error}</span>
              </div>
              <button
                type="button"
                onClick={() => void handleGeneratePlan()}
                disabled={generating}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-rose-500/20 hover:bg-rose-500/30 border border-rose-400/40 text-xs font-medium text-rose-100 transition-colors cursor-pointer self-start sm:self-auto whitespace-nowrap"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Retry</span>
              </button>
            </div>
          )}

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={generating || goal.trim().length < 3}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-blue-600 to-cyan-500 hover:from-blue-500 hover:to-cyan-400 text-white text-sm font-semibold transition-all disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer whitespace-nowrap"
            >
              {generating ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Building Plan...</span>
                </>
              ) : (
                <>
                  <CheckSquare className="w-4 h-4" />
                  <span>Generate Plan</span>
                </>
              )}
            </button>
          </div>
        </form>
      </section>

      {/* Saved Plans Library + Active Plan Review */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        <aside className="lg:col-span-4 glass-surface rounded-2xl p-4 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-white">Your Plans</h2>
            <span className="text-xs text-slate-500 tabular-nums">{filteredPlans.length}</span>
          </div>

          <div className="flex flex-wrap gap-1 p-1 rounded-xl bg-[#060B18]/80 border border-slate-800/90">
            {(['All', ...CATEGORIES] as const).map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setFilterCategory(cat)}
                className={`px-2.5 py-1 rounded-lg text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  filterCategory === cat
                    ? 'bg-slate-800 text-white'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>

          {filteredPlans.length === 0 ? (
            <div className="py-10 text-center px-3">
              <p className="text-sm text-slate-300 font-medium">No saved plans yet</p>
              <p className="text-xs text-slate-500 mt-1">
                Describe a goal above to build your first step-by-step plan.
              </p>
            </div>
          ) : (
            <div className="space-y-2 max-h-[520px] overflow-y-auto pr-1">
              {filteredPlans.map((plan) => {
                const isSelected = plan.id === selectedPlanId;
                const pct =
                  plan.totalStepsCount > 0
                    ? Math.round((plan.completedStepsCount / plan.totalStepsCount) * 100)
                    : 0;
                return (
                  <button
                    key={plan.id}
                    type="button"
                    onClick={() => setSelectedPlanId(plan.id)}
                    className={`w-full text-left rounded-xl p-3.5 transition-colors cursor-pointer border ${
                      isSelected
                        ? 'bg-blue-500/12 border-blue-400/40'
                        : 'bg-transparent border-slate-800/60 hover:bg-slate-800/40'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 text-xs text-slate-400">
                      <span>
                        {plan.category} · {plan.timeframe}
                      </span>
                      <span className="font-mono tabular-nums text-blue-300">{pct}%</span>
                    </div>
                    <p className="text-sm font-medium text-white mt-1 line-clamp-2">{plan.title}</p>
                    <div className="mt-2.5 h-1.5 rounded-full bg-slate-800 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-blue-500 to-cyan-400 transition-all"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </aside>

        <section className="lg:col-span-8 glass-surface rounded-2xl p-5 sm:p-6">
          {!activePlan ? (
            <div className="py-16 text-center max-w-md mx-auto">
              <CheckSquare className="w-8 h-8 text-blue-400/70 mx-auto mb-3" />
              <h3 className="text-base font-semibold text-white">Review your roadmap here</h3>
              <p className="text-sm text-slate-400 mt-1.5 leading-relaxed">
                Select any saved plan on the left or generate a new plan above to track progress step
                by step.
              </p>
            </div>
          ) : (
            <div className="space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 pb-5 border-b border-slate-800/80">
                <div className="space-y-1.5 min-w-0">
                  <p className="text-xs text-slate-400 tabular-nums">
                    {activePlan.category} · {activePlan.timeframe} · Updated{' '}
                    {formatRelativeDate(activePlan.updatedAt)}
                  </p>
                  <h2 className="text-xl font-semibold text-white">{activePlan.title}</h2>
                  {activePlan.summary && (
                    <p className="text-sm text-slate-300 leading-relaxed">{activePlan.summary}</p>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => void handleDeletePlan(activePlan.id)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium text-slate-400 hover:text-rose-300 hover:bg-rose-500/10 border border-slate-800 hover:border-rose-400/30 transition-colors cursor-pointer self-start shrink-0 whitespace-nowrap"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Delete</span>
                </button>
              </div>

              {/* Progress summary bar */}
              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-slate-300 font-medium">Actionable Steps Progress</span>
                  <span className="font-mono tabular-nums text-cyan-300">
                    {activePlan.completedStepsCount} / {activePlan.totalStepsCount} completed
                  </span>
                </div>
                <div className="h-2 rounded-full bg-slate-800/90 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-blue-500 via-cyan-400 to-purple-400 transition-all"
                    style={{
                      width: `${
                        activePlan.totalStepsCount > 0
                          ? Math.round(
                              (activePlan.completedStepsCount / activePlan.totalStepsCount) * 100
                            )
                          : 0
                      }%`,
                    }}
                  />
                </div>
              </div>

              {/* Interactive Checklist */}
              <div className="divide-y divide-slate-800/70">
                {activePlan.steps.map((step, index) => (
                  <div key={step.id} className="py-4 flex items-start gap-3.5">
                    <button
                      type="button"
                      disabled={togglingStepId === step.id}
                      onClick={() => void handleToggleStep(step.id)}
                      aria-label={
                        step.completed
                          ? `Mark step ${index + 1} incomplete`
                          : `Mark step ${index + 1} complete`
                      }
                      className={`mt-0.5 w-5 h-5 rounded-md border flex items-center justify-center shrink-0 transition-colors cursor-pointer ${
                        step.completed
                          ? 'bg-cyan-500 border-cyan-400 text-slate-950'
                          : 'bg-[#060B18] border-slate-600 hover:border-cyan-400'
                      }`}
                    >
                      {step.completed && <Check className="w-3.5 h-3.5 stroke-[3]" />}
                    </button>

                    <div className="min-w-0 flex-1">
                      <div className="flex flex-col sm:flex-row sm:items-baseline justify-between gap-1">
                        <h3
                          className={`text-sm font-medium ${
                            step.completed ? 'line-through text-slate-500' : 'text-slate-100'
                          }`}
                        >
                          {index + 1}. {step.title}
                        </h3>
                        <span className="inline-flex items-center gap-1 text-xs text-slate-400 font-mono tabular-nums shrink-0">
                          <Clock className="w-3 h-3" />
                          {step.estimatedDuration}
                        </span>
                      </div>
                      {step.details && (
                        <p
                          className={`text-xs leading-relaxed mt-1 ${
                            step.completed ? 'text-slate-600' : 'text-slate-400'
                          }`}
                        >
                          {step.details}
                        </p>
                      )}
                    </div>
                  </div>
                ))}
              </div>

              {/* Add Custom Step */}
              {activePlan.steps.length < 30 && (
                <form
                  onSubmit={handleAddStep}
                  className="pt-4 border-t border-slate-800/80 flex flex-col sm:flex-row gap-2.5"
                >
                  <input
                    type="text"
                    value={newStepTitle}
                    onChange={(e) => setNewStepTitle(e.target.value)}
                    maxLength={140}
                    placeholder="Add a custom step to this plan..."
                    className="flex-1 rounded-xl bg-[#060B18]/90 border border-slate-700/80 focus:border-blue-400/60 focus:outline-none px-3.5 py-2 text-sm text-slate-100 placeholder:text-slate-500"
                  />
                  <input
                    type="text"
                    value={newStepDuration}
                    onChange={(e) => setNewStepDuration(e.target.value)}
                    maxLength={40}
                    placeholder="30 min"
                    className="sm:w-28 rounded-xl bg-[#060B18]/90 border border-slate-700/80 focus:border-blue-400/60 focus:outline-none px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500"
                  />
                  <button
                    type="submit"
                    disabled={addingStep || !newStepTitle.trim()}
                    className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-semibold text-white transition-colors disabled:opacity-40 cursor-pointer whitespace-nowrap"
                  >
                    <Plus className="w-4 h-4" />
                    <span>Add Step</span>
                  </button>
                </form>
              )}
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
