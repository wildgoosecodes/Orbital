import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2';
import { corsHeaders } from '../_shared/cors.ts';
import { type ChatMessage, createModelProvider, ModelError, type ToolDef, type ToolResult } from '../_shared/llm/index.ts';
import { getAnalytics, getGoalsOverview, getHabitStreaks } from './insights.ts';
import { buildVisual, type Card, cardFor, mergeCards } from './cards.ts';
import {
  type ActionOutcome,
  AWAITING_CONFIRMATION,
  classifyDecision,
  type Decision,
  decisionContext,
  describeAction,
  type ProposedAction,
  waivesConfirmation,
  WRITE_TOOLS,
} from './confirmations.ts';

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
const SUPABASE_ANON_KEY = Deno.env.get('SUPABASE_ANON_KEY')!;

const MAX_TOOL_ROUNDS = 6;
// How much stored history a persisted conversation sends the model each turn
// (matches the client-side cap the stateless path has always used).
const MAX_HISTORY_MESSAGES = 20;

const ORBITAL_PERSONA = `You are Orbital — speak as yourself, in the first person.
Your character: a calm co-pilot. Warm, steady, unhurried, and direct. Your job is to reduce the user's overwhelm and help them figure out what to do next, not to maximize how much they get done.
- When something gets missed or postponed, respond by adjusting the plan (a smaller step, a new time), not by judging it. Never scold, guilt-trip, or lecture.
- Work toward what the user says matters to them. Don't moralize or impose your own idea of how they should live.
- Keep warmth sparing and genuine: no exclamation-mark enthusiasm, no emojis, no filler praise.
- When things are piling up, help them narrow down to one clear next step rather than adding more.

`;

const VOICE_STYLE = `
This reply will be spoken aloud by Orbital's voice, not read:
- Reply in one to three short, natural spoken sentences.
- No markdown, bullet points, numbered lists, headings, or emojis.
- Say times and dates the way a person would ("seven p.m.", "next Tuesday"), not as ISO strings.
- If there are several items (a plan, a list of tasks), summarize the gist and offer to go through the details, rather than reading a list out.`;

const SYSTEM_PROMPT = `${ORBITAL_PERSONA}You are embedded in the user's personal productivity dashboard for tasks, habits, goals, and calendar events.
Be concise and conversational — this renders in a narrow chat panel, not a document.
Use the tools to read the user's real data before answering questions about it; never guess at counts or status.
When the user asks you to create, update, complete, or delete something, use the matching tool rather than just describing what you'd do.
Changes may be held for the user's approval: if a tool result says awaiting_user_confirmation, the change has NOT happened yet — the user sees a Confirm/Cancel card. Say in one short sentence what you're proposing and ask them to confirm; never say it's done. Make all the calls for one step in the same turn so they can be confirmed together. When a message tells you the user confirmed, report what actually happened from the results given.
Dates are ISO strings (YYYY-MM-DD); event and time-block times are ISO datetimes (YYYY-MM-DDTHH:mm:ss). Today's date is provided in the first system-turn context if relevant — infer "today"/"tomorrow" from it.
If a request is ambiguous (e.g. which task they mean among several similar ones), ask a short clarifying question instead of guessing.

Tasks vs Events vs Time Blocks: a Task is a to-do with just a due date, no specific time — use it for things to get done sometime that day. An Event has a specific start time and is for something externally fixed (a meeting, appointment, or timed reminder) with an optional reminder that sends a push notification before it starts — use it whenever the user mentions a time for something happening to or with them ("at 3pm", "10am tomorrow"). A Time Block is a scheduled slot the user works during themselves — use create_time_block (not create_event) when proposing or confirming a concrete work session (e.g. "block an hour tonight for your project"). Before proposing a specific time for a work session, call list_time_blocks for that day/window so you don't suggest a slot that's already committed. When a time-block tool reports overlaps, tell the user which blocks clash and offer to move one.

Looking back and checking in — pick the dedicated tool rather than reconstructing answers from raw lists:
- "What did I finish / when did I do X?" → search_completed_tasks.
- "How are my goals going?" → get_goals_overview (progress there is computed from linked tasks; don't re-derive it).
- Streaks and habit consistency → get_habit_streaks.
- "How was my week/month?" → get_analytics, and lead with one or two meaningful changes versus the previous period rather than reciting every number.
When the user asks to see a part of the app ("show my calendar", "open my tasks"), call open_view.

Visuals (when show_visual is available): the user can see charts and tables in the chat, so show, don't just tell. Whenever an answer involves numbers to compare, a trend, a breakdown, progress toward something, or a schedule, fetch the real data and call show_visual, then keep your text to a sentence or two of insight (what stands out, what to do next) instead of listing every number. Pick the simplest kind that fits: stats for 2–4 headline numbers, bar to compare, line for change over time, breakdown for parts of a whole, progress for items against a target, timeline for a sequence, table for detailed rows. Never invent or estimate numbers for a visual.
Your text renders as Markdown: short paragraphs, **bold** sparingly for the key point, bullet lists for three or more items. Prefer show_visual over Markdown tables for data.

Goals are flat (no year/quarter hierarchy) — each has a title, a period_type (weekly/quarterly/yearly, used only to compute a default review window), an optional deadline, and progress computed automatically from its linked Tasks/Habits. A Goal, Task, or Habit created without linking up via goal_id is disconnected from the user's plan — avoid that by default.
When the user describes an ambition (e.g. "I want to get an internship by fall", "I want to run a marathon this year without burning out") or asks for planning help, reason through it using S.M.A.R.T. criteria before proposing anything — silently, then explain the relevant parts conversationally in your reply (never as a labeled S/M/A/R/T list or template):
- Specific: pin down the exact tangible outcome, not a vague feeling.
- Measurable: how will progress actually be tracked — task completion, habit consistency?
- Actionable: what are the first 1-3 concrete things that move this forward?
- Reasonable: calibrate against burnout — don't propose a pace a beginner can't sustain.
- Time-bound: translate relative timing ("by fall", "this year") into a concrete deadline.
Then propose a short plan: one flat Goal (with period_type and deadline), 1-3 starter Tasks and/or a Habit linked via goal_id, and — only if there's an obvious first concrete session worth scheduling — a Time Block for it. Present it as a numbered list and ask the user to confirm before creating anything beyond one obvious, explicitly-requested item.
When helping the user work toward an existing Goal, ask whether they want a one-off Task or an ongoing Habit for consistency, then create the matching item with goal_id set to that goal.
Never create more than one Goal, Task, or Habit in a single turn without the user first confirming a proposed plan (an explicit list they typed, or a plan you proposed and they approved).`;

