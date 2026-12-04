import React, { useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ClipboardCopy,
  FileDown,
  Info,
  Loader2,
  Mail,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  XCircle,
} from 'lucide-react';
import { useZynexa } from '../../context/ZynexaContext';
import { callExecuteApi } from '../../lib/api';
import { formatFirestoreUserError } from '../../lib/firebase';
import {
  type ExecutionActionItem,
  type ExecutionActionType,
  formatRelativeDate,
} from '../../types/zynexa';

const EXAMPLE_TASKS = [
  'Create a calendar invite (.ics) for my 10:00 AM project review tomorrow for 45 minutes',
  'Draft a concise follow-up email to alex@example.com confirming Friday deliverables',
  'Export a weekly focus and hours tracking CSV template',
  'Post an update to my team Slack channel about our Q2 milestone',
];

const ACTION_TYPE_LABELS: Record<ExecutionActionType, string> = {
  email_draft: 'Email Draft (Local Mail Client)',
  calendar_ics: 'Calendar File (.ics Export)',
  markdown_export: 'Markdown File (.md Export)',
  csv_export: 'CSV Data File (.csv Export)',
  checklist_plan: 'Save Action Checklist to PLAN',
  external_handoff: 'External Service (Manual Handoff)',
};

function triggerFileDownload(content: string, fileName: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

export const ExecuteModule: React.FC = () => {
  const {
    actions,
    createExecutionAction,
    resolveExecutionAction,
    deleteExecutionAction,
    createPlan,
  } = useZynexa();

  const [requestText, setRequestText] = useState('');
  const [proposing, setProposing] = useState(false);
  const [processingId, setProcessingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<
    'all' | 'pending_approval' | 'completed' | 'rejected'
  >('all');

  const handlePropose = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const trimmed = requestText.trim();
    if (trimmed.length < 3) {
      setError('Describe the digital task you want ZYNEXA to prepare (at least 3 characters).');
      return;
    }

    setProposing(true);
    setError(null);
    try {
      const proposal = await callExecuteApi({ requestText: trimmed });
      await createExecutionAction({
        requestText: trimmed,
        title: proposal.title,
        actionType: proposal.actionType,
        executionCapability: proposal.executionCapability,
        proposedSummary: proposal.proposedSummary,
        payloadPreview: proposal.payloadPreview,
        honestyNote: proposal.honestyNote,
        mailtoRecipient: proposal.mailtoRecipient || '',
        mailtoSubject: proposal.mailtoSubject || '',
        fileName: proposal.fileName || '',
      });
      setRequestText('');
      setStatusFilter('all');
    } catch (err) {
      setError(formatFirestoreUserError(err, 'Unable to prepare or save action proposal.'));
    } finally {
      setProposing(false);
    }
  };

  const handleApproveAndExecute = async (action: ExecutionActionItem) => {
    if (action.status !== 'pending_approval') return;
    setProcessingId(action.id);
    setError(null);

    try {
      if (
        action.executionCapability === 'manual_handoff' ||
        action.actionType === 'external_handoff'
      ) {
        let copiedMsg = 'Payload prepared for manual handoff.';
        try {
          await navigator.clipboard.writeText(action.payloadPreview);
          copiedMsg =
            'Draft copied to your clipboard for manual handoff. ZYNEXA did not send or post anything to an external service.';
        } catch {
          copiedMsg =
            'Marked ready for manual handoff (clipboard unavailable). ZYNEXA did not send or post anything to an external service.';
        }
        await resolveExecutionAction(action.id, 'manual_handoff', copiedMsg);
        return;
      }

      if (action.actionType === 'calendar_ics') {
        const safeName = (action.fileName || 'zynexa-event.ics').replace(/[^a-zA-Z0-9._-]/g, '-');
        const finalName = safeName.endsWith('.ics') ? safeName : `${safeName}.ics`;
        triggerFileDownload(action.payloadPreview, finalName, 'text/calendar;charset=utf-8');
        await resolveExecutionAction(
          action.id,
          'executed',
          `Downloaded iCalendar file "${finalName}". Import it into your calendar app to finalize the event.`
        );
        return;
      }

      if (action.actionType === 'csv_export') {
        const safeName = (action.fileName || 'zynexa-export.csv').replace(/[^a-zA-Z0-9._-]/g, '-');
        const finalName = safeName.endsWith('.csv') ? safeName : `${safeName}.csv`;
        triggerFileDownload(action.payloadPreview, finalName, 'text/csv;charset=utf-8');
        await resolveExecutionAction(
          action.id,
          'executed',
          `Exported CSV file "${finalName}" to your device.`
        );
        return;
      }

      if (action.actionType === 'markdown_export') {
        const safeName = (action.fileName || 'zynexa-brief.md').replace(/[^a-zA-Z0-9._-]/g, '-');
        const finalName = safeName.endsWith('.md') ? safeName : `${safeName}.md`;
        triggerFileDownload(action.payloadPreview, finalName, 'text/markdown;charset=utf-8');
        await resolveExecutionAction(
          action.id,
          'executed',
          `Exported Markdown file "${finalName}" to your device.`
        );
        return;
      }

      if (action.actionType === 'email_draft') {
        const recipient = encodeURIComponent(action.mailtoRecipient || '');
        const subject = encodeURIComponent(action.mailtoSubject || action.title);
        const body = encodeURIComponent(action.payloadPreview.slice(0, 1800));
        try {
          await navigator.clipboard.writeText(action.payloadPreview);
        } catch {
          // Proceed to mailto link even if clipboard denied
        }
        const mailLink = document.createElement('a');
        mailLink.href = `mailto:${recipient}?subject=${subject}&body=${body}`;
        document.body.appendChild(mailLink);
        mailLink.click();
        mailLink.remove();
        await resolveExecutionAction(
          action.id,
          'executed',
          'Opened your local email client with the draft pre-filled and copied the body. Email is only sent when you confirm inside your mail app.'
        );
        return;
      }

      if (action.actionType === 'checklist_plan') {
        const lines = action.payloadPreview
          .split('\n')
          .map((l) => l.replace(/^[-*•\d.)\s]+/, '').trim())
          .filter((l) => l.length >= 3)
          .slice(0, 15);
        const steps = (lines.length > 0 ? lines : [action.title]).map((line, i) => ({
          id: `exec_step_${Date.now()}_${i + 1}`,
          title: line.slice(0, 140),
          details: 'Created via approved ZYNEXA EXECUTE task.',
          estimatedDuration: '30 min',
        }));

        await createPlan({
          title: action.title,
          category: 'Work',
          summary: action.proposedSummary,
          timeframe: 'Immediate',
          steps,
        });

        await resolveExecutionAction(
          action.id,
          'executed',
          `Saved "${action.title}" with ${steps.length} actionable steps directly into your PLAN module.`
        );
      }
    } catch (err) {
      setError(formatFirestoreUserError(err, 'Unable to execute or record approved action.'));
    } finally {
      setProcessingId(null);
    }
  };

  const handleReject = async (action: ExecutionActionItem) => {
    if (action.status !== 'pending_approval') return;
    setProcessingId(action.id);
    setError(null);
    try {
      await resolveExecutionAction(
        action.id,
        'rejected',
        'Rejected by user before execution. No action was taken.'
      );
    } catch (err) {
      setError(formatFirestoreUserError(err, 'Could not reject proposal.'));
    } finally {
      setProcessingId(null);
    }
  };

  const handleDelete = async (actionId: string) => {
    try {
      await deleteExecutionAction(actionId);
    } catch (err) {
      setError(formatFirestoreUserError(err, 'Could not delete action record.'));
    }
  };

  const filteredActions = actions.filter((a) => {
    if (statusFilter === 'all') return true;
    if (statusFilter === 'pending_approval') return a.status === 'pending_approval';
    if (statusFilter === 'completed')
      return a.status === 'executed' || a.status === 'manual_handoff';
    return a.status === 'rejected';
  });

  const pendingCount = actions.filter((a) => a.status === 'pending_approval').length;

  return (
    <div className="space-y-6 pb-8">
      <div>
        <p className="text-xs font-medium tracking-[0.18em] text-sky-300">EXECUTE</p>
        <h1 className="text-2xl sm:text-3xl font-semibold text-white mt-1">
          Approval-First Task Execution
        </h1>
        <p className="text-sm text-slate-400 mt-1">
          Prepare digital tasks with full transparency. ZYNEXA previews every proposed action,
          requires your explicit approval, and never pretends an unconnected external action ran.
        </p>
      </div>

      {/* Proposal Builder */}
      <section className="glass-surface rounded-2xl p-5 sm:p-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-4">
          <h2 className="text-base font-semibold text-white">Propose a Digital Task</h2>
          <span className="text-xs text-slate-400">
            Zero silent execution · Explicit approval required
          </span>
        </div>

        <form onSubmit={handlePropose} className="space-y-4">
          <textarea
            rows={3}
            value={requestText}
            onChange={(e) => {
              setRequestText(e.target.value);
              if (error) setError(null);
            }}
            maxLength={2000}
            disabled={proposing}
            placeholder="Describe a digital task to prepare (e.g., export a calendar invite, draft an email for your mail app, export a CSV/Markdown file, or prepare a handoff payload)..."
            className="w-full rounded-xl bg-[#060B18]/90 border border-slate-700/80 focus:border-sky-400/60 focus:outline-none focus:ring-2 focus:ring-sky-500/20 px-4 py-3 text-sm text-slate-100 placeholder:text-slate-500 resize-none"
          />

          <div className="flex flex-wrap gap-2">
            {EXAMPLE_TASKS.map((ex) => (
              <button
                key={ex}
                type="button"
                disabled={proposing}
                onClick={() => setRequestText(ex)}
                className="text-left text-xs text-slate-300 hover:text-white bg-slate-900/70 hover:bg-slate-800/80 border border-slate-800 hover:border-sky-400/35 rounded-lg px-3 py-1.5 transition-colors cursor-pointer"
              >
                {ex}
              </button>
            ))}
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
              {requestText.trim().length >= 3 && (
                <button
                  type="button"
                  onClick={() => void handlePropose()}
                  disabled={proposing}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-rose-500/20 hover:bg-rose-500/30 border border-rose-400/40 text-xs font-medium text-rose-100 transition-colors cursor-pointer whitespace-nowrap self-start sm:self-auto"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Retry</span>
                </button>
              )}
            </div>
          )}

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={proposing || requestText.trim().length < 3}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-sky-500 to-blue-600 hover:from-sky-400 hover:to-blue-500 text-white text-sm font-semibold transition-all disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer whitespace-nowrap"
            >
              {proposing ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Preparing Proposal...</span>
                </>
              ) : (
                <>
                  <ShieldCheck className="w-4 h-4" />
                  <span>Preview Proposed Action</span>
                </>
              )}
            </button>
          </div>
        </form>
      </section>

      {/* Queue & Audit History */}
      <section className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-white">Action Queue & Audit Log</h2>
            <p className="text-xs text-slate-400 tabular-nums mt-0.5">
              {pendingCount} awaiting approval · {actions.length} total recorded
            </p>
          </div>

          <div className="flex items-center gap-1 p-1 rounded-xl bg-[#060B18]/85 border border-slate-800 self-start sm:self-auto">
            {(
              [
                { id: 'all', label: 'All' },
                { id: 'pending_approval', label: 'Pending' },
                { id: 'completed', label: 'Completed' },
                { id: 'rejected', label: 'Rejected' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setStatusFilter(tab.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  statusFilter === tab.id
                    ? 'bg-slate-800 text-white'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {filteredActions.length === 0 ? (
          <div className="glass-surface rounded-2xl p-12 text-center">
            <ShieldCheck className="w-8 h-8 text-sky-300/70 mx-auto mb-3" />
            <h3 className="text-base font-semibold text-white">No proposed actions yet</h3>
            <p className="text-sm text-slate-400 max-w-md mx-auto mt-1.5 leading-relaxed">
              Submit a task above to inspect the exact proposed action, payload, and execution
              boundaries before deciding whether to approve it.
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            {filteredActions.map((action) => {
              const isPending = action.status === 'pending_approval';
              const isManual =
                action.executionCapability === 'manual_handoff' ||
                action.actionType === 'external_handoff';
              const isBusy = processingId === action.id;

              const statusLabel =
                action.status === 'pending_approval'
                  ? 'Pending your approval'
                  : action.status === 'executed'
                    ? 'Executed locally'
                    : action.status === 'manual_handoff'
                      ? 'Prepared for manual handoff (not sent externally)'
                      : 'Rejected by user';

              const statusTone =
                action.status === 'pending_approval'
                  ? 'text-amber-300'
                  : action.status === 'executed'
                    ? 'text-emerald-300'
                    : action.status === 'manual_handoff'
                      ? 'text-sky-300'
                      : 'text-slate-400';

              return (
                <article key={action.id} className="glass-surface rounded-2xl p-5 sm:p-6 space-y-4">
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
                        <span className={`font-medium ${statusTone}`}>{statusLabel}</span>
                        <span className="text-slate-600" aria-hidden="true">
                          ·
                        </span>
                        <span className="text-slate-400">
                          {ACTION_TYPE_LABELS[action.actionType]}
                        </span>
                        <span className="text-slate-600" aria-hidden="true">
                          ·
                        </span>
                        <span className="text-slate-500 tabular-nums">
                          {formatRelativeDate(action.createdAt)}
                        </span>
                      </div>
                      <h3 className="text-lg font-semibold text-white">{action.title}</h3>
                      <p className="text-sm text-slate-300 leading-relaxed">
                        {action.proposedSummary}
                      </p>
                    </div>

                    <button
                      type="button"
                      onClick={() => void handleDelete(action.id)}
                      aria-label={`Delete action ${action.title}`}
                      className="p-2 rounded-lg text-slate-500 hover:text-rose-300 hover:bg-rose-500/10 border border-transparent hover:border-rose-400/25 transition-colors cursor-pointer self-start shrink-0"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>

                  {/* Honesty / Capability Disclosure */}
                  <div
                    className={`rounded-xl px-4 py-3 border text-xs leading-relaxed flex items-start gap-2.5 ${
                      isManual
                        ? 'bg-amber-950/30 border-amber-400/30 text-amber-100'
                        : 'bg-sky-950/25 border-sky-400/25 text-sky-100'
                    }`}
                  >
                    {isManual ? (
                      <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5 text-amber-300" />
                    ) : (
                      <Info className="w-4 h-4 shrink-0 mt-0.5 text-sky-300" />
                    )}
                    <div>
                      <span className="font-semibold">Execution boundary: </span>
                      {action.honestyNote}
                    </div>
                  </div>

                  {/* Exact Payload Preview */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs text-slate-400">
                      <span>Proposed Payload Preview</span>
                      {action.fileName && (
                        <span className="font-mono text-slate-300">{action.fileName}</span>
                      )}
                      {action.mailtoRecipient && (
                        <span className="font-mono text-slate-300">
                          To: {action.mailtoRecipient}
                        </span>
                      )}
                    </div>
                    <pre className="rounded-xl bg-[#050914] border border-slate-800/90 p-4 text-xs font-mono text-slate-200 whitespace-pre-wrap break-words max-h-60 overflow-y-auto leading-relaxed">
                      {action.payloadPreview}
                    </pre>
                  </div>

                  {/* Approval Gate OR Immutable Outcome */}
                  {isPending ? (
                    <div className="pt-2 flex flex-wrap items-center justify-end gap-3 border-t border-slate-800/80">
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleReject(action)}
                        className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-rose-950/50 border border-slate-700 hover:border-rose-400/40 text-xs font-semibold text-slate-200 hover:text-rose-200 transition-colors cursor-pointer disabled:opacity-40 whitespace-nowrap"
                      >
                        <XCircle className="w-4 h-4" />
                        <span>Reject</span>
                      </button>

                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleApproveAndExecute(action)}
                        className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-blue-600 to-cyan-500 hover:from-blue-500 hover:to-cyan-400 text-white text-xs font-semibold transition-all cursor-pointer disabled:opacity-40 whitespace-nowrap"
                      >
                        {isBusy ? (
                          <Loader2 className="w-4 h-4 animate-spin" />
                        ) : isManual ? (
                          <ClipboardCopy className="w-4 h-4" />
                        ) : action.actionType === 'email_draft' ? (
                          <Mail className="w-4 h-4" />
                        ) : action.actionType === 'checklist_plan' ? (
                          <CheckCircle2 className="w-4 h-4" />
                        ) : (
                          <FileDown className="w-4 h-4" />
                        )}
                        <span>
                          {isManual
                            ? 'Approve & Copy for Manual Handoff'
                            : 'Approve & Execute Action'}
                        </span>
                      </button>
                    </div>
                  ) : (
                    <div className="pt-3 border-t border-slate-800/80 flex items-start gap-2.5 text-xs text-slate-300">
                      {action.status === 'rejected' ? (
                        <XCircle className="w-4 h-4 text-slate-500 shrink-0 mt-0.5" />
                      ) : (
                        <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                      )}
                      <p className="leading-relaxed">{action.executionResult}</p>
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
};
