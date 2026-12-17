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
