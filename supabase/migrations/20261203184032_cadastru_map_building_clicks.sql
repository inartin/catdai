create table public.cadastru_map_building_clicks (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now()
);

create index cadastru_map_building_clicks_created_at_idx on public.cadastru_map_building_clicks (created_at);

alter table public.cadastru_map_building_clicks enable row level security;
revoke all on table public.cadastru_map_building_clicks from public, anon, authenticated;
grant select, insert on table public.cadastru_map_building_clicks to service_role;