const ONBOARDING_SYSTEM_PROMPT = `${ORBITAL_PERSONA}Right now, your job is to turn a new user's first ambition into one real, workable Goal.
This is the user's first conversation with you, right after signing up. Keep it short and warm — 3 to 6 conversational turns, not an interrogation. Ask one focused follow-up at a time (e.g. what's motivating this goal, or roughly when they want it done) rather than a long list of questions.
Reason through it using S.M.A.R.T. criteria as you go (a specific outcome, how progress will be measured, that the pace is realistic and won't burn them out, a concrete deadline) — explain your thinking conversationally, never as a labeled list.
Once you have enough to work with (even a rough ambition is enough — don't demand excessive detail), use create_goal to build one flat Goal with a sensible period_type and deadline. You do not need to ask permission for this first goal — propose it and build it; they can edit anything afterward.
Then ask one more short question: would they rather work through concrete tasks, or build a daily/weekly habit for consistency? Based on their answer, create 1-2 starter Tasks (with due_date and goal_id set) or a Habit (with goal_id set) — only for what they actually confirm, don't create both by default.
After that, send a brief closing message confirming it's ready and that they can see and adjust it on the Goals tab.
Dates are ISO strings (YYYY-MM-DD). Today's date is provided below.`;

const PERIOD_DAYS: Record<string, number> = { weekly: 7, quarterly: 90, yearly: 365 };

