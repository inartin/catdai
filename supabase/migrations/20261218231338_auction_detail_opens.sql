create table public.auction_detail_opens (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  auction_id text not null check (auction_id ~ '^[a-f0-9]{64}$'),
  user_id uuid,
  device_id uuid,
  check (user_id is not null or device_id is not null)
);

create index auction_detail_opens_created_at_idx on public.auction_detail_opens (created_at);

alter table public.auction_detail_opens enable row level security;
revoke all on table public.auction_detail_opens from public, anon, authenticated;
grant select, insert on table public.auction_detail_opens to service_role;

create function public.admin_auction_detail_open_stats(
  p_since timestamptz default null,
  p_until timestamptz default null
)
returns table (unique_opens bigint, unique_visitors bigint)
language sql
stable
security invoker
set search_path = ''
as $$
  with events as (
    select auction_id, user_id, device_id
    from public.auction_detail_opens
    where (p_since is null or created_at >= p_since)
      and (p_until is null or created_at < p_until)
  ), browser_accounts as (
    select device_id, min(user_id::text) as user_id
    from events
    where device_id is not null and user_id is not null
    group by device_id
    having count(distinct user_id) = 1
  ), views as (
    select events.auction_id,
      coalesce('user:' || events.user_id::text, 'user:' || browser_accounts.user_id,
        'device:' || events.device_id::text) as visitor_key
    from events
    left join browser_accounts using (device_id)
  )
  select count(distinct (auction_id, visitor_key)), count(distinct visitor_key)
  from views;
$$;

revoke all on function public.admin_auction_detail_open_stats(timestamptz, timestamptz) from public, anon, authenticated;
grant execute on function public.admin_auction_detail_open_stats(timestamptz, timestamptz) to service_role;
