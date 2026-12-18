import { CalendarDays, CheckSquare, LayoutDashboard, Repeat2, Sparkles, Target } from 'lucide-react';

export type Tab = 'overview' | 'tasks' | 'calendar' | 'habits' | 'goals' | 'assistant';

export const TABS: { tab: Tab; label: string; icon: typeof LayoutDashboard; xlHidden?: boolean }[] = [
  { tab: 'overview', label: 'Now', icon: LayoutDashboard },
  { tab: 'tasks', label: 'Tasks', icon: CheckSquare },
  { tab: 'calendar', label: 'Calendar', icon: CalendarDays },
  { tab: 'habits', label: 'Habits', icon: Repeat2 },
  { tab: 'goals', label: 'Goals', icon: Target },
  // The assistant already lives in the persistent side panel on xl+ screens.
  { tab: 'assistant', label: 'Assistant', icon: Sparkles, xlHidden: true },
];

export const TAB_PATHS: Record<Tab, string> = {
  // /app itself is Orbital AI (pages/AgentPage); the classic home lives here.
  overview: '/app/home',
  tasks: '/app/tasks',
  calendar: '/app/calendar',
  habits: '/app/habits',
  goals: '/app/goals',
  assistant: '/app/assistant',
};
