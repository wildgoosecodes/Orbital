// Result cards (spec 03, step 5): compact, structured versions of what the
// agent looked up, rendered under its reply so the user can see and act on the
// data rather than only read about it.

const MAX_ITEMS = 8;

type Row = Record<string, unknown>;

export type Card =
  | { type: 'tasks'; title: string; items: { id: string; title: string; status: string; due_date: string | null }[]; more: number }
  | {
      type: 'goals';
      items: { id: string; title: string; progress: number; deadline: string | null; days_left: number | null; done: number; total: number }[];
      more: number;
    }
  | {
      type: 'habits';
      items: { id: string; name: string; streak: number; longest: number; done_today: boolean; consistency: number | null }[];
      more: number;
    }
  | {
      type: 'analytics';
      range: string;
      current: { tasks_completed: number; habit_consistency_percent: number | null; focus_minutes: number };
      previous: { tasks_completed: number; habit_consistency_percent: number | null; focus_minutes: number };
      by_day: { date: string; completed: number }[];
    }
  | { type: 'schedule'; items: { id: string; kind: 'event' | 'block'; title: string; start_at: string; end_at: string | null }[]; more: number };

function capped<T>(items: T[]) {
  return { items: items.slice(0, MAX_ITEMS), more: Math.max(0, items.length - MAX_ITEMS) };
}

/** The card for one read tool's result, or null if it doesn't warrant one. */
export function cardFor(tool: string, args: Row, result: unknown): Card | null {
  if (!Array.isArray(result) && (tool !== 'get_analytics' || !result)) return null;
  const rows = result as Row[];

  switch (tool) {
    case 'list_tasks':
    case 'search_completed_tasks': {
      // Open work first, then by due date.
      const items = rows
        .map((t) => ({ id: String(t.id), title: String(t.title), status: String(t.status ?? 'done'), due_date: (t.due_date as string) ?? null }))
        .sort((a, b) => Number(a.status === 'done') - Number(b.status === 'done') || (a.due_date ?? '9999').localeCompare(b.due_date ?? '9999'));
      if (!items.length) return null;
      const title = tool === 'search_completed_tasks' ? 'Completed' : args.status ? String(args.status).replace('_', ' ') : 'Tasks';
      return { type: 'tasks', title, ...capped(items) };
    }
    case 'get_goals_overview': {
      const items = rows.map((g) => {
        const tasks = g.tasks as { done: number; total: number };
        return {
          id: String(g.goal_id),
          title: String(g.title),
          progress: Number(g.progress_percent),
          deadline: (g.deadline as string) ?? null,
          days_left: (g.days_until_deadline as number) ?? null,
          done: tasks.done,
          total: tasks.total,
        };
      });
      return items.length ? { type: 'goals', ...capped(items) } : null;
    }
    case 'get_habit_streaks': {
      const items = rows.map((h) => ({
        id: String(h.habit_id),
        name: String(h.name),
        streak: Number(h.current_streak),
        longest: Number(h.longest_streak),
        done_today: Boolean(h.completed_today),
        consistency: (h.last_30_days as { consistency_percent: number | null }).consistency_percent,
      }));
      return items.length ? { type: 'habits', ...capped(items) } : null;
    }
    case 'get_analytics': {
      const a = result as {
        range: string;
        current: Row;
        previous: Row;
        tasks_completed_by_day: { date: string; completed: number }[];
      };
      const pick = (p: Row) => ({
        tasks_completed: Number(p.tasks_completed),
        habit_consistency_percent: (p.habit_consistency_percent as number | null) ?? null,
        focus_minutes: Number(p.focus_minutes),
      });
      return { type: 'analytics', range: a.range, current: pick(a.current), previous: pick(a.previous), by_day: a.tasks_completed_by_day };
    }
    case 'list_events':
    case 'list_time_blocks': {
      const kind = tool === 'list_events' ? 'event' : 'block';
      const items = rows.map((r) => ({
        id: String(r.id),
        kind: kind as 'event' | 'block',
        title: String(r.title),
        start_at: String(r.start_at),
        end_at: (r.end_at as string) ?? null,
      }));
      return items.length ? { type: 'schedule', ...capped(items) } : null;
    }
    default:
      return null;
  }
}

/** Folds a turn's cards together: one per type, with events and blocks merged into a single schedule. */
export function mergeCards(cards: Card[]): Card[] {
  const byType = new Map<string, Card>();
  for (const card of cards) {
    const existing = byType.get(card.type);
    if (card.type === 'schedule' && existing?.type === 'schedule') {
      const all = [...existing.items, ...card.items].sort((a, b) => a.start_at.localeCompare(b.start_at));
      byType.set('schedule', { type: 'schedule', ...capped(all), more: existing.more + card.more + Math.max(0, all.length - MAX_ITEMS) });
    } else {
      byType.set(card.type, card); // the latest lookup of a type wins
    }
  }
  return [...byType.values()];
}
