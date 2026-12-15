-- Run this once in your Supabase project: SQL Editor, New query, paste, Run.
create table if not exists public.lift_data (
  user_id uuid primary key references auth.users (id) on delete cascade,
  blob text not null,
  rev bigint not null default 1,
  updated_at timestamptz not null default now()
);

alter table public.lift_data enable row level security;

create policy "Each person reads only their own row" on public.lift_data
  for select using (auth.uid() = user_id);
create policy "Each person adds only their own row" on public.lift_data
  for insert with check (auth.uid() = user_id);
create policy "Each person changes only their own row" on public.lift_data
  for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "Each person deletes only their own row" on public.lift_data
  for delete using (auth.uid() = user_id);

-- Needed on newer Supabase projects, which no longer give signed-in users access to new tables automatically.
grant select, insert, update, delete on public.lift_data to authenticated;
