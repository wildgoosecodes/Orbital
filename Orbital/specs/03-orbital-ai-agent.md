# 03 — Orbital AI: agent-first interface (Phase 1)

Status: draft, agreed in conversation 2026-12-17. Phase 2 (interactive character + Voice Mode upgrade) is a separate spec.

## Goal

Replace the tabbed dashboard with a single conversational surface: **Orbital AI**, a central agent with tool calling that reads and changes the user's tasks, habits, goals, events and time blocks. The old views stop being the primary UI and are reachable only on demand.

## Decisions

| Area | Decision |
|---|---|
| Main screen | Chat-first. Agent replies can contain small interactive **result cards** (task list with checkboxes, event card, habit streak, goal overview, chart) instead of plain text only. |
| Old views | No nav bar. Tasks / Calendar / Habits / Goals / Roadmap open as overlay panels via **Ctrl+K** (⌘K on Mac) command palette, or when the agent is asked ("show my calendar"). |
| Kept as-is | Landing page, onboarding (already a chat), Voice Mode (upgraded in Phase 2). |
| Model | Provider-agnostic **adapter layer**. Ship a Gemini adapter (current) and an OpenAI-compatible adapter (works with Ollama / LM Studio / llama.cpp, so the user's own local model drops in later). Provider, model and base URL come from env config. |
| Confirmation | Agent **proposes, then waits for confirmation** before every write (create / update / delete). Skipped when (a) the per-user **"Act autonomously" setting** is on, or (b) the user says so in that message ("just do it"). |
| Chat retention | Conversations are ephemeral by default. An **unsaved** conversation is deleted 7 days after its **last message**. The user can **save** a conversation to keep it indefinitely (and unsave it). |
| Long-term memory | Agent keeps notes about the user (preferences, routines, context) across conversations. User can view and delete them. |
| Proactive | **Morning briefing** push notification at the user's wake-up time: today's objective + overview. No evening check-in. |
| Rollout | Built on a new route **`/app/agent`** behind a flag; current `/app` stays live until the user approves the switch. |

## Agent tools

Existing (keep): `list/create/update/delete_task`, `list/create/log/delete_habit`, `list/create/update_goal_progress/delete_goal`, `list_roadmap`, `create_year_goal`, `create_milestone`, `list/create/update/delete_event`.

New:
- **Task archive** — `search_completed_tasks(query?, from?, to?, goal_id?)`: completed/past tasks ("what did I finish last week?").
- **Goal overview** — `get_goals_overview()`: every active goal with task-driven progress, deadline, and linked tasks/habits.
- **Time blocks** — `list_time_blocks(date)`, `create_time_block`, `update_time_block`, `delete_time_block` (respect existing conflict rules and single task/habit link).
- **Habit streaks** — `get_habit_streaks(habit_id?)`: current/longest streak and recent completion history.
- **Analytics** — `get_analytics(range: week|month)`: completion counts, habit consistency, focus minutes, trend vs. previous period.
- **Memory** — `remember(note)`, `forget(note_id)`; saved notes are injected into the system prompt each turn.
- **UI** — `open_view(view: tasks|calendar|habits|goals|roadmap|timeblocks)`: opens the matching overlay panel client-side.

Write tools return a **pending action** when confirmation is required; the client renders it as a card with Confirm / Cancel, and confirming executes it without another model round-trip.

## Data changes

- `conversations` (id, user_id, title, saved bool, last_message_at, created_at) and `messages` (id, conversation_id, user_id, role, content text, metadata jsonb for cards/pending actions, created_at). RLS owner-only; a trigger keeps `last_message_at` current. (Migration 0018.)
- Hourly cron: delete conversations where `saved = false and last_message_at < now() - interval '7 days'` (messages cascade).
- `agent_memories` (id, user_id, note, created_at). RLS owner-only.
- `profiles`: add `timezone text` (IANA, captured from the browser), `wake_time time`, `agent_autonomous boolean default false`.
- Morning briefing cron runs every 15 min and sends to users whose local wake time falls in that window and who haven't been briefed today. **Note:** existing reminder crons use fixed UTC with no per-user timezone; this is the first per-user-timezone job.

## UI

- Full-screen chat: message list, input bar (text + mic to Voice Mode), conversation list in a slim drawer with save/star toggle and "expires in N days" on unsaved ones.
- Empty state: greeting + today's objective + 3–4 suggestion chips.
- Ctrl+K palette: open views, new chat, saved chats, settings (wake time, timezone, autonomy, memories).
- Follows DESIGN.md tokens.

## Build order

1. Model adapter refactor of `assistant-chat` (no behavior change).
2. Conversation + message persistence, 7-day expiry cron.
3. New tools (archive, goal overview, time blocks, streaks, analytics, open_view).
4. Confirmation flow (pending actions + autonomy setting/phrase).
5. `/app/agent` chat UI with result cards + Ctrl+K palette + overlay views.
6. Long-term memory tools + settings view.
7. Wake time / timezone settings + morning briefing push.

## Out of scope (Phase 2+)

Interactive character/avatar and Voice Mode upgrade; evening check-in; the user's own local model (only the adapter that will host it).
