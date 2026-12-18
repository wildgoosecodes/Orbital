import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { ArrowLeft, History, Mic, Send, Sparkles, SquarePen, Star, Trash2 } from 'lucide-react';
import type { ChatMessage, SendMessageOptions } from '../../hooks/useAssistantChat';
import ProposedActionsCard from './ProposedActionsCard';
import { daysUntilExpiry, useConversations } from '../../hooks/useConversations';
import type { Conversation } from '../../types/database';
import { formatRelativeTime } from '../../lib/overviewStats';

const SUGGESTIONS = [
  "What's on my plate today?",
  'Add a task to call the dentist tomorrow',
  "How's my habit streak looking?",
];

interface AIAssistantPanelProps {
  userId: string;
  messages: ChatMessage[];
  conversationId: string | null;
  sending: boolean;
  loadingConversation: boolean;
  error: string | null;
  sendMessage: (text: string, options?: SendMessageOptions) => void;
  newConversation: () => void;
  openConversation: (id: string) => void;
  onOpenVoiceMode?: () => void;
}

function expiryLabel(days: number): string {
  if (days === 0) return 'Deleting soon';
  return `Deletes in ${days} day${days === 1 ? '' : 's'}`;
}

const iconButton =
  'text-orbital-text-faint hover:text-orbital-accent-2 p-1.5 rounded-lg hover:bg-cosmic-surface-2 transition-colors disabled:opacity-40 disabled:pointer-events-none';

