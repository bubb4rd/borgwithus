-- Durable background generation jobs for both member BORG AI rolls and AI Borg Studio test
-- batches. Edge functions record the job before returning 202 Accepted and finish the model work
-- inside EdgeRuntime.waitUntil(), so switching pages, reloading, closing the tab, or mobile
-- backgrounding never cuts off a generation or loses a credit.
--
--   ai_generations        extended with theme, name, original, source and error so members can
--                         resume an in-progress roll, recover a roll that finished while they were
--                         away, and revisit recent rolls they spent credits on.
--   get_ai_generation_state()
--                         member-only RPC returning credits, any active pending generation, the
--                         latest settled generation, and recent named rolls.
--   borg_ai_studio_runs   admin-only durable test batches (single and compare A/B groups) so
--                         switching admin tabs, leaving the site, or reloading never cuts off or
--                         wipes out Studio batches.
--   get_studio_runs()     admin-only RPC reclaiming stuck runs after 3 minutes and returning the
--                         admin's recent Studio runs.
--   promote_studio_run()  admin-only RPC promoting a prefetched background batch into a visible
--                         run when adopted in the Playground.

-- ---------- 1. Durable member BORG AI generations ----------

alter table public.ai_generations
  add column if not exists theme text not null default '' check (char_length(theme) <= 120),
  add column if not exists name text check (name is null or char_length(name) between 1 and 80),
  add column if not exists original text check (original is null or char_length(original) between 1 and 80),
  add column if not exists source text check (source is null or source in ('model', 'code')),
  add column if not exists error text check (error is null or char_length(error) <= 300);

create index if not exists ai_generations_user_recent_idx
  on public.ai_generations (user_id, started_at desc, id desc);

-- Replace old parameter signatures cleanly so no ambiguous overloads remain.
drop function if exists public.settle_ai_generation(bigint, boolean);
drop function if exists public.start_ai_generation(uuid);
drop function if exists public.finish_ai_generation(bigint, boolean);

