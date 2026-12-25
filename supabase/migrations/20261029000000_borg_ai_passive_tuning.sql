-- Tune passive generation defaults so real swaps like Borgzilla / The Borgfather (score 4)
-- enter the Discovery Inbox instead of being silently dropped by the initial score-6 gate,
-- and warm-tail slipstream / scheduled bursts fill the deck reliably without starving members.

alter table public.borg_ai_passive_config
  alter column min_swap_score set default 4,
  alter column slipstream_cooldown_min set default 3,
  alter column nightly_max_batches set default 5;

update public.borg_ai_passive_config
set min_swap_score = case when min_swap_score = 6 then 4 else min_swap_score end,
    slipstream_cooldown_min = case when slipstream_cooldown_min = 10 then 3 else slipstream_cooldown_min end,
    nightly_max_batches = case when nightly_max_batches = 4 then 5 else nightly_max_batches end,
    updated_at = now()
where id = true;
