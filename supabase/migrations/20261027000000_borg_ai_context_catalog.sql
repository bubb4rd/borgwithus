-- Keep BORG AI's server-side avoid list in sync with public.borgs (the full catalog: classics,
-- approved member submissions, and Studio-approved AI names), plus every catalog original.
-- Previously get_borg_ai_context() only read borg_like_counts, borg_submissions, and borg_rolls,
-- so unliked classics and freshly Studio-approved AI names depended solely on the browser's
-- capped `avoid` array.

create or replace function public.get_borg_ai_context(p_recent integer default 300)
returns json
language sql
stable
security definer
set search_path = ''
as $$
  with catalog as (
    select b.name, b.original, b.created_at
    from public.borgs b
  ),
  liked as (
    select c.name
    from public.borg_like_counts c
    order by c.likes desc, c.name
    limit 500
  ),
  approved as (
    select s.name
    from public.borg_submissions s
    where s.status = 'approved'
    order by s.reviewed_at desc, s.id desc
    limit 500
  ),
  submitted as (
    select s.name
    from public.borg_submissions s
    order by s.created_at desc, s.id desc
    limit 1000
  ),
  recent_ai as (
    select r.name, r.original, r.rolled_at, r.id
    from public.borg_rolls r
    where r.kind = 'ai'
    order by r.rolled_at desc, r.id desc
    limit least(greatest(coalesce(p_recent, 300), 0), 1000)
  ),
  disliked as (
    select d.name
    from public.borg_ai_dislikes d
    left join public.borg_like_counts c on c.name = d.name
    group by d.name, c.likes
    having count(*) >= coalesce(c.likes, 0)
  )
  select json_build_object(
    'examples', (
      select coalesce(json_agg(distinct e.name), '[]')
      from (select name from liked union select name from approved) e
      where e.name ~* '\w+borg|borg\w+'
        and not exists (select 1 from disliked x where x.name = e.name)
    ),
    'avoid', (
      select coalesce(json_agg(distinct a.name), '[]')
      from (
        select name from catalog
        union select name from liked
        union select name from submitted
        union select name from recent_ai
      ) a
    ),
    'recent', (
      select coalesce(json_agg(x.name order by x.rolled_at desc, x.id desc), '[]')
      from (select * from recent_ai order by rolled_at desc, id desc limit 20) x
    ),
    'originals', (
      select coalesce(json_agg(o.original order by o.last_at desc), '[]')
      from (
        select original, max(at) as last_at
        from (
          select original, rolled_at as at from recent_ai where original is not null
          union all
          select original, created_at as at from catalog where original is not null
        ) all_originals
        group by original
      ) o
    )
  );
$$;

revoke all on function public.get_borg_ai_context(integer) from public, anon, authenticated;
grant execute on function public.get_borg_ai_context(integer) to service_role;
