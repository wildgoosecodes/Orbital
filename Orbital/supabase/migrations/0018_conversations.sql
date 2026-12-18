-- Orbital AI chat history (spec 03, step 2). Conversations are ephemeral by
-- default: an unsaved one is deleted 7 days after its last message. Saving a
-- conversation keeps it until the user deletes it.

create table conversations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  title text,
  saved boolean not null default false,
  last_message_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

create index conversations_user_recent on conversations (user_id, last_message_at desc);
-- Serves the expiry sweep below without scanning saved conversations.
create index conversations_unsaved_expiry on conversations (last_message_at) where not saved;

create table messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references conversations(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null check (role in ('user', 'assistant')),
  content text not null,
  -- Reserved for structured extras on a message (result cards, pending actions).
  metadata jsonb,
  created_at timestamptz not null default now()
);

create index messages_conversation_order on messages (conversation_id, created_at);

alter table conversations enable row level security;
create policy "owner_full_access" on conversations
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- Owning the message row isn't enough: it must also point at one of the
-- caller's own conversations, or a known conversation id could be written into.
alter table messages enable row level security;
create policy "owner_full_access" on messages
  for all using (auth.uid() = user_id)
  with check (
    auth.uid() = user_id
    and exists (select 1 from conversations c where c.id = conversation_id and c.user_id = auth.uid())
  );

grant select, insert, update, delete on public.conversations, public.messages to authenticated;

-- Keep conversations.last_message_at in step with its newest message, so the
-- 7-day clock restarts on every message regardless of who inserts it.
create function public.touch_conversation_last_message() returns trigger as $$
begin
  update public.conversations
    set last_message_at = greatest(last_message_at, new.created_at)
    where id = new.conversation_id;
  return new;
end;
$$ language plpgsql set search_path = public;

create trigger messages_touch_conversation
  after insert on messages
  for each row execute function public.touch_conversation_last_message();

-- Hourly so a chat disappears within an hour of its 7 days running out.
-- Plain SQL (no Edge Function) — runs as the cron owner, bypassing RLS.
select cron.schedule(
  'expire-unsaved-conversations',
  '23 * * * *',
  $$ delete from public.conversations where not saved and last_message_at < now() - interval '7 days' $$
);
