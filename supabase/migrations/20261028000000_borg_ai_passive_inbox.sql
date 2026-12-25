-- Passive BORG AI generation & Studio Triage Inbox.
--   borg_ai_passive_config  single-row settings for passive supply (warm-tail slipstream,
--                           off-peak nightly burst, inbox cap, swap-score gate, topic steering
--                           and seasonal/custom focus themes) plus timestamps of recent runs.
--   borg_ai_inbox           passive candidates harvested from member roll leftovers, warm-tail
--                           slipstream batches, and off-peak nightly bursts. Unique by
--                           letters and digits (name_key); pending items are triaged in the
--                           AI Borg Studio Inbox deck and feed borg_ai_ratings (and therefore
--                           public.borgs via borg_ai_ratings_sync_borgs) on approve/fix/bad.
--
-- Service-role RPCs (edge functions):
--   get_borg_ai_passive_state()      config, live pending count, member busy/recent flags,
--                                    recent topics, and inbox avoid lists.
--   claim_passive_slot(p_kind)       advisory-locked slot claim for 'slipstream' or 'nightly'.
--   enqueue_borg_ai_candidates(json) deduplicated batch insert into borg_ai_inbox.
--   record_passive_nightly_result()  stores the count added by the latest nightly burst.
--
-- Admin-only RPCs (AI Borg Studio):
--   get_borg_ai_inbox()              syncs out names already on public.borgs and returns pending
--                                    cards, config, and 7-day supply stats.
--   update_borg_ai_passive_config()  updates toggles, cap, swap-score gate, and topic steering.
--   decide_borg_ai_candidate()       approve, pass, fix, or flag bad (plus optional star).
--   undo_borg_ai_candidate()         restores a just-decided item and deletes its rating row.
--   clear_borg_ai_inbox()            dismisses all currently pending items.

-- ---------- 1. Tables ----------

create table if not exists public.borg_ai_passive_config (
  id boolean primary key default true check (id),
  slipstream_enabled boolean not null default true,
  nightly_enabled boolean not null default true,
  inbox_cap integer not null default 40 check (inbox_cap between 10 and 150),
  min_swap_score smallint not null default 6 check (min_swap_score between 3 and 8),
  slipstream_cooldown_min integer not null default 10 check (slipstream_cooldown_min between 1 and 120),
  nightly_max_batches smallint not null default 4 check (nightly_max_batches between 1 and 8),
  topic_mode text not null default 'roam' check (topic_mode in ('roam', 'mix', 'focus')),
  focus_themes text[] not null default '{}' check (cardinality(focus_themes) <= 10),
  focus_updated_at timestamptz,
  last_slipstream_at timestamptz,
  last_nightly_at timestamptz,
  last_nightly_added integer not null default 0 check (last_nightly_added >= 0),
  updated_at timestamptz not null default now()
);

insert into public.borg_ai_passive_config (id)
values (true)
on conflict (id) do nothing;

create table if not exists public.borg_ai_inbox (
  id bigint generated always as identity primary key,
  name text not null check (
    char_length(name) between 1 and 80
    and name = btrim(name)
    and name ~ '[a-zA-Z0-9]'
  ),
  name_key text generated always as (lower(regexp_replace(name, '[^a-zA-Z0-9]+', '', 'g'))) stored
    constraint borg_ai_inbox_name_key_key unique,
  original text not null check (
    char_length(original) between 1 and 80
    and original = btrim(original)
  ),
  source text not null check (source in ('model', 'code')),
  origin text not null check (origin in ('harvest', 'slipstream', 'nightly')),
  prompt_id bigint references public.borg_ai_prompts on delete set null,
  theme text not null default '' check (char_length(theme) <= 120),
  topic text check (topic is null or char_length(topic) <= 120),
  swap_score smallint not null default 0 check (swap_score between 0 and 8),
  status text not null default 'pending'
    check (status in ('pending', 'approved', 'fixed', 'bad', 'dismissed')),
  rating_id bigint references public.borg_ai_ratings on delete set null,
  decided_by uuid references auth.users on delete set null,
  decided_at timestamptz,
  created_at timestamptz not null default now(),
  check ((status = 'pending') = (decided_at is null))
);

create index if not exists borg_ai_inbox_pending_idx
  on public.borg_ai_inbox (swap_score desc, created_at desc, id desc)
  where status = 'pending';

