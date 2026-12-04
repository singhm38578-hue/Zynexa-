import React, { useEffect, useRef, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import {
  AlertCircle,
  BrainCircuit,
  Loader2,
  MessageSquarePlus,
  RotateCcw,
  Send,
  Trash2,
} from 'lucide-react';
import { collection, onSnapshot, query, where } from 'firebase/firestore';
import { useZynexa } from '../../context/ZynexaContext';
import { callThinkApi } from '../../lib/api';
import {
  db,
  formatFirestoreUserError,
  handleFirestoreError,
  OperationType,
} from '../../lib/firebase';
import {
  type ChatMessage,
  formatRelativeDate,
  timestampToMillis,
} from '../../types/zynexa';

interface ThinkModuleProps {
  pendingPrompt?: string | null;
  onConsumePendingPrompt?: () => void;
}

const THINK_PROMPTS = [
  'Compare the trade-offs of building an MVP fast versus designing for scale first',
  'Help me prepare a structured framework for a difficult negotiation tomorrow',
  'I feel scattered across too many goals. Help me narrow down to the vital few.',
];

export const ThinkModule: React.FC<ThinkModuleProps> = ({
  pendingPrompt,
  onConsumePendingPrompt,
}) => {
  const {
    user,
    profile,
    conversations,
    createConversation,
    addConversationMessage,
    deleteConversation,
  } = useZynexa();

  const [activeConvId, setActiveConvId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [messagesLoading, setMessagesLoading] = useState(false);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [failedRetryPayload, setFailedRetryPayload] = useState<{
    convId: string;
    messageText: string;
    history: { role: 'user' | 'assistant'; content: string }[];
    userAlreadySaved: boolean;
    baseCount: number;
  } | null>(null);

  const bottomRef = useRef<HTMLDivElement | null>(null);
  const consumedPromptRef = useRef<string | null>(null);

  // Select most recent conversation if none selected
  useEffect(() => {
    if (!activeConvId && conversations.length > 0 && !pendingPrompt) {
      setActiveConvId(conversations[0].id);
    } else if (activeConvId && !conversations.some((c) => c.id === activeConvId)) {
      setActiveConvId(conversations[0]?.id ?? null);
    }
  }, [conversations, activeConvId, pendingPrompt]);

  // Subscribe to messages for active conversation
  useEffect(() => {
    if (!user || !activeConvId) {
      setMessages([]);
      setMessagesLoading(false);
      return;
    }

    setMessagesLoading(true);
    const uid = user.uid;
    const msgPath = `users/${uid}/conversations/${activeConvId}/messages`;
    const q = query(
      collection(db, 'users', uid, 'conversations', activeConvId, 'messages'),
      where('userId', '==', uid),
      where('conversationId', '==', activeConvId)
    );

    const unsub = onSnapshot(
      q,
      (snap) => {
        const list = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<ChatMessage, 'id'>) }))
          .sort((a, b) => timestampToMillis(a.createdAt) - timestampToMillis(b.createdAt));
        setMessages(list);
        setMessagesLoading(false);
      },
      (err) => {
        setMessagesLoading(false);
        try {
          handleFirestoreError(err, OperationType.LIST, msgPath);
        } catch {
          setError(
            formatFirestoreUserError(err, 'Unable to load conversation messages right now.')
          );
        }
      }
    );

    return () => unsub();
  }, [user, activeConvId]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, sending]);

  const executeSend = async (
    text: string,
    options?: {
      forceNew?: boolean;
      retryExisting?: {
        convId: string;
        history: { role: 'user' | 'assistant'; content: string }[];
        baseCount: number;
      };
    }
  ) => {
    const trimmed = text.trim();
    if (!trimmed) {
      setError('Enter a question or thought before sending.');
      return;
    }
    if (trimmed.length > 6000) {
      setError('Message is too long (maximum 6,000 characters).');
      return;
    }

    setSending(true);
    setError(null);
    setFailedRetryPayload(null);

    let convId = options?.retryExisting?.convId ?? (options?.forceNew ? null : activeConvId);
    const priorHistory =
      options?.retryExisting?.history ??
      (options?.forceNew
        ? []
        : messages.map((m) => ({ role: m.role, content: m.content })));
    let currentCount = options?.retryExisting?.baseCount ?? (options?.forceNew ? 0 : messages.length);

    try {
      if (!convId) {
        const initialTitle = trimmed.length > 56 ? `${trimmed.slice(0, 53)}...` : trimmed;
        convId = await createConversation(initialTitle, trimmed);
        setActiveConvId(convId);
      }

      if (!options?.retryExisting) {
        currentCount += 1;
        await addConversationMessage(convId, 'user', trimmed, currentCount);
        setInput('');
      }

      const aiResponse = await callThinkApi({
        message: trimmed,
        history: priorHistory,
        userName: profile?.displayName || user?.displayName || undefined,
      });

      currentCount += 1;
      await addConversationMessage(
        convId,
        'assistant',
        aiResponse.reply,
        currentCount,
        priorHistory.length === 0 ? aiResponse.suggestedTitle : undefined
      );
    } catch (err) {
      setError(formatFirestoreUserError(err, 'Unable to complete your request. Please retry.'));
      if (convId) {
        setFailedRetryPayload({
          convId,
          messageText: trimmed,
          history: priorHistory,
          userAlreadySaved: true,
          baseCount: currentCount,
        });
      }
    } finally {
      setSending(false);
    }
  };

  // Auto-run prompt passed from Dashboard Central AI Assistant
  useEffect(() => {
    if (pendingPrompt && consumedPromptRef.current !== pendingPrompt && user) {
      consumedPromptRef.current = pendingPrompt;
      onConsumePendingPrompt?.();
      void executeSend(pendingPrompt, { forceNew: true });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingPrompt, user]);

  const handleNewSession = () => {
    setActiveConvId(null);
    setMessages([]);
    setError(null);
    setFailedRetryPayload(null);
  };

  const handleDeleteConv = async (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    try {
      await deleteConversation(id);
      if (activeConvId === id) {
        setActiveConvId(null);
        setMessages([]);
      }
    } catch (err) {
      setError(formatFirestoreUserError(err, 'Could not delete conversation.'));
    }
  };

  const activeConversation = conversations.find((c) => c.id === activeConvId) ?? null;

  return (
    <div className="space-y-5 pb-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <p className="text-xs font-medium tracking-[0.18em] text-cyan-300">THINK</p>
          <h1 className="text-2xl sm:text-3xl font-semibold text-white mt-1">
            Contextual AI Reasoning
          </h1>
          <p className="text-sm text-slate-400 mt-1">
            Explore ideas, analyze decisions, and solve problems with persistent conversation memory.
          </p>
        </div>
        <button
          type="button"
          onClick={handleNewSession}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-blue-600/20 hover:bg-blue-600/30 border border-blue-400/35 text-blue-100 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 self-start sm:self-auto"
        >
          <MessageSquarePlus className="w-4 h-4" />
          <span>New Session</span>
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        {/* Session History Rail */}
        <aside className="lg:col-span-4 xl:col-span-3 glass-surface rounded-2xl p-4 flex flex-col max-h-[320px] lg:max-h-[680px]">
          <div className="flex items-center justify-between pb-3 mb-3 border-b border-slate-800/80">
            <h2 className="text-xs font-semibold tracking-wider text-slate-300">
              Saved Sessions
            </h2>
            <span className="text-xs text-slate-500 tabular-nums">{conversations.length}</span>
          </div>

          {conversations.length === 0 ? (
            <div className="my-auto py-8 text-center px-3">
              <p className="text-xs text-slate-400 leading-relaxed">
                No conversations yet. Ask your first question to start building memory.
              </p>
            </div>
          ) : (
            <div className="space-y-1.5 overflow-y-auto pr-1 flex-1">
              {conversations.map((conv) => {
                const isActive = conv.id === activeConvId;
                return (
                  <div
                    key={conv.id}
                    onClick={() => {
                      setActiveConvId(conv.id);
                      setError(null);
                      setFailedRetryPayload(null);
                    }}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        setActiveConvId(conv.id);
                      }
                    }}
                    className={`group rounded-xl p-3 transition-colors cursor-pointer border ${
                      isActive
                        ? 'bg-cyan-500/12 border-cyan-400/40 text-white'
                        : 'bg-transparent border-transparent hover:bg-slate-800/50 text-slate-300'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <p className="text-sm font-medium truncate">{conv.title}</p>
                      <button
                        type="button"
                        onClick={(e) => void handleDeleteConv(conv.id, e)}
                        aria-label={`Delete conversation ${conv.title}`}
                        className="opacity-60 group-hover:opacity-100 text-slate-500 hover:text-rose-400 transition-colors p-0.5 shrink-0 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <p className="text-xs text-slate-500 mt-1 tabular-nums">
                      {conv.messageCount} {conv.messageCount === 1 ? 'turn' : 'turns'} ·{' '}
                      {formatRelativeDate(conv.updatedAt)}
                    </p>
                  </div>
                );
              })}
            </div>
          )}
        </aside>

        {/* Active Conversation Panel */}
        <section className="lg:col-span-8 xl:col-span-9 glass-surface rounded-2xl flex flex-col min-h-[520px] lg:h-[680px]">
          <div className="px-5 py-4 border-b border-slate-800/80 flex items-center justify-between gap-4">
            <div className="min-w-0">
              <h2 className="text-sm font-semibold text-white truncate">
                {activeConversation ? activeConversation.title : 'New THINK Session'}
              </h2>
              <p className="text-xs text-slate-400 mt-0.5 tabular-nums">
                {messages.length > 0
                  ? `${messages.length} messages in context`
                  : 'Ready for your question'}
              </p>
            </div>
            <BrainCircuit className="w-5 h-5 text-cyan-300 shrink-0" />
          </div>

          <div className="flex-1 overflow-y-auto px-5 py-5 space-y-5">
            {messagesLoading ? (
              <div className="space-y-4">
                <div className="h-16 rounded-xl bg-slate-800/40 animate-pulse w-3/4" />
                <div className="h-24 rounded-xl bg-slate-800/40 animate-pulse w-5/6" />
              </div>
            ) : messages.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center text-center max-w-lg mx-auto py-8">
                <div className="w-12 h-12 rounded-2xl bg-cyan-500/10 border border-cyan-400/25 flex items-center justify-center text-cyan-300 mb-4">
                  <BrainCircuit className="w-6 h-6" />
                </div>
                <h3 className="text-base font-semibold text-white">What are you thinking through?</h3>
                <p className="text-sm text-slate-400 mt-1.5 leading-relaxed">
                  Ask a complex question, unpack a decision, or test an idea. ZYNEXA keeps your
                  conversation history in context across turns.
                </p>
                <div className="mt-5 grid grid-cols-1 gap-2 w-full">
                  {THINK_PROMPTS.map((item) => (
                    <button
                      key={item}
                      type="button"
                      onClick={() => setInput(item)}
                      className="text-left text-xs sm:text-sm text-slate-300 hover:text-white bg-slate-900/70 hover:bg-slate-800/80 border border-slate-800 hover:border-cyan-400/35 rounded-xl px-4 py-3 transition-colors cursor-pointer"
                    >
                      {item}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              messages.map((msg) => (
                <div
                  key={msg.id}
                  className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
                >
                  <div
                    className={`max-w-[90%] sm:max-w-[82%] rounded-2xl px-4 py-3.5 ${
                      msg.role === 'user'
                        ? 'bg-gradient-to-br from-blue-600/30 to-cyan-600/20 border border-blue-400/35 text-slate-100'
                        : 'bg-[#080F22]/90 border border-slate-800/90 text-slate-200'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-4 mb-1.5 text-[11px] text-slate-400">
                      <span className="font-medium text-slate-300">
                        {msg.role === 'user' ? 'You' : 'ZYNEXA'}
                      </span>
                      <span className="tabular-nums">{formatRelativeDate(msg.createdAt)}</span>
                    </div>
                    {msg.role === 'assistant' ? (
                      <div className="zynexa-markdown text-sm">
                        <ReactMarkdown remarkPlugins={[remarkGfm]}>{msg.content}</ReactMarkdown>
                      </div>
                    ) : (
                      <p className="text-sm leading-relaxed whitespace-pre-wrap">{msg.content}</p>
                    )}
                  </div>
                </div>
              ))
            )}

            {sending && (
              <div className="flex justify-start">
                <div className="rounded-2xl px-4 py-3.5 bg-[#080F22]/90 border border-cyan-400/25 inline-flex items-center gap-2.5 text-sm text-cyan-200">
                  <Loader2 className="w-4 h-4 animate-spin text-cyan-300" />
                  <span>ZYNEXA is thinking...</span>
                </div>
              </div>
            )}

            {error && (
              <div
                role="alert"
                className="rounded-xl border border-rose-400/35 bg-rose-950/40 px-4 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="flex items-start gap-2.5 text-sm text-rose-200">
                  <AlertCircle className="w-4 h-4 mt-0.5 shrink-0 text-rose-300" />
                  <span>{error}</span>
                </div>
                {failedRetryPayload && (
                  <button
                    type="button"
                    onClick={() =>
                      void executeSend(failedRetryPayload.messageText, {
                        retryExisting: {
                          convId: failedRetryPayload.convId,
                          history: failedRetryPayload.history,
                          baseCount: failedRetryPayload.baseCount,
                        },
                      })
                    }
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-rose-500/20 hover:bg-rose-500/30 border border-rose-400/40 text-xs font-medium text-rose-100 transition-colors cursor-pointer whitespace-nowrap shrink-0 self-start sm:self-auto"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Retry</span>
                  </button>
                )}
              </div>
            )}
            <div ref={bottomRef} />
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void executeSend(input);
            }}
            className="p-4 border-t border-slate-800/80"
          >
            <div className="flex items-end gap-3">
              <textarea
                value={input}
                onChange={(e) => {
                  setInput(e.target.value);
                  if (error) setError(null);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    void executeSend(input);
                  }
                }}
                rows={2}
                maxLength={6000}
                disabled={sending}
                placeholder="Ask a follow-up or explore a new question..."
                className="flex-1 rounded-xl bg-[#060B18]/90 border border-slate-700/80 focus:border-cyan-400/60 focus:outline-none focus:ring-2 focus:ring-cyan-500/20 px-4 py-3 text-sm text-slate-100 placeholder:text-slate-500 resize-none transition-colors"
              />
              <button
                type="submit"
                disabled={sending || !input.trim()}
                className="h-11 px-5 rounded-xl bg-gradient-to-r from-blue-600 to-cyan-500 hover:from-blue-500 hover:to-cyan-400 text-white text-sm font-semibold inline-flex items-center gap-2 transition-all disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer whitespace-nowrap shrink-0"
              >
                {sending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
                <span className="hidden sm:inline">Send</span>
              </button>
            </div>
          </form>
        </section>
      </div>
    </div>
  );
};