-- Closes a pending request and records its outcome (generated name or refund-aware error message).
-- Callers hold the member's advisory lock.
create or replace function public.settle_ai_generation(
  p_id bigint,
  p_named boolean,
  p_name text default null,
  p_original text default null,
  p_source text default null,
  p_error text default null,
  p_timed_out boolean default false
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_gen public.ai_generations;
  v_outcome text;
  v_name text := left(nullif(btrim(coalesce(p_name, '')), ''), 80);
  v_original text := left(nullif(btrim(coalesce(p_original, '')), ''), 80);
  v_source text := case when p_source in ('model', 'code') then p_source else null end;
  v_error text;
begin
  select * into v_gen from public.ai_generations where id = p_id and outcome = 'pending' for update;
  if not found then
    return null;
  end if;

  if p_named then
    v_outcome := 'named';
    v_error := null;
  elsif (
    select count(*) from public.ai_generations g
    where g.user_id = v_gen.user_id and g.day = v_gen.day and g.outcome = 'refunded'
  ) < public.ai_daily_refunds() then
    v_outcome := 'refunded';
    update public.ai_credit_usage
    set used = used - 1
    where user_id = v_gen.user_id and day = v_gen.day and used > 0;
    v_error := coalesce(
      left(nullif(btrim(coalesce(p_error, '')), ''), 300),
      case
        when p_timed_out then 'BORG AI timed out before finishing. Your credit was refunded, try again.'
        else 'BORG AI came up empty. Your credit was refunded, try again.'
      end
    );
  else
    v_outcome := 'charged';
    v_error := coalesce(
      left(nullif(btrim(coalesce(p_error, '')), ''), 300),
      case
        when p_timed_out then 'BORG AI timed out before finishing. Today''s refunds are used up, so that one cost a credit.'
        else 'BORG AI came up empty. Today''s refunds are used up, so that one cost a credit.'
      end
    );
  end if;

  update public.ai_generations
  set outcome = v_outcome,
      finished_at = now(),
      name = case when v_outcome = 'named' then v_name else null end,
      original = case when v_outcome = 'named' then v_original else null end,
      source = case when v_outcome = 'named' then v_source else null end,
      error = v_error
  where id = p_id;

  return v_outcome;
end;
$$;

-- Settles the member's requests that never finished after 3 minutes (isolate killed or timed out).
create or replace function public.reclaim_ai_generations(p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id bigint;
begin
  for v_id in
    select g.id from public.ai_generations g
    where g.user_id = p_user_id
      and g.outcome = 'pending'
      and g.started_at < now() - interval '3 minutes'
  loop
    perform public.settle_ai_generation(v_id, false, null, null, null, null, true);
  end loop;
end;
$$;

-- Starts a request for the edge function:
--   { status: 'ok', id, theme, started_at, limit, remaining }
--   { status: 'busy', id, theme, started_at, limit, remaining }
--   { status: 'out', limit, remaining: 0 }
create or replace function public.start_ai_generation(p_user_id uuid, p_theme text default '')
returns json
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_day date := (now() at time zone 'utc')::date;
  v_theme text := left(btrim(coalesce(p_theme, '')), 120);
  v_pending record;
  v_used integer;
  v_row public.ai_generations;
begin
  perform public.ai_member_lock(p_user_id);
  perform public.reclaim_ai_generations(p_user_id);

  select g.id, g.theme, g.started_at
  into v_pending
  from public.ai_generations g
  where g.user_id = p_user_id and g.outcome = 'pending'
  order by g.started_at desc, g.id desc
  limit 1;

  if found then
    return json_build_object(
      'status', 'busy',
      'id', v_pending.id,
      'theme', v_pending.theme,
      'started_at', v_pending.started_at,
      'limit', public.ai_daily_credits(),
      'remaining', public.ai_credits_left(p_user_id)
    );
  end if;

  insert into public.ai_credit_usage as u (user_id, day, used)
  values (p_user_id, v_day, 1)
  on conflict (user_id, day) do update
    set used = u.used + 1
    where u.used < public.ai_daily_credits()
  returning u.used into v_used;

  if v_used is null then
    return json_build_object(
      'status', 'out',
      'limit', public.ai_daily_credits(),
      'remaining', 0
    );
  end if;

  insert into public.ai_generations (user_id, day, theme)
  values (p_user_id, v_day, v_theme)
  returning * into v_row;

  return json_build_object(
    'status', 'ok',
    'id', v_row.id,
    'theme', v_row.theme,
    'started_at', v_row.started_at,
    'limit', public.ai_daily_credits(),
    'remaining', public.ai_daily_credits() - v_used
  );
end;
$$;

-- Finishes a request for the edge function:
--   { outcome: 'named' | 'refunded' | 'charged' | null, remaining, error }
create or replace function public.finish_ai_generation(
  p_id bigint,
  p_named boolean,
  p_name text default null,
  p_original text default null,
  p_source text default null,
  p_error text default null
)
returns json
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid;
  v_outcome text;
  v_error text;
begin
  select g.user_id into v_user_id from public.ai_generations g where g.id = p_id;
  if v_user_id is null then
    return json_build_object('outcome', null, 'remaining', null, 'error', null);
  end if;

  perform public.ai_member_lock(v_user_id);
  v_outcome := public.settle_ai_generation(p_id, p_named, p_name, p_original, p_source, p_error, false);
  select g.error into v_error from public.ai_generations g where g.id = p_id;
  return json_build_object(
    'outcome', v_outcome,
    'remaining', public.ai_credits_left(v_user_id),
    'error', v_error
  );
end;
$$;

-- Member-facing state snapshot: today's credits, any active pending generation, the latest settled
-- generation (so a roll or refund that completed while away is shown), and the member's recent
-- named rolls so they can always go back and view, rate, save or share them.
create or replace function public.get_ai_generation_state(p_history integer default 15)
returns json
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_today date := (now() at time zone 'utc')::date;
  v_limit integer := least(greatest(coalesce(p_history, 15), 1), 30);
begin
  if v_user_id is null then
    return null;
  end if;

  if exists (
    select 1 from public.ai_generations g
    where g.user_id = v_user_id
      and g.outcome = 'pending'
      and g.started_at < now() - interval '3 minutes'
  ) then
    perform public.ai_member_lock(v_user_id);
    perform public.reclaim_ai_generations(v_user_id);
  end if;

  return json_build_object(
    'limit', public.ai_daily_credits(),
    'remaining', public.ai_credits_left(v_user_id),
    'pending', (
      select json_build_object(
        'id', g.id,
        'theme', g.theme,
        'started_at', g.started_at
      )
      from public.ai_generations g
      where g.user_id = v_user_id and g.outcome = 'pending'
      order by g.started_at desc, g.id desc
      limit 1
    ),
    'latest', (
      select json_build_object(
        'id', g.id,
        'theme', g.theme,
        'outcome', g.outcome,
        'name', g.name,
        'error', g.error,
        'today', g.day = v_today,
        'started_at', g.started_at,
        'finished_at', g.finished_at
      )
      from public.ai_generations g
      where g.user_id = v_user_id and g.outcome <> 'pending'
      order by g.finished_at desc, g.id desc
      limit 1
    ),
    'history', (
      select coalesce(
        json_agg(
          json_build_object(
            'id', x.id,
            'name', x.name,
            'theme', x.theme,
            'today', x.day = v_today,
            'created_at', x.finished_at
          )
          order by x.finished_at desc, x.id desc
        ),
        '[]'::json
      )
      from (
        select g.id, g.name, g.theme, g.day, g.finished_at
        from public.ai_generations g
        where g.user_id = v_user_id
          and g.outcome = 'named'
          and g.name is not null
        order by g.finished_at desc, g.id desc
        limit v_limit
      ) x
    )
  );
end;
$$;

-- ---------- 2. Durable AI Borg Studio runs ----------

create table if not exists public.borg_ai_studio_runs (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users on delete cascade,
  prompt_id bigint not null references public.borg_ai_prompts on delete cascade,
  slot smallint not null default 0 check (slot in (0, 1)),
  mode text not null default 'single' check (mode in ('single', 'compare')),
  batch_group uuid not null default gen_random_uuid(),
  is_prefetch boolean not null default false,
  theme text not null default '' check (char_length(theme) <= 120),
  topic text check (topic is null or char_length(topic) <= 120),
  status text not null default 'pending' check (status in ('queued', 'pending', 'ready', 'error')),
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  ms integer check (ms is null or ms >= 0),
  result jsonb,
  error text check (error is null or char_length(error) <= 500),
  check ((status in ('queued', 'pending')) = (finished_at is null))
);

create index if not exists borg_ai_studio_runs_user_recent_idx
  on public.borg_ai_studio_runs (user_id, started_at desc, id desc);
create index if not exists borg_ai_studio_runs_group_idx
  on public.borg_ai_studio_runs (batch_group, slot);

alter table public.borg_ai_studio_runs enable row level security;
revoke all on public.borg_ai_studio_runs from anon, authenticated;
grant select, insert, update, delete on public.borg_ai_studio_runs to service_role;

-- Returns the calling admin's recent Studio runs, reclaiming any stuck queued/pending runs older
-- than 3 minutes first.
create or replace function public.get_studio_runs(p_limit integer default 24)
returns json
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_limit integer := least(greatest(coalesce(p_limit, 24), 1), 60);
begin
  if not public.is_borg_admin() then
    raise exception 'Admins only.';
  end if;

  update public.borg_ai_studio_runs
  set status = 'error',
      finished_at = now(),
      error = coalesce(error, 'The model run timed out before finishing. Try again.')
  where user_id = v_user_id
    and status in ('queued', 'pending')
    and started_at < now() - interval '3 minutes';

  return (
    select coalesce(
      json_agg(
        json_build_object(
          'id', r.id,
          'prompt_id', r.prompt_id,
          'slot', r.slot,
          'mode', r.mode,
          'batch_group', r.batch_group,
          'is_prefetch', r.is_prefetch,
          'theme', r.theme,
          'topic', r.topic,
          'status', r.status,
          'started_at', r.started_at,
          'finished_at', r.finished_at,
          'ms', r.ms,
          'result', r.result,
          'error', r.error
        )
        order by r.started_at desc, r.id desc
      ),
      '[]'::json
    )
    from (
      select *
      from public.borg_ai_studio_runs
      where user_id = v_user_id
      order by started_at desc, id desc
      limit v_limit
    ) r
  );
end;
$$;

-- Promotes a prefetched background batch into a regular run when adopted by clicking Generate.
create or replace function public.promote_studio_run(p_id bigint)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_borg_admin() then
    raise exception 'Admins only.';
  end if;

  update public.borg_ai_studio_runs
  set is_prefetch = false
  where id = p_id and user_id = auth.uid();
end;
$$;

-- ---------- grants ----------

revoke all on function public.settle_ai_generation(bigint, boolean, text, text, text, text, boolean) from public, anon, authenticated;
revoke all on function public.start_ai_generation(uuid, text) from public, anon, authenticated;
revoke all on function public.finish_ai_generation(bigint, boolean, text, text, text, text) from public, anon, authenticated;
grant execute on function public.start_ai_generation(uuid, text) to service_role;
grant execute on function public.finish_ai_generation(bigint, boolean, text, text, text, text) to service_role;

revoke all on function public.get_ai_generation_state(integer) from public, anon;
grant execute on function public.get_ai_generation_state(integer) to authenticated;

revoke all on function public.get_studio_runs(integer) from public, anon;
grant execute on function public.get_studio_runs(integer) to authenticated;

revoke all on function public.promote_studio_run(bigint) from public, anon;
grant execute on function public.promote_studio_run(bigint) to authenticated;