create index if not exists borg_ai_inbox_recent_idx
  on public.borg_ai_inbox (created_at desc, id desc);

alter table public.borg_ai_passive_config enable row level security;
alter table public.borg_ai_inbox enable row level security;

revoke all on public.borg_ai_passive_config from anon, authenticated;
revoke all on public.borg_ai_inbox from anon, authenticated;
grant select, insert, update, delete on public.borg_ai_passive_config to service_role;
grant select, insert, update, delete on public.borg_ai_inbox to service_role;

-- ---------- 2. Helpers ----------

create or replace function public.borg_ai_passive_config_json(p_cfg public.borg_ai_passive_config)
returns json
language sql
immutable
set search_path = ''
as $$
  select json_build_object(
    'slipstream_enabled', p_cfg.slipstream_enabled,
    'nightly_enabled', p_cfg.nightly_enabled,
    'inbox_cap', p_cfg.inbox_cap,
    'min_swap_score', p_cfg.min_swap_score,
    'slipstream_cooldown_min', p_cfg.slipstream_cooldown_min,
    'nightly_max_batches', p_cfg.nightly_max_batches,
    'topic_mode', p_cfg.topic_mode,
    'focus_themes', coalesce(to_json(p_cfg.focus_themes), '[]'::json),
    'focus_updated_at', p_cfg.focus_updated_at,
    'last_slipstream_at', p_cfg.last_slipstream_at,
    'last_nightly_at', p_cfg.last_nightly_at,
    'last_nightly_added', p_cfg.last_nightly_added,
    'updated_at', p_cfg.updated_at
  );
$$;

-- Dismisses pending inbox items that have since reached public.borgs so counts stay accurate.
create or replace function public.prune_borg_ai_inbox_on_board()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_pruned integer;
begin
  update public.borg_ai_inbox i
  set status = 'dismissed',
      decided_at = now()
  where i.status = 'pending'
    and exists (
      select 1 from public.borgs b
      where public.borg_name_key(b.name) = i.name_key
    );
  get diagnostics v_pruned = row_count;
  return v_pruned;
end;
$$;

-- ---------- 3. Service-role RPCs (edge functions) ----------

create or replace function public.get_borg_ai_passive_state()
returns json
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_cfg public.borg_ai_passive_config;
  v_pending integer;
  v_members_busy boolean;
  v_recent_roll boolean;
begin
  select * into v_cfg from public.borg_ai_passive_config where id = true;
  if not found then
    insert into public.borg_ai_passive_config (id) values (true)
    on conflict (id) do nothing;
    select * into v_cfg from public.borg_ai_passive_config where id = true;
  end if;

  select count(*)::integer into v_pending
  from public.borg_ai_inbox i
  where i.status = 'pending'
    and not exists (
      select 1 from public.borgs b
      where public.borg_name_key(b.name) = i.name_key
    );

  select exists (
    select 1 from public.ai_generations g
    where g.outcome = 'pending'
      and g.started_at > now() - interval '3 minutes'
  ) into v_members_busy;

  select exists (
    select 1 from public.ai_generations g
    where g.started_at > now() - interval '90 seconds'
       or (g.finished_at is not null and g.finished_at > now() - interval '90 seconds')
  ) into v_recent_roll;

  return json_build_object(
    'config', public.borg_ai_passive_config_json(v_cfg),
    'pending_count', v_pending,
    'members_busy', v_members_busy,
    'recent_member_roll', v_recent_roll,
    'recent_topics', (
      select coalesce(json_agg(t.topic order by t.last_at desc), '[]'::json)
      from (
        select i.topic, max(i.created_at) as last_at
        from public.borg_ai_inbox i
        where i.topic is not null
        group by i.topic
        order by last_at desc
        limit 20
      ) t
    ),
    'avoid_names', (
      select coalesce(json_agg(x.name), '[]'::json)
      from (
        select i.name
        from public.borg_ai_inbox i
        order by i.created_at desc, i.id desc
        limit 500
      ) x
    ),
    'avoid_originals', (
      select coalesce(json_agg(x.original), '[]'::json)
      from (
        select i.original, max(i.created_at) as last_at
        from public.borg_ai_inbox i
        group by i.original
        order by last_at desc
        limit 500
      ) x
    )
  );
end;
$$;

