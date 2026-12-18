import { useState } from 'react';
import { CalendarClock, Flame, Target } from 'lucide-react';
import type { ResultCard } from '../../hooks/useAssistantChat';
import VisualCard from './VisualCard';

interface ResultCardsProps {
  cards: ResultCard[];
  /** Current task statuses, so a card from an older lookup still shows (and toggles from) the truth. */
  taskStatus: Map<string, string>;
  /** Ticks a task straight from its card — a direct action, like the Tasks view, so no confirmation. */
  onToggleTask: (id: string, done: boolean) => Promise<void>;
}

const shell = 'w-full rounded-2xl border border-cosmic-border bg-cosmic-surface-2 p-4';
const heading = 'text-xs font-semibold uppercase tracking-wider text-orbital-text-faint mb-3 flex items-center gap-1.5';

function More({ count }: { count: number }) {
  return count > 0 ? <p className="mt-2 text-xs text-orbital-text-faint">+{count} more</p> : null;
}

function formatTime(iso: string) {
  const d = new Date(iso);
  return Number.isNaN(d.getTime())
    ? iso
    : d.toLocaleString(undefined, { weekday: 'short', hour: 'numeric', minute: '2-digit' });
}

function TasksCard({
  card,
  taskStatus,
  onToggleTask,
}: {
  card: Extract<ResultCard, { type: 'tasks' }>;
  taskStatus: ResultCardsProps['taskStatus'];
  onToggleTask: ResultCardsProps['onToggleTask'];
}) {
  // Optimistic ticks so the checkbox responds immediately; the card itself is a snapshot.
  const [overrides, setOverrides] = useState<Record<string, boolean>>({});

  async function toggle(id: string, done: boolean) {
    setOverrides((o) => ({ ...o, [id]: done }));
    try {
      await onToggleTask(id, done);
    } finally {
      // The live status has refetched by now (or the toggle failed), so stop overriding it.
      setOverrides((o) => {
        const next = { ...o };
        delete next[id];
        return next;
      });
    }
  }

  return (
    <div className={shell}>
      <p className={heading}>{card.title}</p>
      <ul className="space-y-2">
        {card.items.map((t) => {
          const done = overrides[t.id] ?? (taskStatus.get(t.id) ?? t.status) === 'done';
          return (
            <li key={t.id} className="flex items-center gap-3">
              <input
                type="checkbox"
                checked={done}
                onChange={(e) => toggle(t.id, e.target.checked)}
                aria-label={`Mark "${t.title}" ${done ? 'not done' : 'done'}`}
                className="rounded border-cosmic-border bg-cosmic-surface-3 text-orbital-accent-1 focus:ring-orbital-accent-1"
              />
              <span className={`min-w-0 flex-1 [overflow-wrap:anywhere] text-sm ${done ? 'text-orbital-text-faint line-through' : 'text-orbital-text'}`}>{t.title}</span>
              {t.due_date && <span className="font-mono text-xs text-orbital-text-faint tabular-nums">{t.due_date.slice(5)}</span>}
            </li>
          );
        })}
      </ul>
      <More count={card.more} />
    </div>
  );
}

function GoalsCard({ card }: { card: Extract<ResultCard, { type: 'goals' }> }) {
  return (
    <div className={shell}>
      <p className={heading}>
        <Target size={13} /> Goals
      </p>
      <ul className="space-y-3">
        {card.items.map((g) => (
          <li key={g.id}>
            <div className="flex items-baseline justify-between gap-3 text-sm">
              <span className="min-w-0 [overflow-wrap:anywhere] text-orbital-text">{g.title}</span>
              <span className="font-mono text-xs text-orbital-text-muted tabular-nums">{g.progress}%</span>
            </div>
            <div className="mt-1.5 h-1.5 rounded-full bg-cosmic-surface-3 overflow-hidden">
              <div className="h-full rounded-full bg-gradient-to-r from-orbital-accent-2 to-orbital-accent-1" style={{ width: `${g.progress}%` }} />
            </div>
            <p className="mt-1 text-xs text-orbital-text-faint">
              {g.total ? `${g.done}/${g.total} tasks` : 'No tasks yet'}
              {g.days_left !== null && ` · ${g.days_left < 0 ? `${-g.days_left}d overdue` : `${g.days_left}d left`}`}
            </p>
          </li>
        ))}
      </ul>
      <More count={card.more} />
    </div>
  );
}

