create table public.bank_devices (
  device text primary key,
  created_at timestamptz not null default now()
);
create table public.bank_links (
  id uuid primary key default gen_random_uuid(),
  device text not null references public.bank_devices,
  item text not null unique,
  sealed text not null,
  changed_at timestamptz not null default now()
);
alter table public.bank_devices enable row level security;
alter table public.bank_links enable row level security;
revoke all on public.bank_devices, public.bank_links from anon, authenticated, public;
grant all on public.bank_devices, public.bank_links to service_role;

-- No Isabel database has been provisioned yet. Initial migration includes durable rate controls.
create table public.bank_request_limits (
  scope text primary key,
  window_start timestamptz not null,
  hits integer not null check (hits > 0)
);
alter table public.bank_request_limits enable row level security;
revoke all on public.bank_request_limits from public, anon, authenticated;
grant select, insert, update, delete on public.bank_request_limits to service_role;
create index bank_links_device_idx on public.bank_links(device);

-- Atomic fixed-window counters. Invoker only; ordinary roles cannot call or read them.
create function public.bank_take_limit(p_scope text, p_max integer, p_seconds integer)
returns boolean language plpgsql security invoker set search_path = '' as $$
declare count_now integer;
begin
  if p_max < 1 or p_seconds < 1 or length(p_scope) > 150 then return false; end if;
  insert into public.bank_request_limits as limits(scope, window_start, hits)
  values (p_scope, clock_timestamp(), 1)
  on conflict (scope) do update set
    hits = case when limits.window_start <= clock_timestamp() - make_interval(secs => p_seconds)
      then 1 else least(limits.hits + 1, p_max + 1) end,
    window_start = case when limits.window_start <= clock_timestamp() - make_interval(secs => p_seconds)
      then clock_timestamp() else limits.window_start end
  returning hits into count_now;
  return count_now <= p_max;
end;
$$;
revoke all on function public.bank_take_limit(text, integer, integer) from public, anon, authenticated;
grant execute on function public.bank_take_limit(text, integer, integer) to service_role;