-- Atomically claims a slipstream or nightly slot so concurrent member finishes never trigger
-- duplicate passive GPU calls. Returns { allowed, reason, slots_left, pending_count, config }.
create or replace function public.claim_passive_slot(p_kind text, p_force boolean default false)
returns json
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_cfg public.borg_ai_passive_config;
  v_pending integer;
  v_members_busy boolean;
  v_recent_roll boolean;
  v_slots integer;
begin
  if p_kind not in ('slipstream', 'nightly') then
    raise exception 'Unknown passive slot kind.';
  end if;

  -- Single global advisory lock across passive slot claims.
  perform pg_advisory_xact_lock(hashtextextended('borg_ai_passive_slot', 0));

  select * into v_cfg from public.borg_ai_passive_config where id = true for update;
  if not found then
    insert into public.borg_ai_passive_config (id) values (true)
    on conflict (id) do nothing;
    select * into v_cfg from public.borg_ai_passive_config where id = true for update;
  end if;

  perform public.prune_borg_ai_inbox_on_board();

  select count(*)::integer into v_pending
  from public.borg_ai_inbox i
  where i.status = 'pending';

  select exists (
    select 1 from public.ai_generations g
    where g.outcome = 'pending'
      and g.started_at > now() - interval '3 minutes'
  ) into v_members_busy;

  select exists (
    select 1 from public.ai_generations g
    where g.started_at > now() - interval '90 seconds'
       or (g.finished_at is not null and g.finished_at > now() - interval '90 seconds')
  ) into v_recent_roll;

  v_slots := greatest(0, v_cfg.inbox_cap - v_pending);

  if v_members_busy then
    return json_build_object(
      'allowed', false,
      'reason', 'members_busy',
      'slots_left', v_slots,
      'pending_count', v_pending,
      'config', public.borg_ai_passive_config_json(v_cfg)
    );
  end if;

  if v_slots <= 0 then
    return json_build_object(
      'allowed', false,
      'reason', 'inbox_full',
      'slots_left', 0,
      'pending_count', v_pending,
      'config', public.borg_ai_passive_config_json(v_cfg)
    );
  end if;

  if p_kind = 'slipstream' then
    if not p_force and not v_cfg.slipstream_enabled then
      return json_build_object(
        'allowed', false,
        'reason', 'disabled',
        'slots_left', v_slots,
        'pending_count', v_pending,
        'config', public.borg_ai_passive_config_json(v_cfg)
      );
    end if;

    if not p_force and v_cfg.last_slipstream_at is not null
       and v_cfg.last_slipstream_at > now() - make_interval(mins => v_cfg.slipstream_cooldown_min) then
      return json_build_object(
        'allowed', false,
        'reason', 'cooldown',
        'slots_left', v_slots,
        'pending_count', v_pending,
        'config', public.borg_ai_passive_config_json(v_cfg)
      );
    end if;

    update public.borg_ai_passive_config
    set last_slipstream_at = now(),
        updated_at = now()
    where id = true
    returning * into v_cfg;
  else
    if not p_force and not v_cfg.nightly_enabled then
      return json_build_object(
        'allowed', false,
        'reason', 'disabled',
        'slots_left', v_slots,
        'pending_count', v_pending,
        'config', public.borg_ai_passive_config_json(v_cfg)
      );
    end if;

    if not p_force and v_recent_roll then
      return json_build_object(
        'allowed', false,
        'reason', 'recent_member_roll',
        'slots_left', v_slots,
        'pending_count', v_pending,
        'config', public.borg_ai_passive_config_json(v_cfg)
      );
    end if;

    if not p_force and v_cfg.last_nightly_at is not null
       and v_cfg.last_nightly_at > now() - interval '5 minutes' then
      return json_build_object(
        'allowed', false,
        'reason', 'cooldown',
        'slots_left', v_slots,
        'pending_count', v_pending,
        'config', public.borg_ai_passive_config_json(v_cfg)
      );
    end if;

    update public.borg_ai_passive_config
    set last_nightly_at = now(),
        updated_at = now()
    where id = true
    returning * into v_cfg;
  end if;

  return json_build_object(
    'allowed', true,
    'reason', 'ok',
    'slots_left', v_slots,
    'pending_count', v_pending,
    'config', public.borg_ai_passive_config_json(v_cfg)
  );
end;
$$;

