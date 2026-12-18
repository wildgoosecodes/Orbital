// Confirm-before-change (spec 03, step 4). In a persisted chat, a write tool
// call isn't executed when the model makes it — it becomes a pending action
// shown to the user as a card, and only runs once they confirm.

import type { SupabaseClient } from 'npm:@supabase/supabase-js@2';

/** Tools that change the user's data. Everything else (list/get/search/open_view) runs immediately. */
export const WRITE_TOOLS = new Set([
  'create_task',
  'update_task',
  'delete_task',
  'create_habit',
  'log_habit',
  'delete_habit',
  'create_goal',
  'update_goal_progress',
  'delete_goal',
  'create_event',
  'update_event',
  'delete_event',
  'create_time_block',
  'update_time_block',
  'delete_time_block',
]);

/** 'running' marks actions claimed for execution, so a second confirm (another tab,
 *  a retry after a crash) can't run them again. */
export type ActionStatus = 'pending' | 'running' | 'done' | 'failed' | 'cancelled' | 'expired';

export interface ProposedAction {
  id: string;
  tool: string;
  args: Record<string, unknown>;
  summary: string;
  status: ActionStatus;
  error?: string;
}

/** What an executed (or attempted) action reports back, for the model and the UI. */
export interface ActionOutcome {
  summary: string;
  status: 'done' | 'failed';
  result?: unknown;
  error?: string;
}

export type Decision = 'confirm' | 'cancel';

// A reply only counts as a decision when it's a bare yes/no plus at most a polite
// tail. "yes but make it 4pm" or "no, wait, also add milk" carries a change, so
// it's treated as a new instruction and the proposal lapses for the model to redo.
const AFFIRMATIVE =
  /^(yes|yeah|yep|yup|sure|ok|okay|confirm(ed)?|just do it|do it|go ahead|go for it|please do|sounds good|that works|perfect|correct|absolutely|definitely|no problem|no worries)\b/;
