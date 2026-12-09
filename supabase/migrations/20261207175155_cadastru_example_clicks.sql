create table public.cadastru_example_clicks (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  source_path text not null check (
    char_length(source_path) <= 128 and source_path ~ '^/([a-z0-9-]+(/[a-z0-9-]+)*)?$'
  ),
  example_type text not null check (example_type in ('apartment', 'land'))
);

create index cadastru_example_clicks_created_at_idx on public.cadastru_example_clicks (created_at);

alter table public.cadastru_example_clicks enable row level security;
revoke all on table public.cadastru_example_clicks from public, anon, authenticated;
grant select, insert on table public.cadastru_example_clicks to service_role;

create function public.admin_cadastru_example_click_stats(
  p_since timestamptz default null,
  p_until timestamptz default null
)
returns table (source_path text, click_count bigint)
language sql
stable
security invoker
set search_path = ''
as $$
  select click.source_path, count(*) as click_count
  from public.cadastru_example_clicks as click
  where (p_since is null or click.created_at >= p_since)
    and (p_until is null or click.created_at < p_until)
  group by click.source_path
  order by click_count desc, click.source_path;
$$;

revoke all on function public.admin_cadastru_example_click_stats(timestamptz, timestamptz) from public, anon, authenticated;
grant execute on function public.admin_cadastru_example_click_stats(timestamptz, timestamptz) to service_role;