-- Inserts deduplicated passive candidates into borg_ai_inbox, respecting the inbox cap and
-- skipping anything already on public.borgs, already in borg_ai_inbox, or rated bad.
create or replace function public.enqueue_borg_ai_candidates(p_items jsonb)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_cfg public.borg_ai_passive_config;
  v_pending integer;
  v_slots integer;
  v_item jsonb;
  v_name text;
  v_original text;
  v_key text;
  v_source text;
  v_origin text;
  v_prompt_id bigint;
  v_theme text;
  v_topic text;
  v_score smallint;
  v_inserted integer := 0;
  v_row_count integer;
begin
  if p_items is null or jsonb_typeof(p_items) <> 'array' then
    return 0;
  end if;

  select * into v_cfg from public.borg_ai_passive_config where id = true;
  if not found then
    return 0;
  end if;

  select count(*)::integer into v_pending
  from public.borg_ai_inbox i
  where i.status = 'pending'
    and not exists (
      select 1 from public.borgs b
      where public.borg_name_key(b.name) = i.name_key
    );

  v_slots := greatest(0, v_cfg.inbox_cap - v_pending);
  if v_slots <= 0 then
    return 0;
  end if;

  for v_item in select value from jsonb_array_elements(p_items) loop
    exit when v_inserted >= v_slots;

    v_name := left(btrim(coalesce(v_item ->> 'name', '')), 80);
    v_original := left(btrim(coalesce(v_item ->> 'original', '')), 80);
    v_source := coalesce(v_item ->> 'source', '');
    v_origin := coalesce(v_item ->> 'origin', '');
    v_theme := left(btrim(coalesce(v_item ->> 'theme', '')), 120);
    v_topic := case
      when v_theme = '' then left(nullif(btrim(coalesce(v_item ->> 'topic', '')), ''), 120)
      else null
    end;
    v_score := least(greatest(coalesce((v_item ->> 'swap_score')::integer, 0), 0), 8)::smallint;
    v_prompt_id := case
      when coalesce(v_item ->> 'prompt_id', '') ~ '^\d+$' then (v_item ->> 'prompt_id')::bigint
      else null
    end;

    if v_name = '' or v_original = '' or v_name !~ '[a-zA-Z0-9]' then
      continue;
    end if;
    if v_source not in ('model', 'code') or v_origin not in ('harvest', 'slipstream', 'nightly') then
      continue;
    end if;
    if v_score < v_cfg.min_swap_score then
      continue;
    end if;

    v_key := public.borg_name_key(v_name);
    if v_key = '' then
      continue;
    end if;

    -- Skip anything already on the board or previously rated bad.
    if exists (select 1 from public.borgs b where public.borg_name_key(b.name) = v_key) then
      continue;
    end if;
    if exists (
      select 1 from public.borg_ai_ratings r
      where public.borg_name_key(r.name) = v_key and r.verdict = 'bad'
    ) then
      continue;
    end if;

    if v_prompt_id is not null and not exists (select 1 from public.borg_ai_prompts p where p.id = v_prompt_id) then
      v_prompt_id := null;
    end if;

    insert into public.borg_ai_inbox (
      name, original, source, origin, prompt_id, theme, topic, swap_score
    )
    values (
      v_name, v_original, v_source, v_origin, v_prompt_id, v_theme, v_topic, v_score
    )
    on conflict (name_key) do nothing;

    get diagnostics v_row_count = row_count;
    v_inserted := v_inserted + v_row_count;
  end loop;

  return v_inserted;
end;
$$;

create or replace function public.record_passive_nightly_result(p_added integer)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.borg_ai_passive_config
  set last_nightly_added = greatest(coalesce(p_added, 0), 0),
      updated_at = now()
  where id = true;
end;
$$;

-- ---------- 4. Admin-only RPCs (AI Borg Studio) ----------

create or replace function public.get_borg_ai_inbox(p_limit integer default 60)
returns json
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_limit integer := least(greatest(coalesce(p_limit, 60), 1), 150);
  v_cfg public.borg_ai_passive_config;
  v_pending integer;