const NEGATIVE = /^(no|nope|nah|cancel|don'?t|stop|never ?mind|forget it|not now|hold off|wait)\b/;
const POLITE_TAIL = /^(please|thanks|thank you|thx|cheers|do it|go ahead|go for it|that'?s fine|please do)?$/;

/** Reads a plain-language reply to a pending proposal (typed or spoken). */
export function classifyDecision(text: string): Decision | null {
  const cleaned = text.trim().toLowerCase();
  if (cleaned.includes('?')) return null;
  for (const [pattern, decision] of [[AFFIRMATIVE, 'confirm'], [NEGATIVE, 'cancel']] as const) {
    const match = cleaned.match(pattern);
    if (!match) continue;
    const tail = cleaned.slice(match[0].length).replace(/[.,!]/g, ' ').replace(/\s+/g, ' ').trim();
    return POLITE_TAIL.test(tail) ? decision : null;
  }
  return null;
}

// Phrases addressed to Orbital about asking/confirming — not "don't ask Sarah" or
// "should I go ahead and…".
const GO_AHEAD =
  /\b(just do it|don'?t (ask|check with) me|no need to (ask|confirm|check)( with me)?|without (asking|checking with) me|you don'?t (need|have) to (ask|confirm|check))\b|^(please )?go ahead and\b/i;

/** The user explicitly waived confirmation for this one request (never for a question). */
export function waivesConfirmation(text: string): boolean {
  const trimmed = text.trim();
  return !trimmed.endsWith('?') && GO_AHEAD.test(trimmed);
}

const LOOKUPS: Record<string, { table: string; label: string; idArg: string }> = {
  task: { table: 'tasks', label: 'title', idArg: 'task_id' },
  habit: { table: 'habits', label: 'name', idArg: 'habit_id' },
  goal: { table: 'goals', label: 'title', idArg: 'goal_id' },
  event: { table: 'events', label: 'title', idArg: 'event_id' },
  time_block: { table: 'time_blocks', label: 'title', idArg: 'time_block_id' },
};

async function lookupName(supabase: SupabaseClient, kind: keyof typeof LOOKUPS, id: unknown): Promise<string> {
  const { table, label } = LOOKUPS[kind];
  if (typeof id !== 'string') return 'an unknown item';
  const { data } = await supabase.from(table).select(label).eq('id', id).maybeSingle();
  const name = (data as Record<string, string> | null)?.[label];
  return name ? `"${name}"` : 'an item that no longer exists';
}

function when(iso: unknown): string {
  if (typeof iso !== 'string') return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  // Model-supplied datetimes carry no zone; show them as written rather than converting.
  return iso.length > 10 ? iso.slice(0, 16).replace('T', ' ') : iso;
}

/** One human-readable line describing what a write tool call will do. */
export async function describeAction(supabase: SupabaseClient, tool: string, args: Record<string, unknown>): Promise<string> {
  const [verb, ...rest] = tool.split('_');
  const kind = rest.join('_') as keyof typeof LOOKUPS;
  const title = typeof args.title === 'string' ? `"${args.title}"` : typeof args.name === 'string' ? `"${args.name}"` : '';

  switch (tool) {
    case 'create_task':
      return `Create task ${title}${args.due_date ? ` due ${args.due_date}` : ''}`;
    case 'create_habit':
      return `Create ${args.frequency ?? ''} habit ${title}`.replace(/\s+/g, ' ');
    case 'create_goal':
      return `Create goal ${title}${args.deadline ? ` (deadline ${args.deadline})` : ''}`;
    case 'create_event':
      return `Add event ${title} at ${when(args.start_at)}`;
    case 'create_time_block':
      return `Block ${when(args.start_at)}–${when(args.end_at).slice(-5)} for ${title}`;
    case 'log_habit':
      return `${args.completed === false ? 'Un-mark' : 'Mark'} habit ${await lookupName(supabase, 'habit', args.habit_id)} done for today`;
    case 'update_goal_progress':
      return `Set goal ${await lookupName(supabase, 'goal', args.goal_id)} to ${args.progress}%`;
  }

  if (!(kind in LOOKUPS)) return tool.replace(/_/g, ' ');
  const name = await lookupName(supabase, kind, args[LOOKUPS[kind].idArg]);
  const noun = kind.replace('_', ' ');
  if (verb === 'delete') return `Delete ${noun} ${name}`;

  // update_*: name the fields being changed.
  const changes = Object.entries(args)
    .filter(([k]) => k !== LOOKUPS[kind].idArg)
    .map(([k, v]) => {
      if (k === 'status' && v === 'done') return 'mark done';
      if (k === 'is_completed') return v ? 'mark done' : 'mark not done';
      if (k.endsWith('_at')) return `${k.replace('_at', '')} → ${when(v)}`;
      return `${k.replace(/_/g, ' ')} → ${typeof v === 'string' ? `"${v}"` : JSON.stringify(v)}`;
    });
  return `Update ${noun} ${name}${changes.length ? `: ${changes.join(', ')}` : ''}`;
}

/** What the model sees in place of a write tool's result while it awaits confirmation. */
export const AWAITING_CONFIRMATION = {
  status: 'awaiting_user_confirmation',
  note: 'Not done yet. The user will see a confirm/cancel card for this. In your reply, say briefly what you propose and ask them to confirm. Do not say it has been done.',
};

/** The bracketed context appended to a user's message so the model knows how a proposal was resolved. */
export function decisionContext(decision: Decision | 'expired', outcomes: ActionOutcome[] = [], discarded: string[] = []): string {
  const list = discarded.map((s) => `- ${s}`).join('\n');
  if (decision === 'cancel') return `[The user declined these proposed changes, so nothing was changed:\n${list}]`;
  if (decision === 'expired') {
    return `[These earlier proposed changes were not confirmed and have been discarded (nothing was changed):\n${list}\nIf the user's message adjusts them, propose them again with the adjustment.]`;
  }
  const lines = outcomes.map((o) =>
    o.status === 'done' ? `- Done: ${o.summary}. Result: ${JSON.stringify(o.result)}` : `- Failed: ${o.summary}. Error: ${o.error}`,
  );
  return `[The user confirmed the proposed changes:\n${lines.join('\n')}\nBriefly confirm what was done (mention any failure). If an agreed plan has further steps that depend on these, propose them now.]`;
}
