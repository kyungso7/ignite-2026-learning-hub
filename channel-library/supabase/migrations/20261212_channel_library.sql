create table if not exists public.ms_library_channels (
 id text primary key,
 data jsonb not null check (jsonb_typeof(data) = 'object'),
 updated_at timestamptz not null default now()
);
create table if not exists public.ms_library_videos (
 id text primary key check (id ~ '^[A-Za-z0-9_-]{11}$'),
 channel_id text not null references public.ms_library_channels(id),
 data jsonb not null check (jsonb_typeof(data) = 'object'),
 updated_at timestamptz not null default now()
);
create index if not exists ms_library_videos_channel_idx on public.ms_library_videos(channel_id);
create table if not exists public.ms_library_state (
 user_id uuid not null references auth.users(id) on delete cascade,
 item_key text not null check (item_key ~ '^(channel:@.{1,150}|video:[A-Za-z0-9_-]{11})$'),
 saved boolean not null default false,
 completed boolean not null default false,
 notes text not null default '' check (length(notes) <= 5000),
 updated_at timestamptz not null default now(),
 primary key(user_id,item_key)
);
alter table public.ms_library_channels enable row level security;
alter table public.ms_library_videos enable row level security;
alter table public.ms_library_state enable row level security;
create policy "Public channel catalog" on public.ms_library_channels for select to anon, authenticated using (true);
create policy "Public video catalog" on public.ms_library_videos for select to anon, authenticated using (true);
create policy "Read own library" on public.ms_library_state for select to authenticated using ((select auth.uid()) = user_id);
create policy "Insert own library" on public.ms_library_state for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "Update own library" on public.ms_library_state for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
grant select on public.ms_library_channels, public.ms_library_videos to anon, authenticated;
revoke all on public.ms_library_state from anon;
grant select,insert,update on public.ms_library_state to authenticated;
grant all on public.ms_library_channels,public.ms_library_videos,public.ms_library_state to service_role;
comment on table public.ms_library_state is 'Channel Library private bookmarks, completion and notes. Isolated per authenticated user.';