begin
  if not public.is_borg_admin() then
    raise exception 'Admins only.';
  end if;

  perform public.prune_borg_ai_inbox_on_board();

  select * into v_cfg from public.borg_ai_passive_config where id = true;
  if not found then
    insert into public.borg_ai_passive_config (id) values (true)
    on conflict (id) do nothing;
    select * into v_cfg from public.borg_ai_passive_config where id = true;
  end if;

  select count(*)::integer into v_pending
  from public.borg_ai_inbox i
  where i.status = 'pending';

  return json_build_object(
    'pending_count', v_pending,
    'config', public.borg_ai_passive_config_json(v_cfg),
    'stats', (
      select json_build_object(
        'harvested_7d', count(*) filter (where i.origin = 'harvest' and i.created_at > now() - interval '7 days'),
        'slipstream_7d', count(*) filter (where i.origin = 'slipstream' and i.created_at > now() - interval '7 days'),
        'nightly_7d', count(*) filter (where i.origin = 'nightly' and i.created_at > now() - interval '7 days'),
        'approved_7d', count(*) filter (where i.status in ('approved', 'fixed') and i.decided_at > now() - interval '7 days'),
        'dismissed_7d', count(*) filter (where i.status in ('dismissed', 'bad') and i.decided_at > now() - interval '7 days')
      )
      from public.borg_ai_inbox i
      where i.created_at > now() - interval '7 days'
         or (i.decided_at is not null and i.decided_at > now() - interval '7 days')
    ),
    'items', (
      select coalesce(
        json_agg(
          json_build_object(
            'id', x.id,
            'name', x.name,
            'original', x.original,
            'source', x.source,
            'origin', x.origin,
            'prompt_id', x.prompt_id,
            'prompt_version', x.prompt_version,
            'theme', x.theme,
            'topic', x.topic,
            'swap_score', x.swap_score,
            'created_at', x.created_at
          )
          order by x.swap_score desc, x.created_at desc, x.id desc
        ),
        '[]'::json
      )
      from (
        select i.*, p.version as prompt_version
        from public.borg_ai_inbox i
        left join public.borg_ai_prompts p on p.id = i.prompt_id
        where i.status = 'pending'
        order by i.swap_score desc, i.created_at desc, i.id desc
        limit v_limit
      ) x
    )
  );
end;
$$;

create or replace function public.update_borg_ai_passive_config(
  p_slipstream_enabled boolean,
  p_nightly_enabled boolean,
  p_inbox_cap integer,
  p_min_swap_score integer,
  p_slipstream_cooldown_min integer,
  p_nightly_max_batches integer,
  p_topic_mode text,
  p_focus_themes text[]
)
returns json
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_old public.borg_ai_passive_config;
  v_cfg public.borg_ai_passive_config;
  v_themes text[] := '{}';
  v_raw text;
  v_clean text;
  v_seen text[] := '{}';
  v_mode text := coalesce(p_topic_mode, 'roam');
  v_focus_changed boolean;
begin
  if not public.is_borg_admin() then
    raise exception 'Admins only.';
  end if;

  if v_mode not in ('roam', 'mix', 'focus') then
    raise exception 'Pick Roam, Mix, or Focus.';
  end if;

  if p_focus_themes is not null then
    foreach v_raw in array p_focus_themes loop
      v_clean := left(btrim(regexp_replace(coalesce(v_raw, ''), '\s+', ' ', 'g')), 60);
      if v_clean = '' then
        continue;
      end if;
      if lower(v_clean) = any(v_seen) then
        continue;
      end if;
      v_seen := v_seen || lower(v_clean);
      v_themes := v_themes || v_clean;
      exit when cardinality(v_themes) >= 10;
    end loop;
  end if;

  select * into v_old from public.borg_ai_passive_config where id = true for update;
  if not found then
    insert into public.borg_ai_passive_config (id) values (true)
    on conflict (id) do nothing;
    select * into v_old from public.borg_ai_passive_config where id = true for update;
  end if;

  v_focus_changed := v_themes is distinct from v_old.focus_themes;

  update public.borg_ai_passive_config
  set slipstream_enabled = coalesce(p_slipstream_enabled, slipstream_enabled),
      nightly_enabled = coalesce(p_nightly_enabled, nightly_enabled),
      inbox_cap = least(greatest(coalesce(p_inbox_cap, inbox_cap), 10), 150),
      min_swap_score = least(greatest(coalesce(p_min_swap_score, min_swap_score), 3), 8)::smallint,
      slipstream_cooldown_min = least(greatest(coalesce(p_slipstream_cooldown_min, slipstream_cooldown_min), 1), 120),
      nightly_max_batches = least(greatest(coalesce(p_nightly_max_batches, nightly_max_batches), 1), 8)::smallint,
      topic_mode = v_mode,
      focus_themes = v_themes,
      focus_updated_at = case
        when cardinality(v_themes) = 0 then null
        when v_focus_changed then now()
        else focus_updated_at
      end,
      updated_at = now()
  where id = true
  returning * into v_cfg;

  return public.borg_ai_passive_config_json(v_cfg);