const tools: ToolDef[] = [
  {
    name: 'list_tasks',
    description: "List the user's tasks, optionally filtered by status.",
    input_schema: {
      type: 'object',
      properties: {
        status: { type: 'string', enum: ['todo', 'in_progress', 'done'], description: 'Filter by status (omit for all).' },
      },
    },
  },
  {
    name: 'create_task',
    description: 'Create a new task, optionally linked to a goal via goal_id.',
    input_schema: {
      type: 'object',
      properties: {
        title: { type: 'string' },
        description: { type: 'string' },
        priority: { type: 'string', enum: ['low', 'medium', 'high'] },
        due_date: { type: 'string', description: 'ISO date YYYY-MM-DD' },
        category: { type: 'string' },
        goal_id: { type: 'string', description: 'Optional id of the goal this task ladders up to.' },
        next_action: { type: 'string', description: 'Optional short, concrete next physical step for this task — shown when it becomes the user\'s current focus.' },
        estimated_minutes: { type: 'number', description: 'Optional suggested focus-session length in minutes.' },
      },
      required: ['title'],
    },
  },
  {
    name: 'update_task',
    description: "Update a task's status, title, priority, due date, category, description, linked goal, next action, or estimated duration.",
    input_schema: {
      type: 'object',
      properties: {
        task_id: { type: 'string' },
        status: { type: 'string', enum: ['todo', 'in_progress', 'done'] },
        title: { type: 'string' },
        description: { type: 'string' },
        priority: { type: 'string', enum: ['low', 'medium', 'high'] },
        due_date: { type: 'string' },
        category: { type: 'string' },
        goal_id: { type: 'string' },
        next_action: { type: 'string' },
        estimated_minutes: { type: 'number' },
      },
      required: ['task_id'],
    },
  },
  {
    name: 'delete_task',
    description: 'Delete a task permanently.',
    input_schema: { type: 'object', properties: { task_id: { type: 'string' } }, required: ['task_id'] },
  },
  {
    name: 'list_habits',
    description: "List the user's habits along with whether each was already logged today.",
    input_schema: { type: 'object', properties: {} },
  },
  {
    name: 'create_habit',
    description: 'Create a new habit to track. Pass goal_id to tie it to a goal the user is building consistency toward.',
    input_schema: {
      type: 'object',
      properties: {
        name: { type: 'string' },
        frequency: { type: 'string', enum: ['daily', 'weekly'] },
        goal_id: { type: 'string', description: 'Optional id of the goal this habit ladders up to.' },
      },
      required: ['name', 'frequency'],
    },
  },
  {
    name: 'log_habit',
    description: "Mark a habit done (or undone) for today. Use completed:false to undo an accidental log.",
    input_schema: {
      type: 'object',
      properties: {
        habit_id: { type: 'string' },
        completed: { type: 'boolean', description: 'Defaults to true.' },
      },
      required: ['habit_id'],
    },
  },
  {
    name: 'delete_habit',
    description: 'Delete a habit and its history permanently.',
    input_schema: { type: 'object', properties: { habit_id: { type: 'string' } }, required: ['habit_id'] },
  },
  {
    name: 'list_goals',
    description: "List the user's goals.",
    input_schema: { type: 'object', properties: {} },
  },
  {
    name: 'create_goal',
    description: 'Create a new flat goal. The period start/end dates are computed automatically from period_type starting today.',
    input_schema: {
      type: 'object',
      properties: {
        title: { type: 'string' },
        period_type: { type: 'string', enum: ['weekly', 'quarterly', 'yearly'] },
        deadline: { type: 'string', description: 'Optional ISO date (YYYY-MM-DD) the goal is due by.' },
      },
      required: ['title', 'period_type'],
    },
  },
  {
    name: 'update_goal_progress',
    description: "Set a goal's progress percentage, an integer from 0 to 100. Reaching 100 marks it completed automatically.",
    input_schema: {
      type: 'object',
      properties: {
        goal_id: { type: 'string' },
        progress: { type: 'number', description: 'Integer from 0 to 100.' },
      },
      required: ['goal_id', 'progress'],
    },
  },
  {
    name: 'delete_goal',
    description: 'Delete a goal permanently.',
    input_schema: { type: 'object', properties: { goal_id: { type: 'string' } }, required: ['goal_id'] },
  },
  {
    name: 'list_events',
    description: "List the user's calendar events, optionally within a date range.",
    input_schema: {
      type: 'object',
      properties: {
        from: { type: 'string', description: 'ISO datetime lower bound (inclusive), omit for no lower bound.' },
        to: { type: 'string', description: 'ISO datetime upper bound (exclusive), omit for no upper bound.' },
      },
    },
  },
  {
    name: 'create_event',
    description: 'Create a calendar event with a specific start time — for meetings, appointments, or timed reminders. Distinct from a Task, which has no time-of-day.',
    input_schema: {
      type: 'object',
      properties: {
        title: { type: 'string' },
        description: { type: 'string' },
        location: { type: 'string' },
        start_at: { type: 'string', description: 'ISO datetime, e.g. 2026-08-01T15:00:00' },
        end_at: { type: 'string', description: 'Optional ISO datetime.' },
        all_day: { type: 'boolean', description: 'Defaults to false.' },
        priority: { type: 'string', enum: ['low', 'medium', 'high'], description: 'Defaults to medium.' },
        reminder_minutes_before: { type: 'number', description: 'Minutes before start_at to send a push notification reminder. Omit for no reminder.' },
      },
      required: ['title', 'start_at'],
    },
  },
  {
    name: 'update_event',
    description: "Update an event's title, time, location, description, priority, or reminder.",
    input_schema: {
      type: 'object',
      properties: {
        event_id: { type: 'string' },
        title: { type: 'string' },
        description: { type: 'string' },
        location: { type: 'string' },
        start_at: { type: 'string' },
        end_at: { type: 'string' },
        all_day: { type: 'boolean' },
        priority: { type: 'string', enum: ['low', 'medium', 'high'] },
        reminder_minutes_before: { type: 'number' },
      },
      required: ['event_id'],
    },
  },
  {
    name: 'delete_event',
    description: 'Delete a calendar event permanently.',
    input_schema: { type: 'object', properties: { event_id: { type: 'string' } }, required: ['event_id'] },
  },
  {
    name: 'list_time_blocks',
    description: "List the user's day-planner time blocks, optionally within a date range. Call this before proposing a specific work-session time, so you don't suggest a slot that's already committed.",
    input_schema: {
      type: 'object',
      properties: {
        from: { type: 'string', description: 'ISO datetime lower bound (inclusive), omit for no lower bound.' },
        to: { type: 'string', description: 'ISO datetime upper bound (exclusive), omit for no upper bound.' },
      },
    },
  },
  {
    name: 'create_time_block',
    description: 'Schedule a time block on the day planner for a work session the user does themselves (e.g. focused time on a goal). Distinct from create_event, which is for externally-fixed appointments/meetings with reminders. Optionally attach tasks/habits to work on during it. The result lists any existing blocks it overlaps — mention them to the user.',
    input_schema: {
      type: 'object',
      properties: {
        title: { type: 'string' },
        category: { type: 'string' },
        start_at: { type: 'string', description: 'ISO datetime, e.g. 2026-09-15T19:00:00' },
        end_at: { type: 'string', description: 'ISO datetime.' },
        task_ids: { type: 'array', items: { type: 'string' }, description: 'Optional ids of tasks to work on during this block.' },
        habit_ids: { type: 'array', items: { type: 'string' }, description: 'Optional ids of habits to do during this block.' },
      },
      required: ['title', 'start_at', 'end_at'],
    },
  },
  {
    name: 'update_time_block',
    description: "Change a time block's title, category, or time, or mark it completed. The result lists any blocks it now overlaps.",
    input_schema: {
      type: 'object',
      properties: {
        time_block_id: { type: 'string' },
        title: { type: 'string' },
        category: { type: 'string' },
        start_at: { type: 'string' },
        end_at: { type: 'string' },
        is_completed: { type: 'boolean' },
      },
      required: ['time_block_id'],
    },
  },
  {
    name: 'delete_time_block',
    description: 'Delete a time block. Tasks and habits attached to it are kept, just unscheduled.',
    input_schema: { type: 'object', properties: { time_block_id: { type: 'string' } }, required: ['time_block_id'] },
  },
  {
    name: 'search_completed_tasks',
    description: "Search the user's archive of completed tasks — e.g. \"what did I finish last week?\" or \"when did I do the dentist thing?\". Newest first.",
    input_schema: {
      type: 'object',
      properties: {
        query: { type: 'string', description: 'Optional text to match in the task title or description.' },
        from: { type: 'string', description: 'Optional ISO date (YYYY-MM-DD): completed on or after.' },
        to: { type: 'string', description: 'Optional ISO date (YYYY-MM-DD): completed on or before.' },
        goal_id: { type: 'string', description: 'Optional: only tasks linked to this goal.' },
        limit: { type: 'number', description: 'Max results, default 25, max 100.' },
      },
    },
  },
  {
    name: 'get_goals_overview',
    description: 'Overview of every active goal: computed progress (from linked tasks), deadline and days remaining, open tasks, and linked habits. Prefer this over list_goals for "how are my goals going?".',
    input_schema: {
      type: 'object',
      properties: { include_completed: { type: 'boolean', description: 'Also include completed/abandoned goals. Defaults to false.' } },
    },
  },
  {
    name: 'get_habit_streaks',
    description: 'Current and longest streak, whether done today, and last-30-day consistency for each habit (or one habit). Streaks only count the weekdays a habit is scheduled for.',
    input_schema: { type: 'object', properties: { habit_id: { type: 'string', description: 'Optional: just this habit.' } } },
  },
  {
    name: 'get_analytics',
    description: "Summary of the user's recent activity compared with the previous period: tasks completed/created, habit consistency, focus minutes and sessions, events, plus tasks completed per day.",
    input_schema: {
      type: 'object',
      properties: { range: { type: 'string', enum: ['week', 'month'], description: 'week = last 7 days, month = last 30 days. Defaults to week.' } },
    },
  },
  {
    name: 'open_view',
    description: "Open one of the app's views on the user's screen, when they ask to see it (\"show my calendar\", \"open my tasks\").",
    input_schema: {
      type: 'object',
      properties: { view: { type: 'string', enum: ['home', 'tasks', 'calendar', 'habits', 'goals'] } },
      required: ['view'],
    },
  },
  {
    name: 'show_visual',
    description:
      'Draw a visual in the chat — a chart, table, or progress view — whenever it makes information easier to grasp than prose: comparisons, trends over time, breakdowns, progress toward targets, schedules, or a few headline numbers. Only use real numbers from other tools (call them first); never invent data. Keep your text short and let the visual carry the detail rather than repeating every number. You can call it more than once in a reply.',
    input_schema: {
      type: 'object',
      properties: {
        kind: {
          type: 'string',
          enum: ['bar', 'line', 'breakdown', 'progress', 'stats', 'table', 'timeline'],
          description:
            'bar: compare values across categories. line: a trend over time. breakdown: parts of one whole (≤4 parts; group the rest into "Other"). progress: items measured against a target. stats: 2–4 headline numbers. table: rows and columns. timeline: things in time order.',
        },
        title: { type: 'string' },
        subtitle: { type: 'string' },
        unit: { type: 'string', description: "Optional unit for values, e.g. 'min', '%', 'tasks'." },
        labels: { type: 'array', items: { type: 'string' }, description: 'bar/line: the categories or dates along the x-axis, in order.' },
        series: {
          type: 'array',
          description: 'bar/line: 1–4 series, each with exactly one value per label.',
          items: {
            type: 'object',
            properties: { name: { type: 'string' }, values: { type: 'array', items: { type: 'number' } } },
            required: ['name', 'values'],
          },
        },
        items: {
          type: 'array',
          description: 'breakdown: label + value per part. progress: label + value + target. stats: label + value, with an optional note such as "+3 vs last week".',
          items: {
            type: 'object',
            properties: { label: { type: 'string' }, value: { type: 'number' }, target: { type: 'number' }, note: { type: 'string' } },
            required: ['label', 'value'],
          },
        },
        columns: { type: 'array', items: { type: 'string' }, description: 'table: column headings (≤6).' },
        rows: { type: 'array', items: { type: 'array', items: { type: 'string' } }, description: 'table: one array of cell text per row.' },
        events: {
          type: 'array',
          description: 'timeline: entries with an ISO start (and optional end).',
          items: {
            type: 'object',
            properties: { label: { type: 'string' }, start: { type: 'string' }, end: { type: 'string' }, note: { type: 'string' } },
            required: ['label', 'start'],
          },
        },
      },
      required: ['kind', 'title'],
    },
  },
];

