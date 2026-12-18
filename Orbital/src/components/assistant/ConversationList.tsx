import { Star, Trash2 } from 'lucide-react';
import { daysUntilExpiry, expiryLabel, type useConversationActions } from '../../hooks/useConversations';
import { formatRelativeTime } from '../../lib/overviewStats';

const iconButton =
  'text-orbital-text-faint hover:text-orbital-accent-2 p-1.5 rounded-lg hover:bg-cosmic-surface-2 transition-colors disabled:opacity-40 disabled:pointer-events-none';

interface ConversationListProps {
  chats: ReturnType<typeof useConversationActions>;
  conversationId: string | null;
  /** The open chat can't be deleted while a reply to it is still on its way. */
  sending: boolean;
  onOpen: (id: string) => void;
}

/** Saved and recent chats, each with when it was last used, its expiry, save and delete. */
export default function ConversationList({ chats, conversationId, sending, onOpen }: ConversationListProps) {
  const { conversations, loading, actionError, toggleSaved, remove } = chats;

  return (
    <div className="space-y-1">
      {actionError && (
        <p className="text-sm text-rose-400 bg-rose-950/50 border border-rose-900 rounded-lg px-3 py-2">{actionError}</p>
      )}
      {loading && <p className="text-sm text-orbital-text-faint px-2 py-4">Loading…</p>}
      {!loading && conversations.length === 0 && (
        <p className="text-sm text-orbital-text-faint px-2 py-4 text-center">
          No chats yet. Unsaved chats are kept for 7 days after their last message.
        </p>
      )}
      {conversations.map((c) => (
        <div
          key={c.id}
          className={`group flex items-center gap-1 rounded-lg border px-2 py-1.5 transition-colors ${
            c.id === conversationId ? 'bg-cosmic-surface-2 border-cosmic-border' : 'border-transparent hover:bg-cosmic-surface-2'
          }`}
        >
          <button onClick={() => onOpen(c.id)} className="flex-1 min-w-0 text-left px-1 py-0.5">
            <p className="text-sm text-orbital-text truncate">{c.title || 'Untitled chat'}</p>
            <p className="text-xs text-orbital-text-faint">
              {formatRelativeTime(c.last_message_at)} · {c.saved ? 'Saved' : expiryLabel(daysUntilExpiry(c))}
            </p>
          </button>
          <button onClick={() => toggleSaved(c)} aria-label={c.saved ? 'Unsave conversation' : 'Save conversation'} className={iconButton}>
            <Star size={14} strokeWidth={1.5} className={c.saved ? 'fill-amber-400 text-amber-400' : ''} />
          </button>
          <button
            onClick={() => remove(c.id)}
            disabled={sending && c.id === conversationId}
            aria-label="Delete conversation"
            className={`${iconButton} hover:text-rose-400`}
          >
            <Trash2 size={14} strokeWidth={1.5} />
          </button>
        </div>
      ))}
    </div>
  );
}