end;
$$;

-- Decides one passive inbox candidate:
--   'approve' -> borg_ai_ratings(good) -> auto-adds to public.borgs via trigger
--   'fixed'   -> borg_ai_ratings(fixed) -> auto-adds fixed name to public.borgs via trigger
--   'bad'     -> borg_ai_ratings(bad) with reason -> blocks from training/board
--   'pass'    -> marks dismissed (soft-avoided, does not create a rating)
-- When p_star is true on approve/fixed, also adds the approved name to borg_ai_examples.
create or replace function public.decide_borg_ai_candidate(
  p_id bigint,
  p_action text,
  p_reason text default null,
  p_fixed_name text default null,
  p_star boolean default false
)
returns json
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row public.borg_ai_inbox;
  v_prompt_id bigint;
  v_verdict text;
  v_status text;
  v_reason text := nullif(btrim(coalesce(p_reason, '')), '');
  v_fixed text := nullif(btrim(coalesce(p_fixed_name, '')), '');
  v_rating public.borg_ai_ratings;
  v_example public.borg_ai_examples;
  v_has_rating boolean := false;
  v_has_example boolean := false;
  v_star_name text;
begin
  if not public.is_borg_admin() then
    raise exception 'Admins only.';
  end if;

  if p_action not in ('approve', 'pass', 'bad', 'fixed') then
    raise exception 'Unknown inbox action.';
  end if;

  select * into v_row from public.borg_ai_inbox where id = p_id for update;
  if not found then
    raise exception 'That candidate no longer exists.';
  end if;

  if p_action = 'pass' then
    update public.borg_ai_inbox
    set status = 'dismissed',
        rating_id = null,
        decided_by = auth.uid(),
        decided_at = now()
    where id = p_id;

    return json_build_object(
      'id', p_id,
      'status', 'dismissed',
      'rating', null,
      'example', null
    );
  end if;

  if p_action = 'bad' and v_reason is null then
    raise exception 'Pick or type a reason why the name is bad.';
  end if;
  if p_action = 'fixed' and v_fixed is null then
    raise exception 'Type the fixed name.';
  end if;

  v_prompt_id := coalesce(
    v_row.prompt_id,
    (select p.id from public.borg_ai_prompts p where p.is_live limit 1),
    (select p.id from public.borg_ai_prompts p order by p.version desc limit 1)
  );
  if v_prompt_id is null then
    raise exception 'Create a prompt version before rating inbox names.';
  end if;

  v_verdict := case p_action
    when 'approve' then 'good'
    when 'fixed' then 'fixed'
    else 'bad'
  end;
  v_status := case p_action
    when 'approve' then 'approved'
    when 'fixed' then 'fixed'
    else 'bad'
  end;

  insert into public.borg_ai_ratings (
    prompt_id, theme, topic, original, name, source, verdict, reason, fixed_name, rated_by
  )
  values (
    v_prompt_id,
    v_row.theme,
    case when v_row.theme = '' then v_row.topic else null end,
    v_row.original,
    v_row.name,
    v_row.source,
    v_verdict,
    case when v_verdict = 'good' then null else left(v_reason, 300) end,
    case when v_verdict = 'fixed' then left(v_fixed, 80) else null end,
    auth.uid()
  )
  returning * into v_rating;
  v_has_rating := true;

  if coalesce(p_star, false) and p_action in ('approve', 'fixed') then
    v_star_name := case when p_action = 'fixed' then left(v_fixed, 80) else v_row.name end;
    insert into public.borg_ai_examples (original, name, created_by)
    values (v_row.original, v_star_name, auth.uid())
    on conflict (name_key) do update set enabled = true
    returning * into v_example;
    v_has_example := true;
  end if;

  update public.borg_ai_inbox
  set status = v_status,
      rating_id = v_rating.id,
      decided_by = auth.uid(),
      decided_at = now()
  where id = p_id;

  return json_build_object(
    'id', p_id,
    'status', v_status,
    'rating', case when v_has_rating then json_build_object(
      'id', v_rating.id,
      'prompt_id', v_rating.prompt_id,
      'theme', v_rating.theme,
      'topic', v_rating.topic,
      'original', v_rating.original,
      'name', v_rating.name,
      'source', v_rating.source,
      'verdict', v_rating.verdict,
      'reason', v_rating.reason,
      'fixed_name', v_rating.fixed_name,
      'created_at', v_rating.created_at
    ) else null end,
    'example', case when v_has_example then json_build_object(
      'id', v_example.id,
      'original', v_example.original,
      'name', v_example.name,
      'enabled', v_example.enabled,
      'source', v_example.source,
      'created_at', v_example.created_at
    ) else null end
  );
