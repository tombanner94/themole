-- The Mole - Supabase Schema
-- Run this in your Supabase SQL editor

-- Enable UUID extension
create extension if not exists "pgcrypto";

-- Rooms table
create table if not exists public.rooms (
  id          uuid default gen_random_uuid() primary key,
  code        text unique not null,
  host_id     uuid,
  status      text not null default 'lobby',
  -- status: lobby | setup | playing | voting | ended
  timer_start timestamptz,
  created_at  timestamptz default now()
);

-- Players table
create table if not exists public.players (
  id            uuid default gen_random_uuid() primary key,
  room_id       uuid not null references public.rooms(id) on delete cascade,
  name          text not null,
  role          text,               -- traitor | faithful
  hair_color    text,
  eye_color     text,
  favorite_food text,
  assigned_fact text,               -- for faithful players: one of traitor's facts
  vote          text,               -- player name they voted for
  created_at    timestamptz default now()
);

-- Indexes
create index if not exists players_room_id_idx on public.players(room_id);
create index if not exists rooms_code_idx on public.rooms(code);

-- Row-Level Security
alter table public.rooms   enable row level security;
alter table public.players enable row level security;

-- Permissive policies (all reads/writes allowed — auth handled in app layer)
drop policy if exists "allow_all_rooms"   on public.rooms;
drop policy if exists "allow_all_players" on public.players;
create policy "allow_all_rooms"   on public.rooms   for all using (true) with check (true);
create policy "allow_all_players" on public.players for all using (true) with check (true);

-- Realtime: enable for both tables (idempotent)
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and tablename = 'rooms'
  ) then
    alter publication supabase_realtime add table public.rooms;
  end if;
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and tablename = 'players'
  ) then
    alter publication supabase_realtime add table public.players;
  end if;
end $$;
