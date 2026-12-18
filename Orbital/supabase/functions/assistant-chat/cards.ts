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
  | { type: 'schedule'; items: { id: string; kind: 'event' | 'block'; title: string; start_at: string; end_at: string | null }[]; more: number }
  | VisualCard;

export type VisualKind = 'bar' | 'line' | 'breakdown' | 'progress' | 'stats' | 'table' | 'timeline';

/** A visual the agent chose to draw with show_visual, already validated and capped. */
export interface VisualCard {
  type: 'visual';
  kind: VisualKind;
  title: string;
  subtitle?: string;
  unit?: string;
  labels?: string[];
  series?: { name: string; values: number[] }[];
  items?: { label: string; value: number; target?: number; note?: string }[];
  columns?: string[];
  rows?: string[][];
  events?: { label: string; start: string; end?: string; note?: string }[];
}

const VISUAL_KINDS: VisualKind[] = ['bar', 'line', 'breakdown', 'progress', 'stats', 'table', 'timeline'];
// Caps keep charts legible and stored messages small. Four series matches the
// validated four-colour palette; anything beyond belongs in a table.
const LIMITS = { labels: 31, series: 4, items: 12, breakdown: 4, stats: 4, columns: 6, rows: 20, events: 12, text: 80 };

const text = (v: unknown, max = LIMITS.text) => String(v ?? '').trim().slice(0, max);
// Strict: only real numbers (or numeric strings). Number() would quietly turn a missing
// value (null, '') into 0 and draw a gap in the data as if it were real.
const num = (v: unknown) => {
  const n = typeof v === 'number' ? v : typeof v === 'string' && v.trim() !== '' ? Number(v) : NaN;
  if (!Number.isFinite(n)) throw new Error(`"${v}" is not a number — leave out points you don't have data for`);
  return n;
};
const list = (v: unknown): Row[] => (Array.isArray(v) ? (v as Row[]) : []);

/** Validates show_visual input into a VisualCard. Throws a message the model can act on. */
export function buildVisual(args: Row): VisualCard {
  const kind = String(args.kind) as VisualKind;
  if (!VISUAL_KINDS.includes(kind)) throw new Error(`kind must be one of ${VISUAL_KINDS.join(', ')}`);
  const card: VisualCard = { type: 'visual', kind, title: text(args.title) || 'Overview' };
  if (args.subtitle) card.subtitle = text(args.subtitle, 120);
  if (args.unit) card.unit = text(args.unit, 12);

  switch (kind) {
    case 'bar':
    case 'line': {
      const labels = (Array.isArray(args.labels) ? args.labels : []).map((l) => text(l, 24));
      if (labels.length < 2) throw new Error(`${kind} needs at least 2 labels`);
      if (labels.length > LIMITS.labels) throw new Error(`${kind} supports at most ${LIMITS.labels} labels — aggregate or use a table`);
      const series = list(args.series);
      if (!series.length || series.length > LIMITS.series) throw new Error(`${kind} needs 1–${LIMITS.series} series`);
      card.labels = labels;
      card.series = series.map((s) => {
        const values = (Array.isArray(s.values) ? s.values : []).map(num);
        if (values.length !== labels.length) throw new Error(`series "${s.name}" has ${values.length} values for ${labels.length} labels`);
        return { name: text(s.name, 32) || 'Value', values };
      });
      return card;
    }
    case 'breakdown':
    case 'progress':
    case 'stats': {
      const max = kind === 'breakdown' ? LIMITS.breakdown : kind === 'stats' ? LIMITS.stats : LIMITS.items;
      const items = list(args.items);
      if (!items.length) throw new Error(`${kind} needs items`);
      if (items.length > max) throw new Error(`${kind} supports at most ${max} items — group the smallest into "Other"`);
      card.items = items.map((i) => {
        const item: NonNullable<VisualCard['items']>[number] = { label: text(i.label, 40), value: num(i.value) };
        if (kind === 'progress') {
          item.target = i.target === undefined ? 100 : num(i.target);
          if (item.target <= 0) throw new Error(`progress target for "${item.label}" must be positive`);
        }
        if (kind === 'breakdown' && item.value < 0) throw new Error('breakdown values must not be negative');
        if (i.note) item.note = text(i.note, 60);
        return item;
      });
      return card;
    }
    case 'table': {
      const columns = (Array.isArray(args.columns) ? args.columns : []).map((c) => text(c, 32));
      if (!columns.length || columns.length > LIMITS.columns) throw new Error(`table needs 1–${LIMITS.columns} columns`);
      const rows = (Array.isArray(args.rows) ? args.rows : []) as unknown[][];
      if (!rows.length) throw new Error('table needs rows');
      card.columns = columns;
      card.rows = rows.slice(0, LIMITS.rows).map((r) => columns.map((_, c) => text((Array.isArray(r) ? r : [])[c], 60)));
      return card;
    }
    case 'timeline': {
      const events = list(args.events);
      if (!events.length) throw new Error('timeline needs events');
      card.events = events.slice(0, LIMITS.events).map((e) => ({
        label: text(e.label, 60),
        start: text(e.start, 25),
        ...(e.end ? { end: text(e.end, 25) } : {}),
        ...(e.note ? { note: text(e.note, 60) } : {}),
      }));
      // By actual instant, so offsets like +05:00 order correctly; text order for anything unparseable.
      card.events.sort((a, b) => {
        const ta = Date.parse(a.start);
        const tb = Date.parse(b.start);
        return Number.isNaN(ta) || Number.isNaN(tb) ? a.start.localeCompare(b.start) : ta - tb;
      });
      return card;
    }
  }
}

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

/** Folds a turn's cards together. Visuals the agent drew explicitly win: when there are
 *  any, the automatic lookup cards are dropped so the same data isn't shown twice.
 *  Otherwise one card per type, with events and blocks merged into a single schedule. */
export function mergeCards(cards: Card[]): Card[] {
  const visuals = cards.filter((c) => c.type === 'visual');
  if (visuals.length) return visuals;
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
