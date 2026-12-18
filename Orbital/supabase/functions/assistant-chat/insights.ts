// Read-only summaries the agent uses to answer "how am I doing" questions.
// The streak and goal-progress rules mirror src/lib/habitStreak.ts and
// src/lib/goalProgress.ts so the agent and the app never disagree.

import type { SupabaseClient } from 'npm:@supabase/supabase-js@2';

const DAY_MS = 86_400_000;
export const EVERY_DAY = [0, 1, 2, 3, 4, 5, 6];

function toDateStr(d: Date): string {
  return d.toISOString().slice(0, 10);
}

/** Consecutive *scheduled*-day streak ending today (or yesterday, if today is
 *  scheduled but not yet logged). Unscheduled weekdays neither extend nor break it. */
export function calculateStreak(completedDates: string[], scheduledDays: number[] = EVERY_DAY, now = new Date()): number {
  if (completedDates.length === 0 || scheduledDays.length === 0) return 0;
  const dates = new Set(completedDates);
  const scheduled = new Set(scheduledDays);

  const cursor = new Date(now);
  if (scheduled.has(cursor.getDay()) && !dates.has(toDateStr(cursor))) {
    cursor.setDate(cursor.getDate() - 1);
  }

  let streak = 0;
  for (let guard = 0; guard < 3660; guard++) {
    if (!scheduled.has(cursor.getDay())) {
      cursor.setDate(cursor.getDate() - 1);
      continue;
    }
    if (!dates.has(toDateStr(cursor))) break;
    streak++;
    cursor.setDate(cursor.getDate() - 1);
  }
  return streak;
}

/** Longest consecutive *scheduled*-day run anywhere in the log. */
export function longestStreak(completedDates: string[], scheduledDays: number[] = EVERY_DAY): number {
  if (completedDates.length === 0 || scheduledDays.length === 0) return 0;
  const scheduled = new Set(scheduledDays);
  const sorted = [...new Set(completedDates)].sort();

  let longest = 1;
  let current = 1;
  for (let i = 1; i < sorted.length; i++) {
    const prev = new Date(sorted[i - 1]);
    const curr = new Date(sorted[i]);
    const dayDiff = Math.round((curr.getTime() - prev.getTime()) / DAY_MS);
    let unscheduledGapDays = 0;
    for (let d = 1; d < dayDiff; d++) {
      const between = new Date(prev);
      between.setDate(between.getDate() + d);
      if (!scheduled.has(between.getDay())) unscheduledGapDays++;
    }
    current = dayDiff - unscheduledGapDays === 1 ? current + 1 : 1;
    longest = Math.max(longest, current);
  }
  return longest;
}

/** How many of the given dates (YYYY-MM-DD, inclusive range) fall on a scheduled weekday. */
export function countScheduledDays(from: string, to: string, scheduledDays: number[]): number {
  const scheduled = new Set(scheduledDays);
  let count = 0;
  for (let t = new Date(from).getTime(); t <= new Date(to).getTime(); t += DAY_MS) {
    if (scheduled.has(new Date(t).getDay())) count++;
  }
  return count;
}

/** Whether a YYYY-MM-DD date falls on one of the habit's scheduled weekdays.
 *  Check-ins on other days are allowed but don't count toward consistency. */
function isScheduledOn(date: string, scheduledDays: number[]): boolean {
  return scheduledDays.includes(new Date(date).getUTCDay());
}

/** A goal's progress: task completion when it has linked tasks, else its stored manual value. */
export function computeGoalProgress(storedProgress: number, tasks: { status: string }[]): number {
  if (tasks.length === 0) return Number(storedProgress);
  const done = tasks.filter((t) => t.status === 'done').length;
  return Math.round((done / tasks.length) * 100);
}

function percent(part: number, whole: number): number | null {
  return whole === 0 ? null : Math.round((part / whole) * 100);
}

type Habit = { id: string; name: string; days_of_week: number[] | null; goal_id: string | null; created_at: string };

