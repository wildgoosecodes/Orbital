import { useEffect } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { X } from 'lucide-react';
import type { AppView } from '../../hooks/useAssistantChat';
import TaskList from '../tasks/TaskList';
import CalendarView from '../calendar/CalendarView';
import HabitList from '../habits/HabitList';
import GoalsView from '../goals/GoalsView';

export type OverlayView = Exclude<AppView, 'home'>;

const TITLES: Record<OverlayView, string> = { tasks: 'Tasks', calendar: 'Calendar', habits: 'Habits', goals: 'Goals' };

interface ViewOverlayProps {
  view: OverlayView | null;
  userId: string;
  onClose: () => void;
}

/** The classic views, slid over the chat on demand (Ctrl+K or "show my calendar"). */
export default function ViewOverlay({ view, userId, onClose }: ViewOverlayProps) {
  useEffect(() => {
    if (!view) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [view, onClose]);

  return (
    <AnimatePresence>
      {view && (
        <motion.div
          className="fixed inset-0 z-40 flex justify-end bg-black/50"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.15 }}
          onMouseDown={onClose}
        >
          <motion.aside
            role="dialog"
            aria-label={TITLES[view]}
            // On phones the navigation island floats above panels, so the header starts below it.
            className="flex h-full w-full max-w-3xl flex-col border-l border-cosmic-border bg-cosmic-bg pt-[calc(env(safe-area-inset-top)+3.75rem)] md:pt-[env(safe-area-inset-top)]"
            initial={{ x: 40, opacity: 0 }}
            animate={{ x: 0, opacity: 1 }}
            exit={{ x: 40, opacity: 0 }}
            transition={{ duration: 0.2, ease: 'easeOut' }}
            onMouseDown={(e) => e.stopPropagation()}
          >
            <header className="flex items-center justify-between border-b border-cosmic-border px-5 py-4">
              <h2 className="font-display text-lg font-bold text-orbital-text">{TITLES[view]}</h2>
              <button
                onClick={onClose}
                aria-label="Close"
                className="rounded-lg p-1.5 text-orbital-text-faint transition-colors hover:bg-cosmic-surface-2 hover:text-orbital-text"
              >
                <X size={18} />
              </button>
            </header>
            <div className="flex-1 overflow-y-auto p-4 sm:p-6">
              {view === 'tasks' && <TaskList userId={userId} />}
              {view === 'calendar' && <CalendarView userId={userId} />}
              {view === 'habits' && <HabitList userId={userId} />}
              {view === 'goals' && <GoalsView userId={userId} />}
            </div>
          </motion.aside>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