function HabitsCard({ card }: { card: Extract<ResultCard, { type: 'habits' }> }) {
  return (
    <div className={shell}>
      <p className={heading}>
        <Flame size={13} /> Habits
      </p>
      <ul className="space-y-2">
        {card.items.map((h) => (
          <li key={h.id} className="flex items-center gap-3 text-sm">
            <span className={`h-2 w-2 rounded-full flex-shrink-0 ${h.done_today ? 'bg-emerald-400' : 'bg-cosmic-surface-3'}`} title={h.done_today ? 'Done today' : 'Not done today'} />
            <span className="min-w-0 flex-1 [overflow-wrap:anywhere] text-orbital-text">{h.name}</span>
            <span className="font-mono text-xs text-orbital-text-muted tabular-nums" title={`Longest: ${h.longest}`}>
              {h.streak}d streak
            </span>
            {h.consistency !== null && <span className="font-mono text-xs text-orbital-text-faint tabular-nums w-10 text-right">{h.consistency}%</span>}
          </li>
        ))}
      </ul>
      <More count={card.more} />
    </div>
  );
}

function Delta({ now, before, unit = '' }: { now: number | null; before: number | null; unit?: string }) {
  if (now === null || before === null || now === before) return null;
  const up = now > before;
  return (
    <span className={`text-xs ${up ? 'text-emerald-400' : 'text-rose-400'}`}>
      {up ? '▲' : '▼'} {Math.abs(now - before)}
      {unit}
    </span>
  );
}

function AnalyticsCard({ card }: { card: Extract<ResultCard, { type: 'analytics' }> }) {
  const max = Math.max(1, ...card.by_day.map((d) => d.completed));
  const stats = [
    { label: 'Tasks done', now: card.current.tasks_completed, before: card.previous.tasks_completed, unit: '' },
    { label: 'Habit consistency', now: card.current.habit_consistency_percent, before: card.previous.habit_consistency_percent, unit: '%' },
    { label: 'Focus', now: card.current.focus_minutes, before: card.previous.focus_minutes, unit: 'm' },
  ];
  return (
    <div className={shell}>
      <p className={heading}>Last {card.range === 'month' ? '30 days' : '7 days'} vs the {card.range} before</p>
      <div className="grid grid-cols-3 gap-3">
        {stats.map((s) => (
          <div key={s.label}>
            <p className="font-display text-xl font-bold text-orbital-text tabular-nums">
              {s.now ?? '—'}
              {s.now !== null && s.unit}
            </p>
            <p className="text-xs text-orbital-text-faint">{s.label}</p>
            <Delta now={s.now} before={s.before} unit={s.unit} />
          </div>
        ))}
      </div>
      <div className="mt-4 flex items-end gap-1 h-12" aria-label="Tasks completed per day">
        {card.by_day.map((d) => (
          <div
            key={d.date}
            title={`${d.date}: ${d.completed}`}
            className="flex-1 rounded-sm bg-orbital-accent-1/80 min-h-[2px]"
            style={{ height: `${(d.completed / max) * 100}%` }}
          />
        ))}
      </div>
    </div>
  );
}

function ScheduleCard({ card }: { card: Extract<ResultCard, { type: 'schedule' }> }) {
  return (
    <div className={shell}>
      <p className={heading}>
        <CalendarClock size={13} /> Schedule
      </p>
      <ul className="space-y-2">
        {card.items.map((item) => (
          <li key={`${item.kind}-${item.id}`} className="flex items-center gap-3 text-sm">
            <span className={`h-2 w-2 rounded-full flex-shrink-0 ${item.kind === 'event' ? 'bg-orbital-accent-2' : 'bg-orbital-accent-1'}`} />
            <span className="min-w-0 flex-1 [overflow-wrap:anywhere] text-orbital-text">{item.title}</span>
            <span className="font-mono text-xs text-orbital-text-faint tabular-nums">{formatTime(item.start_at)}</span>
          </li>
        ))}
      </ul>
      <More count={card.more} />
    </div>
  );
}

export default function ResultCards({ cards, taskStatus, onToggleTask }: ResultCardsProps) {
  return (
    <div className="w-full space-y-2">
      {cards.map((card, i) => {
        switch (card.type) {
          case 'tasks':
            return <TasksCard key={i} card={card} taskStatus={taskStatus} onToggleTask={onToggleTask} />;
          case 'goals':
            return <GoalsCard key={i} card={card} />;
          case 'habits':
            return <HabitsCard key={i} card={card} />;
          case 'analytics':
            return <AnalyticsCard key={i} card={card} />;
          case 'schedule':
            return <ScheduleCard key={i} card={card} />;
          case 'visual':
            return <VisualCard key={i} card={card} />;
        }
      })}
    </div>
  );
}
