import { CalendarDays, CheckSquare, MessageSquare, MoreHorizontal, Repeat2, Target, Timer } from 'lucide-react';
import type { ReactNode } from 'react';
import type { OverlayView } from './ViewOverlay';

interface MobileIslandProps {
  activeView: OverlayView | null;
  onOpenChats: () => void;
  onToggleView: (view: OverlayView) => void;
  onOpenNowLater: () => void;
  onOpenMenu: () => void;
}

function IslandButton({ label, active, onClick, children }: { label: string; active?: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      onClick={onClick}
      aria-label={label}
      aria-pressed={active}
      title={label}
      className={`grid h-9 w-9 place-items-center rounded-full transition-colors ${
        active
          ? 'bg-gradient-to-br from-orbital-accent-2 to-orbital-accent-1 text-cosmic-bg'
          : 'text-orbital-text-muted hover:text-orbital-text active:bg-cosmic-surface-3'
      }`}
    >
      {children}
    </button>
  );
}

const Divider = () => <span className="mx-0.5 h-5 w-px bg-cosmic-border" aria-hidden />;

/** Phone navigation: a floating pill at the top center with chats, the views, and the menu.
 *  It stays above open panels so you can hop between views without closing them. */
export default function MobileIsland({ activeView, onOpenChats, onToggleView, onOpenNowLater, onOpenMenu }: MobileIslandProps) {
  const views: { view: OverlayView; label: string; icon: ReactNode }[] = [
    { view: 'tasks', label: 'Tasks', icon: <CheckSquare size={18} /> },
    { view: 'calendar', label: 'Calendar', icon: <CalendarDays size={18} /> },
    { view: 'habits', label: 'Habits', icon: <Repeat2 size={18} /> },
    { view: 'goals', label: 'Goals', icon: <Target size={18} /> },
  ];

  return (
    <nav aria-label="Orbital navigation" className="relative z-[45] flex justify-center px-3 pb-1 pt-2 md:hidden">
      <div className="flex items-center gap-0.5 rounded-full border border-cosmic-border bg-cosmic-surface-2/85 p-1 shadow-lg shadow-black/40 backdrop-blur-md">
        <IslandButton label="Chats" onClick={onOpenChats}>
          <MessageSquare size={18} />
        </IslandButton>
        <Divider />
        {views.map(({ view, label, icon }) => (
          <IslandButton key={view} label={label} active={activeView === view} onClick={() => onToggleView(view)}>
            {icon}
          </IslandButton>
        ))}
        <IslandButton label="Now & Later" onClick={onOpenNowLater}>
          <Timer size={18} />
        </IslandButton>
        <Divider />
        <IslandButton label="More" onClick={onOpenMenu}>
          <MoreHorizontal size={18} />
        </IslandButton>
      </div>
    </nav>
  );
}
