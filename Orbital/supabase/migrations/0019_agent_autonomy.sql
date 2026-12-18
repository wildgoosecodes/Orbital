-- Orbital AI asks before changing anything (spec 03, step 4). This opts a user
-- out: when true, the agent runs create/update/delete tools without a confirm card.
alter table profiles add column agent_autonomous boolean not null default false;
