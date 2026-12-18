import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { ArrowLeft, History, Mic, Send, Sparkles, SquarePen, Star } from 'lucide-react';
import type { ChatMessage, SendMessageOptions } from '../../hooks/useAssistantChat';
import ProposedActionsCard from './ProposedActionsCard';
import ConversationList from './ConversationList';
import { daysUntilExpiry, expiryLabel, useConversationActions } from '../../hooks/useConversations';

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
  const scrollRef = useRef<HTMLDivElement>(null);
  const chats = useConversationActions(userId, conversationId, newConversation);
  const { current } = chats;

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
              onClick={() => chats.toggleSaved(current)}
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
        <div className="flex-1 overflow-y-auto p-3">
          <ConversationList chats={chats} conversationId={conversationId} sending={sending} onOpen={handleOpen} />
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