export async function getHabitStreaks(supabase: SupabaseClient, habitId?: string, now = new Date()) {
  let habitQuery = supabase.from('habits').select('id, name, days_of_week, goal_id, created_at');
  if (habitId) habitQuery = habitQuery.eq('id', habitId);
  let logQuery = supabase.from('habit_logs').select('habit_id, completed_on');
  if (habitId) logQuery = logQuery.eq('habit_id', habitId);
  const [habitsRes, logsRes] = await Promise.all([habitQuery, logQuery]);
  if (habitsRes.error) throw habitsRes.error;
  if (logsRes.error) throw logsRes.error;

  const logsByHabit = new Map<string, string[]>();
  for (const log of logsRes.data as { habit_id: string; completed_on: string }[]) {
    const list = logsByHabit.get(log.habit_id) ?? [];
    list.push(log.completed_on);
    logsByHabit.set(log.habit_id, list);
  }

  const today = toDateStr(now);
  const windowStart = toDateStr(new Date(now.getTime() - 29 * DAY_MS));
  return (habitsRes.data as Habit[]).map((habit) => {
    const schedule = habit.days_of_week ?? EVERY_DAY;
    const dates = logsByHabit.get(habit.id) ?? [];
    // Don't count days before the habit existed against its consistency.
    const from = habit.created_at.slice(0, 10) > windowStart ? habit.created_at.slice(0, 10) : windowStart;
    const scheduled30 = countScheduledDays(from, today, schedule);
    const done30 = dates.filter((d) => d >= from && d <= today && isScheduledOn(d, schedule)).length;
    return {
      habit_id: habit.id,
      name: habit.name,
      scheduled_weekdays: schedule,
      goal_id: habit.goal_id,
      current_streak: calculateStreak(dates, schedule, now),
      longest_streak: longestStreak(dates, schedule),
      completed_today: dates.includes(today),
      last_30_days: { completed: done30, scheduled: scheduled30, consistency_percent: percent(done30, scheduled30) },
      last_completed_on: dates.length ? [...dates].sort().at(-1) : null,
    };
  });
}

export async function getGoalsOverview(supabase: SupabaseClient, includeCompleted = false, now = new Date()) {
  let goalQuery = supabase
    .from('goals')
    .select('id, title, description, period_type, period_end, deadline, progress, status, created_at')
    .order('created_at', { ascending: false });
  if (!includeCompleted) goalQuery = goalQuery.eq('status', 'active');
  const [goalsRes, tasksRes, habitsRes] = await Promise.all([
    goalQuery,
    supabase.from('tasks').select('id, title, status, due_date, goal_id').not('goal_id', 'is', null),
    supabase.from('habits').select('id, name, goal_id').not('goal_id', 'is', null),
  ]);
  if (goalsRes.error) throw goalsRes.error;
  if (tasksRes.error) throw tasksRes.error;
  if (habitsRes.error) throw habitsRes.error;

  const today = toDateStr(now);
  return (goalsRes.data as {
    id: string;
    title: string;
    description: string | null;
    period_type: string;
    period_end: string;
    deadline: string | null;
    progress: number;
    status: string;
  }[]).map((goal) => {
    const tasks = (tasksRes.data as { id: string; title: string; status: string; due_date: string | null; goal_id: string }[])
      .filter((t) => t.goal_id === goal.id);
    const habits = (habitsRes.data as { id: string; name: string; goal_id: string }[]).filter((h) => h.goal_id === goal.id);
    const due = goal.deadline ?? null;
    return {
      goal_id: goal.id,
      title: goal.title,
      description: goal.description,
      status: goal.status,
      period_type: goal.period_type,
      deadline: due,
      days_until_deadline: due ? Math.round((new Date(due).getTime() - new Date(today).getTime()) / DAY_MS) : null,
      progress_percent: computeGoalProgress(goal.progress, tasks),
      progress_source: tasks.length ? 'tasks' : 'manual',
      tasks: {
        done: tasks.filter((t) => t.status === 'done').length,
        total: tasks.length,
        open: tasks.filter((t) => t.status !== 'done').map((t) => ({ task_id: t.id, title: t.title, due_date: t.due_date })),
      },
      habits: habits.map((h) => ({ habit_id: h.id, name: h.name })),
    };
  });
}

