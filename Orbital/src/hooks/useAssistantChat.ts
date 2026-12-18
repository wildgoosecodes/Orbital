import { useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { FunctionsHttpError } from '@supabase/supabase-js';
import { supabase } from '../lib/supabaseClient';

export type ActionStatus = 'pending' | 'running' | 'done' | 'failed' | 'cancelled' | 'expired';

/** A change Orbital proposed, shown as a card until the user confirms or cancels it. */
export interface ProposedAction {
  id: string;
  summary: string;
  status: ActionStatus;
  error?: string;
}

export type Decision = 'confirm' | 'cancel';

/** Structured data Orbital looked up, rendered under its reply (built server-side in assistant-chat/cards.ts). */
export type ResultCard =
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
  | VisualResultCard;

/** A chart/table/progress view Orbital drew with its show_visual tool (validated server-side in cards.ts). */
export interface VisualResultCard {
  type: 'visual';
  kind: 'bar' | 'line' | 'breakdown' | 'progress' | 'stats' | 'table' | 'timeline';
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

export interface MessageMetadata {
  cards?: ResultCard[];
  pending_actions?: ProposedAction[];
  /** Changes made straight away (autonomous mode or "just do it"). */
  executed?: string[];
  decision?: Decision | 'expired';
}

export interface ChatMessage {
  id?: string;
  role: 'user' | 'assistant';
  content: string;
  metadata?: MessageMetadata | null;
}

export type ChatChannel = 'text' | 'voice';

export interface SendMessageOptions {
  /** 'voice' asks the assistant for a short, spoken-style reply with no markdown. */
  channel?: ChatChannel;
  /** Explicit answer to the pending proposal (the card buttons), rather than inferring it from the text. */
  decision?: Decision;
  /** The message whose card the decision was made on, so a stale card can't confirm a newer proposal. */
  decisionMessageId?: string;
}

class ChatRequestError extends Error {
  readonly code?: string;

  constructor(message: string, code?: string) {
    super(message);
    this.code = code;
  }
}

/** Invokes assistant-chat, surfacing a non-2xx response's `{ error, code }` body. */
export type AppView = 'home' | 'tasks' | 'calendar' | 'habits' | 'goals';

/** A side effect the agent asked the app to perform alongside its reply. */
export type ClientAction = { type: 'open_view'; view: AppView };

interface ChatResponse {
  reply: string;
  conversation_id: string;
  actions?: ClientAction[];
  user_message_id?: string;
  user_metadata?: MessageMetadata | null;
  assistant_message_id?: string;
  assistant_metadata?: MessageMetadata | null;
  /** The earlier message whose proposal this turn confirmed, cancelled, or let lapse. */
  resolved?: { message_id: string; pending_actions: ProposedAction[] };
}

async function invokeChat(body: Record<string, unknown>): Promise<ChatResponse> {
  const { data, error } = await supabase.functions.invoke('assistant-chat', { body });
  if (error) {
    if (error instanceof FunctionsHttpError) {
      const payload = await (error.context as Response).json().catch(() => null);
      if (payload?.error) throw new ChatRequestError(payload.error, payload.code);
    }
    throw error;
  }
  if (data?.error) throw new ChatRequestError(data.error);
  return data;
}

async function fetchMessages(conversationId: string): Promise<ChatMessage[]> {
  const { data, error } = await supabase
    .from('messages')
    .select('id, role, content, metadata')
    .eq('conversation_id', conversationId)
    .order('created_at', { ascending: true });
  if (error) throw error;
  return data as ChatMessage[];
}

/** Single shared conversation — call this once per Dashboard, not once per
 *  AIAssistantPanel instance, so the desktop-sidebar and mobile-tab panels
 *  (both rendered simultaneously, just CSS-hidden depending on viewport)
 *  show the same conversation instead of silently diverging.
 *
 *  Conversations are stored server-side: each send carries only the new
 *  message plus the conversation id, and the Edge Function loads the history.
 *  A fresh page load always starts a new conversation; earlier ones are
 *  reopened from history (unsaved ones expire 7 days after their last message). */
export function useAssistantChat(userId: string, { onOpenView }: { onOpenView?: (view: AppView) => void } = {}) {
  const queryClient = useQueryClient();
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [loadingConversation, setLoadingConversation] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Bumped whenever the visible conversation is swapped out (new chat, opening
  // another, deleting the open one). An in-flight reply that started under an
  // older generation is dropped rather than written over the new conversation.
  const generation = useRef(0);

  function refreshConversationList() {
    queryClient.invalidateQueries({ queryKey: ['conversations', userId] });
  }

  /** Returns the assistant's reply text (or undefined on error) — voice mode
   *  needs the reply directly to speak it, rather than reading it back out
   *  of `messages`, which wouldn't have re-rendered yet at the point this
   *  promise resolves. */
  async function sendMessage(text: string, options: SendMessageOptions = {}): Promise<string | undefined> {
    const trimmed = text.trim();
    if (!trimmed || sending) return undefined;

    const startedIn = generation.current;
    const userMessage: ChatMessage = { role: 'user', content: trimmed };
    let history = messages;
    setMessages([...history, userMessage]);
    setError(null);
    setSending(true);

    const body = {
      message: trimmed,
      channel: options.channel ?? 'text',
      decision: options.decision,
      decision_message_id: options.decisionMessageId,
    };
    try {
      let data;
      try {
        data = await invokeChat({ ...body, conversation_id: conversationId });
      } catch (err) {
        if (!(err instanceof ChatRequestError && err.code === 'conversation_not_found')) throw err;
        // The open chat expired or was deleted elsewhere. Carry the message into
        // a fresh conversation so what's on screen matches what the server has.
        history = [];
        if (generation.current === startedIn) setMessages([userMessage]);
        data = await invokeChat({ ...body, conversation_id: null });
      }

      refreshConversationList();
      if (generation.current !== startedIn) return undefined;
      const { resolved } = data;
      const settledHistory = resolved
        ? history.map((m) =>
            m.id === resolved.message_id ? { ...m, metadata: { ...m.metadata, pending_actions: resolved.pending_actions } } : m,
          )
        : history;
      setMessages([
        ...settledHistory,
        { id: data.user_message_id, role: 'user', content: trimmed, metadata: data.user_metadata },
        { id: data.assistant_message_id, role: 'assistant', content: data.reply, metadata: data.assistant_metadata },
      ]);
      setConversationId(data.conversation_id ?? null);
      for (const action of data.actions ?? []) {
        if (action.type === 'open_view') onOpenView?.(action.view);
      }
      return data.reply;
    } catch (err) {
      if (generation.current === startedIn) {
        // A pending proposal may have been confirmed (and its changes made) before
        // the reply failed — reload so the cards show what actually happened.
        const hadPending = history.some((m) => m.metadata?.pending_actions?.some((a) => a.status === 'pending'));
        if (hadPending && conversationId) {
          const stored = await fetchMessages(conversationId).catch(() => null);
          if (stored && generation.current === startedIn) setMessages(stored);
        }
        setError(err instanceof Error ? err.message : 'Something went wrong reaching the assistant.');
      }
      return undefined;
    } finally {
      setSending(false);
    }
  }

  function newConversation() {
    generation.current++;
    setMessages([]);
    setConversationId(null);
    setError(null);
  }

  async function openConversation(id: string) {
    if (sending || id === conversationId) return;
    const opening = ++generation.current;
    setLoadingConversation(true);
    setError(null);
    try {
      const stored = await fetchMessages(id);
      if (generation.current !== opening) return;
      setMessages(stored);
      setConversationId(id);
    } catch (err) {
      if (generation.current === opening) {
        setError(err instanceof Error ? err.message : 'Could not open that conversation.');
      }
    } finally {
      setLoadingConversation(false);
    }
  }

  return {
    messages,
    conversationId,
    sending,
    loadingConversation,
    error,
    sendMessage,
    newConversation,
    openConversation,
  };
}
