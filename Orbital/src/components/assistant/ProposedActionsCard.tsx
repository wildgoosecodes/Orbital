import { Check, X } from 'lucide-react';
import type { ActionStatus, MessageMetadata } from '../../hooks/useAssistantChat';

const STATUS_LABEL: Record<Exclude<ActionStatus, 'pending'>, { text: string; className: string }> = {
  running: { text: 'In progress', className: 'text-amber-400' },
  done: { text: 'Done', className: 'text-emerald-400' },
  failed: { text: 'Failed', className: 'text-rose-400' },
  cancelled: { text: 'Cancelled', className: 'text-orbital-text-faint' },
  expired: { text: 'Not confirmed', className: 'text-orbital-text-faint' },
};

interface ProposedActionsCardProps {
  metadata: MessageMetadata;
  /** Only the latest message's proposal can still be acted on. */
  actionable: boolean;
  onDecide: (decision: 'confirm' | 'cancel') => void;
}

/** The changes Orbital proposed (awaiting Confirm/Cancel) or made straight away, under its reply. */
export default function ProposedActionsCard({ metadata, actionable, onDecide }: ProposedActionsCardProps) {
  const proposed = metadata.pending_actions ?? [];
  const executed = metadata.executed ?? [];
  const awaiting = proposed.some((a) => a.status === 'pending');
  if (!proposed.length && !executed.length) return null;

  return (
    <div className="mt-2 w-full max-w-[85%] rounded-xl border border-cosmic-border bg-cosmic-surface-3/60 p-3 space-y-2 text-sm">
      {executed.map((summary, i) => (
        <p key={`x${i}`} className="flex items-start gap-2 text-orbital-text-muted">
          <Check size={14} className="mt-0.5 flex-shrink-0 text-emerald-400" />
          <span>{summary}</span>
        </p>
      ))}

      {proposed.length > 0 && (
        <>
          <p className="text-xs font-semibold uppercase tracking-wider text-orbital-text-faint">
            {awaiting ? 'Confirm these changes?' : 'Proposed changes'}
          </p>
          <ul className="space-y-1.5">
            {proposed.map((action) => (
              <li key={action.id} className="flex items-start justify-between gap-3">
                <span className={action.status === 'pending' || action.status === 'running' || action.status === 'done' ? 'text-orbital-text' : 'text-orbital-text-faint line-through'}>
                  {action.summary}
                </span>
                {action.status !== 'pending' && (
                  <span className={`text-xs flex-shrink-0 ${STATUS_LABEL[action.status].className}`} title={action.error}>
                    {STATUS_LABEL[action.status].text}
                  </span>
                )}
              </li>
            ))}
          </ul>
          {proposed.some((a) => a.status === 'failed' && a.error) && (
            <p className="text-xs text-rose-400">{proposed.find((a) => a.status === 'failed')?.error}</p>
          )}
          {awaiting && actionable && (
            <div className="flex gap-2 pt-1">
              <button
                onClick={() => onDecide('confirm')}
                className="flex items-center gap-1.5 rounded-lg bg-orbital-accent-1 hover:bg-orbital-accent-1/90 px-3 py-1.5 text-xs font-semibold text-orbital-text transition-colors"
              >
                <Check size={13} strokeWidth={2.5} /> Confirm
              </button>
              <button
                onClick={() => onDecide('cancel')}
                className="flex items-center gap-1.5 rounded-lg border border-cosmic-border hover:bg-cosmic-surface-2 px-3 py-1.5 text-xs font-semibold text-orbital-text-muted transition-colors"
              >
                <X size={13} strokeWidth={2.5} /> Cancel
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