export async function getAnalytics(supabase: SupabaseClient, range: 'week' | 'month', now = new Date()) {
  const days = range === 'month' ? 30 : 7;
  const today = toDateStr(now);
  const currentStart = toDateStr(new Date(now.getTime() - (days - 1) * DAY_MS));
  const previousStart = toDateStr(new Date(now.getTime() - (2 * days - 1) * DAY_MS));
  const previousEnd = toDateStr(new Date(now.getTime() - days * DAY_MS));
  // Timestamp bounds covering both periods: [previousStart 00:00, tomorrow 00:00).
  const since = `${previousStart}T00:00:00Z`;
  const until = `${toDateStr(new Date(now.getTime() + DAY_MS))}T00:00:00Z`;

  const [doneRes, createdRes, habitsRes, logsRes, focusRes, eventsRes] = await Promise.all([
    // No completed_at column: a done task's updated_at is when it was completed (same rule as the app's chart).
    supabase.from('tasks').select('updated_at').eq('status', 'done').gte('updated_at', since).lt('updated_at', until),
    supabase.from('tasks').select('created_at').gte('created_at', since).lt('created_at', until),
    supabase.from('habits').select('id, name, days_of_week, goal_id, created_at'),
    supabase.from('habit_logs').select('habit_id, completed_on').gte('completed_on', previousStart).lte('completed_on', today),
    supabase.from('focus_sessions').select('started_at, actual_minutes, status').gte('started_at', since).lt('started_at', until),
    supabase.from('events').select('start_at').gte('start_at', since).lt('start_at', until),
  ]);
  for (const res of [doneRes, createdRes, habitsRes, logsRes, focusRes, eventsRes]) if (res.error) throw res.error;

  const inPeriod = (date: string, start: string, end: string) => date >= start && date <= end;

  function summarize(start: string, end: string) {
    const completed = (doneRes.data as { updated_at: string }[]).filter((t) => inPeriod(t.updated_at.slice(0, 10), start, end)).length;
    const created = (createdRes.data as { created_at: string }[]).filter((t) => inPeriod(t.created_at.slice(0, 10), start, end)).length;

    let scheduled = 0;
    let checkIns = 0;
    for (const habit of habitsRes.data as Habit[]) {
      const habitStart = habit.created_at.slice(0, 10);
      if (habitStart > end) continue;
      const from = habitStart > start ? habitStart : start;
      const schedule = habit.days_of_week ?? EVERY_DAY;
      const habitScheduled = countScheduledDays(from, end, schedule);
      const habitDone = (logsRes.data as { habit_id: string; completed_on: string }[])
        .filter((l) => l.habit_id === habit.id && inPeriod(l.completed_on, from, end) && isScheduledOn(l.completed_on, schedule)).length;
      scheduled += habitScheduled;
      checkIns += habitDone;
    }

    const sessions = (focusRes.data as { started_at: string; actual_minutes: number; status: string }[])
      .filter((s) => inPeriod(s.started_at.slice(0, 10), start, end));
    const events = (eventsRes.data as { start_at: string }[]).filter((e) => inPeriod(e.start_at.slice(0, 10), start, end)).length;

    return {
      from: start,
      to: end,
      tasks_completed: completed,
      tasks_created: created,
      habit_check_ins: checkIns,
      habit_scheduled: scheduled,
      habit_consistency_percent: percent(checkIns, scheduled),
      focus_minutes: sessions.reduce((n, s) => n + (s.actual_minutes ?? 0), 0),
      focus_sessions_completed: sessions.filter((s) => s.status === 'completed').length,
      focus_sessions_abandoned: sessions.filter((s) => s.status === 'abandoned').length,
      events,
    };
  }

  const tasksCompletedByDay: { date: string; completed: number }[] = [];
  for (let i = days - 1; i >= 0; i--) {
    const date = toDateStr(new Date(now.getTime() - i * DAY_MS));
    tasksCompletedByDay.push({
      date,
      completed: (doneRes.data as { updated_at: string }[]).filter((t) => t.updated_at.slice(0, 10) === date).length,
    });
  }

  return {
    range,
    current: summarize(currentStart, today),
    previous: summarize(previousStart, previousEnd),
    tasks_completed_by_day: tasksCompletedByDay,
  };
}