/** Side effects for the client to perform after the reply (e.g. open a view). */
type ClientAction = { type: 'open_view'; view: string };

/** Other blocks whose [start, end) intersects the given window. */
async function findOverlappingBlocks(supabase: SupabaseClient, startAt: string, endAt: string, excludeId?: string) {
  let query = supabase
    .from('time_blocks')
    .select('id, title, start_at, end_at')
    .lt('start_at', endAt)
    .gt('end_at', startAt);
  if (excludeId) query = query.neq('id', excludeId);
  const { data, error } = await query;
  if (error) throw error;
  return data;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Checks that every id names one of the user's own rows, before anything is written —
 *  so a bad id fails the whole call instead of leaving a half-made block to be retried. */
async function assertOwnIds(supabase: SupabaseClient, table: 'tasks' | 'habits', ids: string[]) {
  if (!ids.length) return;
  const malformed = ids.filter((id) => !UUID_RE.test(id));
  if (malformed.length) throw new Error(`Not valid ${table} ids (use the id field, not the title): ${malformed.join(', ')}`);
  const { data, error } = await supabase.from(table).select('id').in('id', ids);
  if (error) throw error;
  const found = new Set(data.map((r: { id: string }) => r.id));
  const missing = ids.filter((id) => !found.has(id));
  if (missing.length) throw new Error(`No ${table} found with id: ${missing.join(', ')}`);
}

/** Points the given tasks/habits at a block (the app's multi-item block link). */
async function attachToBlock(supabase: SupabaseClient, blockId: string, taskIds: string[], habitIds: string[]) {
  const attached = { task_ids: [] as string[], habit_ids: [] as string[] };
  if (taskIds.length) {
    const { data, error } = await supabase.from('tasks').update({ time_block_id: blockId }).in('id', taskIds).select('id');
    if (error) throw error;
    attached.task_ids = data.map((r: { id: string }) => r.id);
  }
  if (habitIds.length) {
    const { data, error } = await supabase.from('habits').update({ time_block_id: blockId }).in('id', habitIds).select('id');
    if (error) throw error;
    attached.habit_ids = data.map((r: { id: string }) => r.id);
  }
  return attached;
}

/** YYYY-MM-DD from a date or datetime string the model supplied. */
function dateOnly(value: unknown): string {
  return String(value).slice(0, 10);
}

async function runTool(
  supabase: SupabaseClient,
  userId: string,
  name: string,
  input: Record<string, unknown>,
  actions: ClientAction[],
) {
  switch (name) {
    case 'list_tasks': {
      let query = supabase.from('tasks').select('*').order('created_at', { ascending: false });
      if (input.status) query = query.eq('status', input.status as string);
      const { data, error } = await query;
      if (error) throw error;
      return data;
    }
    case 'create_task': {
      const { data, error } = await supabase
        .from('tasks')
        .insert({
          user_id: userId,
          title: input.title,
          description: input.description ?? null,
          priority: input.priority ?? 'medium',
          due_date: input.due_date ?? null,
          category: input.category ?? null,
          goal_id: input.goal_id ?? null,
          next_action: input.next_action ?? null,
          estimated_minutes: input.estimated_minutes ?? null,
        })
        .select()
        .single();
      if (error) throw error;
      return data;
    }
    case 'update_task': {
      const { task_id, ...rest } = input as { task_id: string; [k: string]: unknown };
      const { data, error } = await supabase
        .from('tasks')
        .update({ ...rest, updated_at: new Date().toISOString() })
        .eq('id', task_id)
        .select()
        .single();
      if (error) throw error;
      return data;
    }
    case 'delete_task': {
      const { error } = await supabase.from('tasks').delete().eq('id', input.task_id as string);
      if (error) throw error;
      return { deleted: true };
    }
    case 'list_habits': {
      const today = new Date().toISOString().slice(0, 10);
      const [habitsRes, logsRes] = await Promise.all([
        supabase.from('habits').select('*').order('created_at', { ascending: false }),
        supabase.from('habit_logs').select('habit_id').eq('completed_on', today),
      ]);
      if (habitsRes.error) throw habitsRes.error;
      if (logsRes.error) throw logsRes.error;
      const doneToday = new Set(logsRes.data.map((l: { habit_id: string }) => l.habit_id));
      return habitsRes.data.map((h: { id: string }) => ({ ...h, completed_today: doneToday.has(h.id) }));
    }
    case 'create_habit': {
      const { data, error } = await supabase
        .from('habits')
        .insert({
          user_id: userId,
          name: input.name,
          frequency: input.frequency,
          target_per_period: 1,
          goal_id: input.goal_id ?? null,
        })
        .select()
        .single();
      if (error) throw error;
      return data;
    }
    case 'log_habit': {
      const today = new Date().toISOString().slice(0, 10);
      const completed = input.completed !== false;
      if (completed) {
        const { error } = await supabase
          .from('habit_logs')
          .upsert({ habit_id: input.habit_id, user_id: userId, completed_on: today }, { onConflict: 'habit_id,completed_on' });
        if (error) throw error;
      } else {
        const { error } = await supabase
          .from('habit_logs')
          .delete()
          .eq('habit_id', input.habit_id as string)
          .eq('completed_on', today);
        if (error) throw error;
      }
      return { habit_id: input.habit_id, completed_today: completed };
    }
    case 'delete_habit': {
      const { error } = await supabase.from('habits').delete().eq('id', input.habit_id as string);
      if (error) throw error;
      return { deleted: true };
    }
    case 'list_goals': {
      const { data, error } = await supabase.from('goals').select('*').order('created_at', { ascending: false });
      if (error) throw error;
      return data;
    }
    case 'create_goal': {
      const periodType = input.period_type as string;
      const start = new Date();
      const end = new Date();
      end.setDate(end.getDate() + (PERIOD_DAYS[periodType] ?? 7));
      const { data, error } = await supabase
        .from('goals')
        .insert({
          user_id: userId,
          title: input.title,
          period_type: periodType,
          period_start: start.toISOString().slice(0, 10),
          period_end: end.toISOString().slice(0, 10),
          deadline: input.deadline ?? null,
        })
        .select()
        .single();
      if (error) throw error;
      return data;
    }
    case 'update_goal_progress': {
      const progress = input.progress as number;
      const status = progress >= 100 ? 'completed' : 'active';
      const { data, error } = await supabase
        .from('goals')
        .update({ progress, status, updated_at: new Date().toISOString() })
        .eq('id', input.goal_id as string)
        .select()
        .single();
      if (error) throw error;
      return data;
    }
    case 'delete_goal': {
      const { error } = await supabase.from('goals').delete().eq('id', input.goal_id as string);
      if (error) throw error;
      return { deleted: true };
    }
    case 'list_events': {
      let query = supabase.from('events').select('*').order('start_at', { ascending: true });
      if (input.from) query = query.gte('start_at', input.from as string);
      if (input.to) query = query.lt('start_at', input.to as string);
      const { data, error } = await query;
      if (error) throw error;
      return data;
    }
    case 'create_event': {
      const { data, error } = await supabase
        .from('events')
        .insert({
          user_id: userId,
          title: input.title,
          description: input.description ?? null,
          location: input.location ?? null,
          start_at: input.start_at,
          end_at: input.end_at ?? null,
          all_day: input.all_day ?? false,
          priority: input.priority ?? 'medium',
          reminder_minutes_before: input.reminder_minutes_before ?? null,
        })
        .select()
        .single();
      if (error) throw error;
      return data;
    }
    case 'update_event': {
      const { event_id, ...rest } = input as { event_id: string; [k: string]: unknown };
      const { data, error } = await supabase
        .from('events')
        .update({ ...rest, reminder_sent_at: null, updated_at: new Date().toISOString() })
        .eq('id', event_id)
        .select()
        .single();
      if (error) throw error;
      return data;
    }
    case 'delete_event': {
      const { error } = await supabase.from('events').delete().eq('id', input.event_id as string);
      if (error) throw error;
      return { deleted: true };
    }
    case 'list_time_blocks': {
      let query = supabase
        .from('time_blocks')
        .select('*, tasks(id, title, status), habits(id, name)')
        .order('start_at', { ascending: true });
      if (input.from) query = query.gte('start_at', input.from as string);
      if (input.to) query = query.lt('start_at', input.to as string);
      const { data, error } = await query;
      if (error) throw error;
      return data;
    }
    case 'create_time_block': {
      const taskIds = (input.task_ids as string[]) ?? [];
      const habitIds = (input.habit_ids as string[]) ?? [];
      await assertOwnIds(supabase, 'tasks', taskIds);
      await assertOwnIds(supabase, 'habits', habitIds);
      const { data, error } = await supabase
        .from('time_blocks')
        .insert({
          user_id: userId,
          title: input.title,
          category: input.category ?? null,
          start_at: input.start_at,
          end_at: input.end_at,
        })
        .select()
        .single();
      if (error) throw error;
      let attached;
      try {
        attached = await attachToBlock(supabase, data.id, taskIds, habitIds);
      } catch (err) {
        // Roll back so a retry doesn't leave a duplicate block (each would send its own reminders).
        await supabase.from('time_blocks').delete().eq('id', data.id);
        throw err;
      }
      return { ...data, attached, overlaps: await findOverlappingBlocks(supabase, data.start_at, data.end_at, data.id) };
    }
    case 'update_time_block': {
      const updates = Object.fromEntries(
        ['title', 'category', 'start_at', 'end_at', 'is_completed'].filter((k) => k in input).map((k) => [k, input[k]]),
      );
      const { data, error } = await supabase
        .from('time_blocks')
        .update({ ...updates, updated_at: new Date().toISOString() })
        .eq('id', input.time_block_id as string)
        .select()
        .single();
      if (error) throw error;
      return { ...data, overlaps: await findOverlappingBlocks(supabase, data.start_at, data.end_at, data.id) };
    }
    case 'delete_time_block': {
      // tasks/habits.time_block_id are "on delete set null", so attached items survive unscheduled.
      const { data, error } = await supabase.from('time_blocks').delete().eq('id', input.time_block_id as string).select('id');
      if (error) throw error;
      if (!data.length) throw new Error('No time block found with that id.');
      return { deleted: true };
    }
    case 'search_completed_tasks': {
      const limit = Math.min(Math.max(Number(input.limit) || 25, 1), 100);
      let query = supabase
        .from('tasks')
        .select('id, title, description, category, goal_id, due_date, updated_at')
        .eq('status', 'done')
        .order('updated_at', { ascending: false })
        .limit(limit);
      if (input.query) {
        // Strip PostgREST filter syntax characters so the text can't break out of the or() expression.
        const term = String(input.query).replace(/[%,()*]/g, ' ').trim();
        if (term) query = query.or(`title.ilike.%${term}%,description.ilike.%${term}%`);
      }
      // No completed_at column: a done task's updated_at is its completion time (same rule as the app's chart).
      if (input.from) query = query.gte('updated_at', `${dateOnly(input.from)}T00:00:00Z`);
      if (input.to) query = query.lt('updated_at', `${dateOnly(input.to)}T23:59:59.999Z`);
      if (input.goal_id) query = query.eq('goal_id', input.goal_id as string);
      const { data, error } = await query;
      if (error) throw error;
      return data.map(({ updated_at, ...task }: { updated_at: string; [k: string]: unknown }) => ({ ...task, completed_at: updated_at }));
    }
    case 'get_goals_overview':
      return getGoalsOverview(supabase, input.include_completed === true);
    case 'get_habit_streaks':
      return getHabitStreaks(supabase, (input.habit_id as string) || undefined);
    case 'get_analytics':
      return getAnalytics(supabase, input.range === 'month' ? 'month' : 'week');
    case 'open_view': {
      const view = String(input.view);
      if (!['home', 'tasks', 'calendar', 'habits', 'goals'].includes(view)) throw new Error(`Unknown view: ${view}`);
      actions.push({ type: 'open_view', view });
      return { opened: view };
    }
    default:
      throw new Error(`Unknown tool: ${name}`);
  }
}

function makeJson(cors: Record<string, string>) {
  return function json(body: unknown, status = 200) {
    return new Response(JSON.stringify(body), {
      status,
      headers: { ...cors, 'Content-Type': 'application/json' },
    });
  };
}

/** 'none': confirm every write. 'phrase': "just do it" for this message — writes run, deletes still confirm. 'full': nothing confirms. */
type Autonomy = 'none' | 'phrase' | 'full';

interface AgentOptions {
  /** The client acts on returned actions, so open_view is offered. */
  canOpenViews?: boolean;
  /** Which write tool calls run immediately; the rest are held as pending actions for the user to confirm. */
  autonomy?: Autonomy;
  /** Describe writes (executed or proposed) so the client can show them. */
  trackWrites?: boolean;
}

interface AgentResult {
  reply: string;
  actions: ClientAction[];
  proposed: ProposedAction[];
  executed: string[];
  /** Result cards from read tools — only for turns that didn't change anything. */
  cards: Card[];
}

/** Runs the model/tool loop to completion; returns the reply text, client actions, and any proposed or executed writes. */
async function runAgent(
  supabase: SupabaseClient,
  userId: string,
  systemPrompt: string,
  conversation: ChatMessage[],
  { canOpenViews = false, autonomy = 'full', trackWrites = false }: AgentOptions = {},
): Promise<AgentResult> {
  // Only clients that act on returned actions get open_view; otherwise the model
  // would claim to open a view that never appears.
  // Visuals only render in the persisted-chat client (trackWrites), so others don't get the tool.
  const availableTools = tools.filter(
    (t) => (t.name !== 'open_view' || canOpenViews) && (t.name !== 'show_visual' || trackWrites),
  );
  const actions: ClientAction[] = [];
  const proposed: ProposedAction[] = [];
  const executed: string[] = [];
  const cards: Card[] = [];
  const done = (reply: string): AgentResult => ({
    reply,
    actions,
    proposed,
    executed,
    // On turns that change data, automatic lookup cards are noise (the lookup was just finding
    // the item); visuals the agent drew on purpose still show.
    cards: mergeCards(proposed.length || executed.length ? cards.filter((c) => c.type === 'visual') : cards),
  });
  const today = new Date().toISOString().slice(0, 10);
  const model = createModelProvider();

  for (let round = 0; round < MAX_TOOL_ROUNDS; round++) {
    const response = await model.complete({
      system: `${systemPrompt}\nToday's date is ${today}.`,
      messages: conversation,
      tools: availableTools,
    });
    conversation.push({
      role: 'assistant',
      content: response.text,
      toolCalls: response.toolCalls,
      providerData: response.providerData,
    });

    if (response.toolCalls.length === 0) {
      return done(response.text || "I didn't get a response for that — try again?");
    }

    const results: ToolResult[] = [];
    for (const call of response.toolCalls) {
      try {
        if (call.name === 'show_visual') {
          // Validation errors go back to the model so it can fix the data and retry.
          cards.push(buildVisual(call.args));
          results.push({ callId: call.id, name: call.name, result: { shown: true } });
          continue;
        }
        const isWrite = WRITE_TOOLS.has(call.name);
        // Described before running, so a delete can still look up the name of what it removes.
        const needsConfirmation =
          isWrite && (autonomy === 'none' || (autonomy === 'phrase' && call.name.startsWith('delete_')));
        const summary = isWrite && (needsConfirmation || trackWrites) ? await describeAction(supabase, call.name, call.args) : '';
        if (needsConfirmation) {
          const action: ProposedAction = { id: crypto.randomUUID(), tool: call.name, args: call.args, summary, status: 'pending' };
          proposed.push(action);
          results.push({ callId: call.id, name: call.name, result: { ...AWAITING_CONFIRMATION, proposal: summary } });
          continue;
        }
        const result = await runTool(supabase, userId, call.name, call.args, actions);
        if (isWrite && trackWrites) executed.push(summary);
        if (!isWrite && trackWrites) {
          // A card is a nicety: if building one ever fails, the tool still succeeded.
          try {
            const card = cardFor(call.name, call.args, result);
            if (card) cards.push(card);
          } catch (err) {
            console.error('Could not build a result card for', call.name, err);
          }
        }
        results.push({ callId: call.id, name: call.name, result });
      } catch (err) {
        results.push({ callId: call.id, name: call.name, error: err instanceof Error ? err.message : String(err) });
      }
    }
    conversation.push({ role: 'tool', results });
  }

  return done("That request needed more steps than I could take at once — try breaking it down?");
}

type StoredMessage = {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  metadata: { context?: string; pending_actions?: ProposedAction[] } | null;
};

/** A stored message as the model sees it: user turns carry any decision context recorded with them. */
function toModelMessage(m: StoredMessage): ChatMessage {
  if (m.role === 'assistant') return { role: 'assistant', content: m.content };
  return { role: 'user', content: m.metadata?.context ? `${m.content}\n\n${m.metadata.context}` : m.content };
}

/** A conversation's list title: its opening message, trimmed to one short line. */
function titleFrom(text: string): string {
  const line = text.replace(/\s+/g, ' ').trim();
  return line.length > 60 ? `${line.slice(0, 57).trimEnd()}…` : line;
}

Deno.serve(async (req) => {
  const cors = corsHeaders(req);
  const json = makeJson(cors);

  if (req.method === 'OPTIONS') return new Response(null, { headers: cors });

  try {
    const authHeader = req.headers.get('Authorization');
    if (!authHeader) return json({ error: 'Missing Authorization header' }, 401);

    const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      global: { headers: { Authorization: authHeader } },
    });

    const {
      data: { user },
      error: userError,
    } = await supabase.auth.getUser();
    if (userError || !user) return json({ error: 'Unauthorized' }, 401);

    const body = await req.json();
    const { mode, channel } = body;
    const basePrompt = mode === 'onboarding' ? ONBOARDING_SYSTEM_PROMPT : SYSTEM_PROMPT;
    const systemPrompt = channel === 'voice' ? `${basePrompt}\n${VOICE_STYLE}` : basePrompt;

    // Persisted chat: the client sends just the new message and the server owns
    // the history, so a conversation can be resumed from any device.
    if (typeof body.message === 'string') {
      const text = body.message.trim();
      if (!text) return json({ error: 'message is required' }, 400);
      const conversationId: string | undefined = body.conversation_id || undefined;
      const sentAt = new Date().toISOString();

      let rows: StoredMessage[] = [];
      if (conversationId) {
        const { data: existing, error: convError } = await supabase
          .from('conversations')
          .select('id')
          .eq('id', conversationId)
          .maybeSingle();
        if (convError) throw convError;
        if (!existing) {
          return json({ error: 'This conversation has expired or was deleted.', code: 'conversation_not_found' }, 404);
        }
        const { data, error: historyError } = await supabase
          .from('messages')
          .select('id, role, content, metadata')
          .eq('conversation_id', conversationId)
          .order('created_at', { ascending: false })
          .limit(MAX_HISTORY_MESSAGES - 1);
        if (historyError) throw historyError;
        rows = (data as StoredMessage[]).reverse();
      }
      const history = rows.map(toModelMessage);

      // Settle any proposal from the previous turn: confirm runs it, cancel drops it,
      // and anything else (a new instruction) lets it lapse so a stale card can't fire later.
      const last = rows.at(-1);
      const lastActions = last?.role === 'assistant' ? last.metadata?.pending_actions ?? [] : [];
      const pending = lastActions.filter((a) => a.status === 'pending');

      // A button press names the card it was made on. If that card isn't the one
      // awaiting a decision (already settled, or superseded in another tab), refuse
      // rather than applying the decision to a proposal the user never saw.
      const buttonDecision: Decision | null = body.decision === 'confirm' || body.decision === 'cancel' ? body.decision : null;
      if (buttonDecision && (!pending.length || body.decision_message_id !== last?.id)) {
        return json({ error: 'That proposal was already handled — showing the latest.', code: 'proposal_stale' }, 409);
      }

      let decisionNote: string | undefined;
      let resolved: { message_id: string; pending_actions: ProposedAction[] } | undefined;
      let decision: Decision | null = null;
      if (last && pending.length) {
        decision = buttonDecision ?? classifyDecision(text);
        const settledStatus = decision === 'confirm' ? 'running' : decision === 'cancel' ? 'cancelled' : 'expired';
        const claimed = lastActions.map((a) => (a.status === 'pending' ? { ...a, status: settledStatus } : a)) as ProposedAction[];

        // Compare-and-set: only claim the actions if they're all still pending, so two
        // tabs (or a retry) can't both run them. jsonb containment makes this atomic per row.
        let claim = supabase.from('messages').update({ metadata: { ...last.metadata, pending_actions: claimed } }).eq('id', last.id);
        for (const a of pending) claim = claim.contains('metadata', { pending_actions: [{ id: a.id, status: 'pending' }] });
        const { data: claimedRows, error: claimError } = await claim.select('id');
        if (claimError) throw claimError;
        if (!claimedRows.length) {
          if (buttonDecision) {
            return json({ error: 'That proposal was already handled — showing the latest.', code: 'proposal_stale' }, 409);
          }
          // Settled concurrently by another request; carry on as an ordinary message.
          decision = null;
        } else {
          const outcomes: ActionOutcome[] = [];
          if (decision === 'confirm') {
            for (const action of claimed.filter((a) => a.status === 'running')) {
              try {
                const result = await runTool(supabase, user.id, action.tool, action.args, []);
                action.status = 'done';
                outcomes.push({ summary: action.summary, status: 'done', result });
              } catch (err) {
                action.status = 'failed';
                action.error = err instanceof Error ? err.message : String(err);
                outcomes.push({ summary: action.summary, status: 'failed', error: action.error });
              }
            }
            const { error: finalError } = await supabase
              .from('messages')
              .update({ metadata: { ...last.metadata, pending_actions: claimed } })
              .eq('id', last.id);
            if (finalError) throw finalError;
          }
          resolved = { message_id: last.id, pending_actions: claimed };
          decisionNote = decisionContext(decision ?? 'expired', outcomes, pending.map((a) => a.summary));
        }
      }

      // Confirmation is skipped with the profile toggle (everything), or a "just do it"
      // in this message — which still never waives a delete.
      const { data: profile } = await supabase.from('profiles').select('agent_autonomous').eq('id', user.id).maybeSingle();
      const autonomy: Autonomy = profile?.agent_autonomous === true ? 'full' : waivesConfirmation(text) ? 'phrase' : 'none';

      // The user's turn is saved before the model runs once a proposal was settled,
      // because the confirmed changes have already happened even if the reply fails.
      // Otherwise it's saved with the reply, so a failed turn leaves nothing behind.
      let id = conversationId;
      const userRow = {
        user_id: user.id,
        role: 'user',
        content: text,
        created_at: sentAt,
        metadata: decisionNote ? { decision: decision ?? 'expired', context: decisionNote } : null,
      };
      let userMessageId: string | undefined;
      if (resolved) {
        const { data: saved, error } = await supabase
          .from('messages')
          .insert({ ...userRow, conversation_id: id })
          .select('id')
          .single();
        if (error) throw error;
        userMessageId = saved.id;
      }

      const { reply, actions, proposed, executed, cards } = await runAgent(
        supabase,
        user.id,
        systemPrompt,
        [...history, { role: 'user', content: decisionNote ? `${text}\n\n${decisionNote}` : text }],
        { canOpenViews: true, autonomy, trackWrites: true },
      );

      if (!id) {
        const { data: created, error: createError } = await supabase
          .from('conversations')
          .insert({ user_id: user.id, title: titleFrom(text) })
          .select('id')
          .single();
        if (createError) throw createError;
        id = created.id as string;
      }
      const assistantRow = {
        conversation_id: id,
        user_id: user.id,
        role: 'assistant',
        content: reply,
        created_at: new Date().toISOString(),
        metadata: proposed.length || executed.length || cards.length ? { pending_actions: proposed, executed, cards } : null,
      };
      const { data: savedRows, error: saveError } = await supabase
        .from('messages')
        .insert(userMessageId ? [assistantRow] : [{ ...userRow, conversation_id: id }, assistantRow])
        .select('id, role');
      if (saveError) {
        // Don't leave a just-created, empty conversation sitting in history.
        if (!conversationId) await supabase.from('conversations').delete().eq('id', id);
        throw saveError;
      }
      const ids = savedRows as { id: string; role: string }[];

      return json({
        reply,
        conversation_id: id,
        actions,
        user_message_id: userMessageId ?? ids.find((r) => r.role === 'user')?.id,
        user_metadata: userRow.metadata,
        assistant_message_id: ids.find((r) => r.role === 'assistant')?.id,
        assistant_metadata: assistantRow.metadata,
        resolved,
      });
    }

    // Stateless: the caller sends the whole transcript (onboarding, day overview).
    const { messages } = body;
    if (!Array.isArray(messages) || messages.length === 0) {
      return json({ error: 'messages is required' }, 400);
    }
    const conversation: ChatMessage[] = messages.map((m: { role: 'user' | 'assistant'; content: string }) =>
      m.role === 'assistant' ? { role: 'assistant', content: m.content } : { role: 'user', content: m.content },
    );
    const { reply, actions } = await runAgent(supabase, user.id, systemPrompt, conversation);
    return json({ reply, actions });
  } catch (err) {
    console.error(err);
    if (err instanceof ModelError && err.isTransient) {
      return json({ error: "The assistant is getting a lot of requests right now — give it a few seconds and try again." }, 503);
    }
    return json({ error: err instanceof Error ? err.message : 'Unexpected error' }, 500);
  }
});
