import React, { useEffect, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import {
  AlertCircle,
  Check,
  Copy,
  Download,
  FilePenLine,
  Loader2,
  RotateCcw,
  Save,
  Search,
  Trash2,
} from 'lucide-react';
import { useZynexa } from '../../context/ZynexaContext';
import { callCreateApi } from '../../lib/api';
import { formatFirestoreUserError } from '../../lib/firebase';
import { formatRelativeDate } from '../../types/zynexa';

const CONTENT_TYPES = [
  'Structured Document',
  'Email Draft',
  'Study Notes',
  'Project Proposal',
  'SOP / Checklist',
  'Executive Brief',
];

const TONES = ['Clear & Executive', 'Concise & Direct', 'Analytical', 'Warm & Persuasive'];

export const CreateModule: React.FC = () => {
  const { creations, createCreation, updateCreation, deleteCreation } = useZynexa();

  const [prompt, setPrompt] = useState('');
  const [contentType, setContentType] = useState(CONTENT_TYPES[0]);
  const [tone, setTone] = useState(TONES[0]);
  const [audience, setAudience] = useState('');

  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [editorMode, setEditorMode] = useState<'edit' | 'preview'>('preview');

  const [draftTitle, setDraftTitle] = useState('');
  const [draftContent, setDraftContent] = useState('');
  const [saving, setSaving] = useState(false);
  const [saveFeedback, setSaveFeedback] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const filteredCreations = creations.filter((item) => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return true;
    return (
      item.title.toLowerCase().includes(q) ||
      item.contentType.toLowerCase().includes(q) ||
      item.content.toLowerCase().includes(q)
    );
  });

  useEffect(() => {
    if (!selectedId && filteredCreations.length > 0) {
      setSelectedId(filteredCreations[0].id);
    } else if (selectedId && !creations.some((c) => c.id === selectedId)) {
      setSelectedId(filteredCreations[0]?.id ?? null);
    }
  }, [creations, filteredCreations, selectedId]);

  const activeCreation = creations.find((c) => c.id === selectedId) ?? null;

  useEffect(() => {
    if (activeCreation) {
      setDraftTitle(activeCreation.title);
      setDraftContent(activeCreation.content);
      setSaveFeedback(null);
    } else {
      setDraftTitle('');
      setDraftContent('');
    }
  }, [activeCreation?.id]);

  const hasUnsavedChanges =
    Boolean(activeCreation) &&
    (draftTitle !== activeCreation?.title || draftContent !== activeCreation?.content);

  const handleGenerate = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const trimmed = prompt.trim();
    if (trimmed.length < 3) {
      setError('Describe what you want ZYNEXA to create (at least 3 characters).');
      return;
    }

    setGenerating(true);
    setError(null);
    try {
      const result = await callCreateApi({
        prompt: trimmed,
        contentType,
        tone,
        audience: audience.trim() || undefined,
      });

      const savedId = await createCreation({
        title: result.title,
        contentType,
        tone,
        prompt: trimmed,
        content: result.content,
      });

      setSelectedId(savedId);
      setDraftTitle(result.title);
      setDraftContent(result.content);
      setEditorMode('preview');
      setPrompt('');
    } catch (err) {
      setError(formatFirestoreUserError(err, 'Unable to generate or save content right now.'));
    } finally {
      setGenerating(false);
    }
  };

  const handleSaveEdits = async () => {
    if (!activeCreation) return;
    if (!draftTitle.trim() || !draftContent.trim()) {
      setError('Both title and document content are required to save.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await updateCreation(activeCreation.id, draftTitle.trim(), draftContent.trim());
      setSaveFeedback('Saved to Firestore');
      setTimeout(() => setSaveFeedback(null), 2500);
    } catch (err) {
      setError(formatFirestoreUserError(err, 'Unable to save edits.'));
    } finally {
      setSaving(false);
    }
  };

  const handleCopy = async () => {
    if (!draftContent) return;
    try {
      await navigator.clipboard.writeText(`# ${draftTitle}\n\n${draftContent}`);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setError('Clipboard permission was unavailable in this browser.');
    }
  };

  const handleDownload = () => {
    if (!draftContent) return;
    const slug = (draftTitle || 'zynexa-document')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 50);
    const blob = new Blob([`# ${draftTitle}\n\n${draftContent}\n`], {
      type: 'text/markdown;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${slug || 'zynexa-document'}.md`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };

  const handleDelete = async (id: string) => {
    try {
      await deleteCreation(id);
      if (selectedId === id) {
        setSelectedId(null);
      }
    } catch (err) {
      setError(formatFirestoreUserError(err, 'Could not delete document.'));
    }
  };

  return (
    <div className="space-y-6 pb-8">
      <div>
        <p className="text-xs font-medium tracking-[0.18em] text-purple-400">CREATE</p>
        <h1 className="text-2xl sm:text-3xl font-semibold text-white mt-1">
          Structured Content Studio
        </h1>
        <p className="text-sm text-slate-400 mt-1">
          Generate structured documents, written content, and work materials — then review, edit, and
          export directly.
        </p>
      </div>

      {/* Content Generator */}
      <section className="glass-surface rounded-2xl p-5 sm:p-6">
        <h2 className="text-base font-semibold text-white mb-4">Generate New Material</h2>
        <form onSubmit={handleGenerate} className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="space-y-1.5">
              <label htmlFor="create-type" className="block text-xs font-medium text-slate-300">
                Format
              </label>
              <select
                id="create-type"
                value={contentType}
                onChange={(e) => setContentType(e.target.value)}
                disabled={generating}
                className="w-full rounded-xl bg-[#060B18]/90 border border-slate-700/80 focus:border-purple-400/60 focus:outline-none px-3.5 py-2.5 text-sm text-slate-100"
              >
                {CONTENT_TYPES.map((t) => (
                  <option key={t} value={t} className="bg-[#090F20]">
                    {t}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="create-tone" className="block text-xs font-medium text-slate-300">
                Tone
              </label>
              <select
                id="create-tone"
                value={tone}
                onChange={(e) => setTone(e.target.value)}
                disabled={generating}
                className="w-full rounded-xl bg-[#060B18]/90 border border-slate-700/80 focus:border-purple-400/60 focus:outline-none px-3.5 py-2.5 text-sm text-slate-100"
              >
                {TONES.map((t) => (
                  <option key={t} value={t} className="bg-[#090F20]">
                    {t}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="create-audience" className="block text-xs font-medium text-slate-300">
                Target Audience (optional)
              </label>
              <input
                id="create-audience"
                type="text"
                value={audience}
                onChange={(e) => setAudience(e.target.value)}
                maxLength={120}
                disabled={generating}
                placeholder="e.g., Engineering team, client, or myself"
                className="w-full rounded-xl bg-[#060B18]/90 border border-slate-700/80 focus:border-purple-400/60 focus:outline-none px-3.5 py-2.5 text-sm text-slate-100 placeholder:text-slate-500"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="create-prompt" className="block text-xs font-medium text-slate-300">
              Instructions
            </label>
            <textarea
              id="create-prompt"
              rows={3}
              value={prompt}
              onChange={(e) => {
                setPrompt(e.target.value);
                if (error) setError(null);
              }}
              maxLength={3000}
              disabled={generating}
              placeholder="Describe the structure, key points, and outcome you need in this document..."
              className="w-full rounded-xl bg-[#060B18]/90 border border-slate-700/80 focus:border-purple-400/60 focus:outline-none focus:ring-2 focus:ring-purple-500/20 px-4 py-3 text-sm text-slate-100 placeholder:text-slate-500 resize-none"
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
                onClick={() => void handleGenerate()}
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
              disabled={generating || prompt.trim().length < 3}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-purple-600 via-blue-600 to-cyan-500 hover:from-purple-500 hover:to-cyan-400 text-white text-sm font-semibold transition-all disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer whitespace-nowrap"
            >
              {generating ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Generating Content...</span>
                </>
              ) : (
                <>
                  <FilePenLine className="w-4 h-4" />
                  <span>Generate Draft</span>
                </>
              )}
            </button>
          </div>
        </form>
      </section>

      {/* Library + Review/Edit Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        <aside className="lg:col-span-4 glass-surface rounded-2xl p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-white">Saved Documents</h2>
            <span className="text-xs text-slate-500 tabular-nums">{filteredCreations.length}</span>
          </div>

          <div className="relative">
            <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search documents..."
              className="w-full rounded-xl bg-[#060B18]/80 border border-slate-800 focus:border-purple-400/50 focus:outline-none pl-9 pr-3 py-2 text-xs text-slate-100 placeholder:text-slate-500"
            />
          </div>

          {filteredCreations.length === 0 ? (
            <div className="py-10 text-center px-3">
              <p className="text-sm text-slate-300 font-medium">No documents found</p>
              <p className="text-xs text-slate-500 mt-1">
                Generate your first document above and edit it directly here.
              </p>
            </div>
          ) : (
            <div className="space-y-2 max-h-[520px] overflow-y-auto pr-1">
              {filteredCreations.map((item) => {
                const isSelected = item.id === selectedId;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setSelectedId(item.id)}
                    className={`w-full text-left rounded-xl p-3.5 transition-colors cursor-pointer border ${
                      isSelected
                        ? 'bg-purple-500/12 border-purple-400/40'
                        : 'bg-transparent border-slate-800/60 hover:bg-slate-800/40'
                    }`}
                  >
                    <p className="text-xs text-slate-400">
                      {item.contentType} · {formatRelativeDate(item.updatedAt)}
                    </p>
                    <p className="text-sm font-medium text-white mt-1 line-clamp-2">{item.title}</p>
                  </button>
                );
              })}
            </div>
          )}
        </aside>

        <section className="lg:col-span-8 glass-surface rounded-2xl p-5 sm:p-6">
          {!activeCreation ? (
            <div className="py-16 text-center max-w-md mx-auto">
              <FilePenLine className="w-8 h-8 text-purple-400/70 mx-auto mb-3" />
              <h3 className="text-base font-semibold text-white">Review and edit your content</h3>
              <p className="text-sm text-slate-400 mt-1.5 leading-relaxed">
                Generated materials appear here with live Markdown preview, inline editing, copy,
                and file download.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {/* Editor Toolbar */}
              <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-800/80">
                <div className="flex items-center gap-1 p-1 rounded-xl bg-[#060B18]/90 border border-slate-800">
                  <button
                    type="button"
                    onClick={() => setEditorMode('preview')}
                    className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                      editorMode === 'preview'
                        ? 'bg-purple-600 text-white'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    Preview
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditorMode('edit')}
                    className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                      editorMode === 'edit'
                        ? 'bg-purple-600 text-white'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    Edit Source
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {saveFeedback && <span className="text-xs text-cyan-300">{saveFeedback}</span>}
                  {hasUnsavedChanges && (
                    <button
                      type="button"
                      onClick={() => void handleSaveEdits()}
                      disabled={saving}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
                    >
                      {saving ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Save className="w-3.5 h-3.5" />
                      )}
                      <span>Save Changes</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => void handleCopy()}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-slate-800/80 hover:bg-slate-700/80 border border-slate-700 text-xs font-medium text-slate-200 transition-colors cursor-pointer whitespace-nowrap"
                  >
                    {copied ? <Check className="w-3.5 h-3.5 text-cyan-300" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copied ? 'Copied' : 'Copy'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleDownload}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-slate-800/80 hover:bg-slate-700/80 border border-slate-700 text-xs font-medium text-slate-200 transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Export .md</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => void handleDelete(activeCreation.id)}
                    aria-label="Delete document"
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium text-slate-400 hover:text-rose-300 hover:bg-rose-500/10 border border-slate-800 hover:border-rose-400/30 transition-colors cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              <div className="space-y-1">
                <p className="text-xs text-slate-400">
                  {activeCreation.contentType} · {activeCreation.tone} · Updated{' '}
                  {formatRelativeDate(activeCreation.updatedAt)}
                </p>
                {editorMode === 'edit' ? (
                  <input
                    type="text"
                    value={draftTitle}
                    onChange={(e) => setDraftTitle(e.target.value)}
                    maxLength={160}
                    className="w-full rounded-xl bg-[#060B18]/90 border border-slate-700/80 focus:border-purple-400/60 focus:outline-none px-4 py-2.5 text-lg font-semibold text-white"
                  />
                ) : (
                  <h2 className="text-xl font-semibold text-white">{draftTitle}</h2>
                )}
              </div>

              {editorMode === 'edit' ? (
                <textarea
                  rows={16}
                  value={draftContent}
                  onChange={(e) => setDraftContent(e.target.value)}
                  maxLength={25000}
                  className="w-full rounded-xl bg-[#060B18]/90 border border-slate-700/80 focus:border-purple-400/60 focus:outline-none p-4 text-sm font-mono text-slate-200 leading-relaxed"
                />
              ) : (
                <div className="rounded-xl bg-[#060B18]/65 border border-slate-800/80 p-5 sm:p-6 zynexa-markdown text-sm max-h-[560px] overflow-y-auto">
                  <ReactMarkdown remarkPlugins={[remarkGfm]}>{draftContent}</ReactMarkdown>
                </div>
              )}
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