end;
$$;

-- Reverts a decided inbox item back to pending and deletes the rating row it created (which
-- also removes the AI name from public.borgs via borg_ai_ratings_sync_borgs if unbacked).
create or replace function public.undo_borg_ai_candidate(p_id bigint)
returns json
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row public.borg_ai_inbox;
  v_rating_id bigint;
  v_prompt_version integer;
begin
  if not public.is_borg_admin() then
    raise exception 'Admins only.';
  end if;

  select * into v_row from public.borg_ai_inbox where id = p_id for update;
  if not found then
    raise exception 'That candidate no longer exists.';
  end if;

  v_rating_id := v_row.rating_id;

  update public.borg_ai_inbox
  set status = 'pending',
      rating_id = null,
      decided_by = null,
      decided_at = null
  where id = p_id
  returning * into v_row;

  if v_rating_id is not null then
    delete from public.borg_ai_ratings where id = v_rating_id;
  end if;

  select p.version into v_prompt_version
  from public.borg_ai_prompts p
  where p.id = v_row.prompt_id;

  return json_build_object(
    'id', v_row.id,
    'deleted_rating_id', v_rating_id,
    'item', json_build_object(
      'id', v_row.id,
      'name', v_row.name,
      'original', v_row.original,
      'source', v_row.source,
      'origin', v_row.origin,
      'prompt_id', v_row.prompt_id,
      'prompt_version', v_prompt_version,
      'theme', v_row.theme,
      'topic', v_row.topic,
      'swap_score', v_row.swap_score,
      'created_at', v_row.created_at
    )
  );
end;
$$;

create or replace function public.clear_borg_ai_inbox()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_cleared integer;
begin
  if not public.is_borg_admin() then
    raise exception 'Admins only.';
  end if;

  update public.borg_ai_inbox
  set status = 'dismissed',
      decided_by = auth.uid(),
      decided_at = now()
  where status = 'pending';
  get diagnostics v_cleared = row_count;
  return v_cleared;
end;
$$;

-- ---------- 5. Grants ----------

revoke all on function public.borg_ai_passive_config_json(public.borg_ai_passive_config) from public, anon, authenticated;
revoke all on function public.prune_borg_ai_inbox_on_board() from public, anon, authenticated;

revoke all on function public.get_borg_ai_passive_state() from public, anon, authenticated;
revoke all on function public.claim_passive_slot(text, boolean) from public, anon, authenticated;
revoke all on function public.enqueue_borg_ai_candidates(jsonb) from public, anon, authenticated;
revoke all on function public.record_passive_nightly_result(integer) from public, anon, authenticated;
grant execute on function public.get_borg_ai_passive_state() to service_role;
grant execute on function public.claim_passive_slot(text, boolean) to service_role;
grant execute on function public.enqueue_borg_ai_candidates(jsonb) to service_role;
grant execute on function public.record_passive_nightly_result(integer) to service_role;

revoke all on function public.get_borg_ai_inbox(integer) from public, anon;
revoke all on function public.update_borg_ai_passive_config(boolean, boolean, integer, integer, integer, integer, text, text[]) from public, anon;
revoke all on function public.decide_borg_ai_candidate(bigint, text, text, text, boolean) from public, anon;
revoke all on function public.undo_borg_ai_candidate(bigint) from public, anon;
revoke all on function public.clear_borg_ai_inbox() from public, anon;
grant execute on function public.get_borg_ai_inbox(integer) to authenticated;
grant execute on function public.update_borg_ai_passive_config(boolean, boolean, integer, integer, integer, integer, text, text[]) to authenticated;
grant execute on function public.decide_borg_ai_candidate(bigint, text, text, text, boolean) to authenticated;
grant execute on function public.undo_borg_ai_candidate(bigint) to authenticated;
grant execute on function public.clear_borg_ai_inbox() to authenticated;