export default function AIAssistantPanel({
  userId,
  messages,
  conversationId,
  sending,
  loadingConversation,
  error,
  sendMessage,
  newConversation,
  openConversation,
  onOpenVoiceMode,
}: AIAssistantPanelProps) {
  const [input, setInput] = useState('');
  const [historyOpen, setHistoryOpen] = useState(false);
  const [historyError, setHistoryError] = useState<string | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const { conversations, loading: historyLoading, setSaved, removeConversation } = useConversations(userId);
  const current = conversations.find((c) => c.id === conversationId);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: 'smooth' });
  }, [messages, sending]);

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!input.trim()) return;
    sendMessage(input);
    setInput('');
  }

  function handleSuggestion(s: string) {
    sendMessage(s);
  }

  function handleNewChat() {
    newConversation();
    setHistoryOpen(false);
  }

  function handleOpen(id: string) {
    openConversation(id);
    setHistoryOpen(false);
  }

  async function handleToggleSaved(c: Conversation) {
    // Unsaving a chat whose 7 days already ran out means the next hourly sweep deletes it.
    if (c.saved && daysUntilExpiry(c) === 0 && !window.confirm('This chat is over 7 days old, so unsaving it will delete it within the hour. Continue?')) {
      return;
    }
    setHistoryError(null);
    try {
      await setSaved(c.id, !c.saved);
    } catch {
      setHistoryError(c.saved ? 'Could not unsave that chat — try again.' : 'Could not save that chat — try again.');
    }
  }

  async function handleDelete(id: string) {
    if (!window.confirm('Delete this conversation? This cannot be undone.')) return;
    setHistoryError(null);
    try {
      await removeConversation(id);
      if (id === conversationId) newConversation();
    } catch {
      setHistoryError('Could not delete that chat — try again.');
    }
  }

  return (
    <div className="flex flex-col h-full">
      <div className="p-6 pb-4 border-b border-cosmic-border flex items-center justify-between gap-2">
        <h2 className="text-sm font-semibold text-orbital-text uppercase tracking-wider flex items-center gap-2 min-w-0">
          {historyOpen ? (
            <button onClick={() => setHistoryOpen(false)} aria-label="Back to chat" className={`${iconButton} -ml-1.5`}>
              <ArrowLeft size={14} />
            </button>
          ) : (
            <Sparkles size={14} className="text-orbital-accent-2 flex-shrink-0" />
          )}
          {historyOpen ? 'Chats' : 'Assistant'}
        </h2>
        <div className="flex items-center gap-0.5">
          {current && !historyOpen && (
            <button
              onClick={() => handleToggleSaved(current)}
              aria-label={current.saved ? 'Unsave conversation' : 'Save conversation'}
              title={current.saved ? 'Saved — kept until you delete it' : expiryLabel(daysUntilExpiry(current))}
              className={iconButton}
            >
              <Star size={16} strokeWidth={1.5} className={current.saved ? 'fill-amber-400 text-amber-400' : ''} />
            </button>
          )}
          <button
            onClick={() => setHistoryOpen((o) => !o)}
            aria-label="Chat history"
            aria-pressed={historyOpen}
            className={`${iconButton} ${historyOpen ? 'text-orbital-accent-2' : ''}`}
          >
            <History size={16} strokeWidth={1.5} />
          </button>
          <button onClick={handleNewChat} disabled={sending} aria-label="New chat" className={iconButton}>
            <SquarePen size={16} strokeWidth={1.5} />
          </button>
          {onOpenVoiceMode && (
            <button onClick={onOpenVoiceMode} aria-label="Open voice mode" className={iconButton}>
              <Mic size={16} strokeWidth={1.5} />
            </button>
          )}
        </div>
      </div>

      {historyOpen ? (
        <div className="flex-1 overflow-y-auto p-3 space-y-1">
          {historyError && (
            <p className="text-sm text-rose-400 bg-rose-950/50 border border-rose-900 rounded-lg px-3 py-2">{historyError}</p>
          )}
          {historyLoading && <p className="text-sm text-orbital-text-faint px-2 py-4">Loading…</p>}
          {!historyLoading && conversations.length === 0 && (
            <p className="text-sm text-orbital-text-faint px-2 py-4 text-center">
              No chats yet. Unsaved chats are kept for 7 days after their last message.
            </p>
          )}
          {conversations.map((c) => (
            <div
              key={c.id}
              className={`group flex items-center gap-1 rounded-lg border px-2 py-1.5 transition-colors ${
                c.id === conversationId
                  ? 'bg-cosmic-surface-2 border-cosmic-border'
                  : 'border-transparent hover:bg-cosmic-surface-2'
              }`}
            >
              <button onClick={() => handleOpen(c.id)} className="flex-1 min-w-0 text-left px-1 py-0.5">
                <p className="text-sm text-orbital-text truncate">{c.title || 'Untitled chat'}</p>
                <p className="text-xs text-orbital-text-faint">
                  {formatRelativeTime(c.last_message_at)} · {c.saved ? 'Saved' : expiryLabel(daysUntilExpiry(c))}
                </p>
              </button>
              <button
                onClick={() => handleToggleSaved(c)}
                aria-label={c.saved ? 'Unsave conversation' : 'Save conversation'}
                className={iconButton}
              >
                <Star size={14} strokeWidth={1.5} className={c.saved ? 'fill-amber-400 text-amber-400' : ''} />
              </button>
              <button
                onClick={() => handleDelete(c.id)}
                disabled={sending && c.id === conversationId}
                aria-label="Delete conversation"
                className={`${iconButton} hover:text-rose-400`}
              >
                <Trash2 size={14} strokeWidth={1.5} />
              </button>
            </div>
          ))}
        </div>
      ) : (
        <div ref={scrollRef} className="flex-1 overflow-y-auto p-4 space-y-3">
          {messages.length === 0 && !loadingConversation && (
            <div className="h-full flex flex-col items-center justify-center text-center px-2 gap-4">
              <p className="text-sm text-orbital-text-faint">
                Ask about your tasks, habits, and goals — or ask me to create, update, or complete them.
              </p>
              <div className="w-full space-y-2">
                {SUGGESTIONS.map((s) => (
                  <button
                    key={s}
                    onClick={() => handleSuggestion(s)}
                    className="w-full text-left text-xs text-orbital-text-muted bg-cosmic-surface-2 hover:bg-cosmic-surface-3 hover:text-orbital-text border border-cosmic-border rounded-lg px-3 py-2 transition-colors"
                  >
                    {s}
                  </button>
                ))}
              </div>
            </div>
          )}

          {loadingConversation && <p className="text-sm text-orbital-text-faint text-center py-4">Loading chat…</p>}

          {messages.map((m, i) => (
            <div key={m.id ?? i} className={`flex flex-col ${m.role === 'user' ? 'items-end' : 'items-start'}`}>
              <div
                className={`max-w-[85%] rounded-xl px-3 py-2 text-sm whitespace-pre-wrap ${
                  m.role === 'user'
                    ? 'bg-orbital-accent-1 text-orbital-text'
                    : 'bg-cosmic-surface-2 border border-cosmic-border text-orbital-text'
                }`}
              >
                {m.content}
              </div>
              {m.role === 'assistant' && m.metadata && (
                <ProposedActionsCard
                  metadata={m.metadata}
                  actionable={i === messages.length - 1 && !sending}
                  onDecide={(decision) =>
                    sendMessage(decision === 'confirm' ? 'Confirm' : 'Cancel', { decision, decisionMessageId: m.id })
                  }
                />
              )}
            </div>
          ))}

          {sending && (
            <div className="flex justify-start">
              <div className="bg-cosmic-surface-2 border border-cosmic-border rounded-xl px-3 py-2 text-sm text-orbital-text-faint">
                Thinking…
              </div>
            </div>
          )}

          {error && (
            <div className="flex justify-start">
              <div className="bg-rose-950/50 border border-rose-900 rounded-xl px-3 py-2 text-sm text-rose-400">
                {error}
              </div>
            </div>
          )}
        </div>
      )}

      <form onSubmit={handleSubmit} className="p-4 border-t border-cosmic-border flex items-center gap-2">
        <input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Ask the assistant…"
          disabled={sending || loadingConversation}
          className="flex-1 bg-cosmic-surface-2 border border-cosmic-border rounded-lg px-3 py-2 text-sm text-orbital-text placeholder:text-orbital-text-faint focus:outline-none focus:border-orbital-accent-1 disabled:opacity-50"
        />
        <button
          type="submit"
          disabled={sending || loadingConversation || !input.trim()}
          aria-label="Send message"
          className="flex-shrink-0 bg-orbital-accent-1 hover:bg-orbital-accent-1/90 disabled:opacity-40 text-orbital-text rounded-lg p-2.5 transition-colors"
        >
          <Send size={16} strokeWidth={2} />
        </button>
      </form>
    </div>
  );
}
