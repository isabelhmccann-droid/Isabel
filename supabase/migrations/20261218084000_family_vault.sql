-- One shared Auth identity per household. The app encrypts the snapshot before upload.
create table public.family_vault (
  owner_id uuid primary key references auth.users(id) on delete cascade default auth.uid(),
  revision uuid not null default gen_random_uuid(),
  ciphertext text not null check (octet_length(ciphertext) between 60 and 16000000)
);
alter table public.family_vault enable row level security;
revoke all on public.family_vault from public, anon, authenticated;
grant select, insert (ciphertext, revision), update (ciphertext, revision) on public.family_vault to authenticated;
create policy family_read on public.family_vault for select to authenticated
  using (owner_id = (select auth.uid()));
create policy family_create on public.family_vault for insert to authenticated
  with check (owner_id = (select auth.uid()));
create policy family_save on public.family_vault for update to authenticated
  using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
