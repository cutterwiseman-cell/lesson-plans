-- Lesson Plans: private per-person sync, invite-only accounts.
create schema if not exists private;
revoke all on schema private from public, anon;
grant usage on schema private to authenticated, service_role;

create table public.members (
  user_id uuid primary key references auth.users(id) on delete cascade,
  email text not null,
  name text not null default '',
  is_owner boolean not null default false,
  created_at timestamptz not null default now()
);

create table public.invites (
  id uuid primary key default gen_random_uuid(),
  code_hash text not null unique,
  kind text not null check (kind in ('join', 'reset')),
  label text not null default '',
  make_owner boolean not null default false,
  target_user uuid references auth.users(id) on delete cascade,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '14 days',
  used_at timestamptz
);
create index invites_target_user_idx on public.invites(target_user);
create index invites_created_by_idx on public.invites(created_by);

create sequence public.docs_rev_seq;
create table public.docs (
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  id text not null check (length(id) between 1 and 80),
  kind text not null check (kind in ('plan', 'culture')),
  data jsonb,
  deleted boolean not null default false,
  rev bigint not null default 0,
  updated_at timestamptz not null default now(),
  primary key (user_id, id)
);
create index docs_user_rev_idx on public.docs(user_id, rev);

create function private.is_member() returns boolean
language sql stable security definer set search_path = '' as
$$ select exists (select 1 from public.members where user_id = (select auth.uid())) $$;
create function private.is_owner() returns boolean
language sql stable security definer set search_path = '' as
$$ select exists (select 1 from public.members where user_id = (select auth.uid()) and is_owner) $$;
revoke all on function private.is_member(), private.is_owner() from public, anon;
grant execute on function private.is_member(), private.is_owner() to authenticated;

-- One writer at a time per person, so revision numbers become visible in order.
create function private.stamp_doc() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform pg_advisory_xact_lock(hashtextextended(new.user_id::text, 0));
  new.rev := nextval('public.docs_rev_seq');
  new.updated_at := now();
  return new;
end $$;
revoke all on function private.stamp_doc() from public, anon, authenticated;
create trigger docs_stamp before insert or update on public.docs
for each row execute function private.stamp_doc();

alter table public.members enable row level security;
alter table public.invites enable row level security;
alter table public.docs enable row level security;
revoke all on public.members, public.invites, public.docs from anon, authenticated;
revoke all on sequence public.docs_rev_seq from anon, authenticated;
grant select on public.members to authenticated;
grant select, insert, update on public.docs to authenticated;
grant all on public.members, public.invites, public.docs to service_role;

create policy "own membership" on public.members for select to authenticated
  using (user_id = (select auth.uid()));
create policy "no direct access" on public.invites for all to anon, authenticated
  using (false) with check (false);
create policy "read own docs" on public.docs for select to authenticated
  using (user_id = (select auth.uid()) and (select private.is_member()));
create policy "add own docs" on public.docs for insert to authenticated
  with check (user_id = (select auth.uid()) and (select private.is_member()));
create policy "change own docs" on public.docs for update to authenticated
  using (user_id = (select auth.uid()) and (select private.is_member()))
  with check (user_id = (select auth.uid()) and (select private.is_member()));

-- Save only if the caller has seen the latest version; otherwise hand back the current one.
create function public.push_doc(p_id text, p_kind text, p_data jsonb, p_deleted boolean, p_base bigint)
returns jsonb language plpgsql security invoker set search_path = '' as $$
declare cur public.docs; new_rev bigint;
begin
  perform pg_advisory_xact_lock(hashtextextended((select auth.uid())::text, 0));
  select * into cur from public.docs where user_id = (select auth.uid()) and id = p_id;
  if found then
    if cur.rev <> p_base then
      return jsonb_build_object('ok', false, 'doc', to_jsonb(cur) - 'user_id');
    end if;
    update public.docs set kind = p_kind, data = p_data, deleted = p_deleted
      where user_id = (select auth.uid()) and id = p_id returning rev into new_rev;
  else
    insert into public.docs (id, kind, data, deleted) values (p_id, p_kind, p_data, p_deleted)
      returning rev into new_rev;
  end if;
  return jsonb_build_object('ok', true, 'rev', new_rev);
end $$;
revoke all on function public.push_doc(text, text, jsonb, boolean, bigint) from public, anon;
grant execute on function public.push_doc(text, text, jsonb, boolean, bigint) to authenticated;

create function private.new_code() returns text
language sql volatile set search_path = '' as $$
  select string_agg(substr('ABCDEFGHJKLMNPQRSTUVWXYZ23456789', (get_byte(b, i) % 32) + 1, 1)
    || case when i in (3, 7) then '-' else '' end, '' order by i)
  from (select extensions.gen_random_bytes(12) b) r, generate_series(0, 11) i $$;
revoke all on function private.new_code() from public, anon, authenticated;

create function public.create_invite(p_kind text, p_label text default '', p_target uuid default null)
returns text language plpgsql security definer set search_path = '' as $$
declare c text;
begin
  if not private.is_owner() then raise exception 'Only the owner can do this' using errcode = '42501'; end if;
  if p_kind = 'reset' and not exists (select 1 from public.members where user_id = p_target) then
    raise exception 'Unknown person'; end if;
  c := private.new_code();
  insert into public.invites (code_hash, kind, label, target_user, created_by, expires_at)
  values (encode(sha256(convert_to(replace(c, '-', ''), 'utf8')), 'hex'), p_kind, left(coalesce(p_label, ''), 80),
    case when p_kind = 'reset' then p_target end, (select auth.uid()),
    now() + case when p_kind = 'reset' then interval '2 days' else interval '14 days' end);
  return c;
end $$;

create function public.list_people()
returns table (user_id uuid, email text, name text, is_owner boolean, created_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_owner() then raise exception 'Only the owner can do this' using errcode = '42501'; end if;
  return query select m.user_id, m.email, m.name, m.is_owner, m.created_at from public.members m order by m.created_at;
end $$;
revoke all on function public.create_invite(text, text, uuid), public.list_people() from public, anon;
grant execute on function public.create_invite(text, text, uuid), public.list_people() to authenticated;

-- Used only by the "join" edge function.
create function public.claim_invite(p_code text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare r public.invites;
begin
  update public.invites set used_at = now()
  where code_hash = encode(sha256(convert_to(upper(regexp_replace(p_code, '[^A-Za-z0-9]', '', 'g')), 'utf8')), 'hex')
    and used_at is null and expires_at > now()
  returning * into r;
  if r.id is null then return null; end if;
  return jsonb_build_object('id', r.id, 'kind', r.kind, 'make_owner', r.make_owner, 'target_user', r.target_user);
end $$;
revoke all on function public.claim_invite(text) from public, anon, authenticated;
grant execute on function public.claim_invite(text) to service_role;

insert into storage.buckets (id, name, public, file_size_limit)
values ('media', 'media', false, 52428800);
create policy "read own media" on storage.objects for select to authenticated
  using (bucket_id = 'media' and (storage.foldername(name))[1] = (select auth.uid())::text and (select private.is_member()));
create policy "add own media" on storage.objects for insert to authenticated
  with check (bucket_id = 'media' and (storage.foldername(name))[1] = (select auth.uid())::text and (select private.is_member()));
create policy "change own media" on storage.objects for update to authenticated
  using (bucket_id = 'media' and (storage.foldername(name))[1] = (select auth.uid())::text and (select private.is_member()))
  with check (bucket_id = 'media' and (storage.foldername(name))[1] = (select auth.uid())::text and (select private.is_member()));
create policy "remove own media" on storage.objects for delete to authenticated
  using (bucket_id = 'media' and (storage.foldername(name))[1] = (select auth.uid())::text and (select private.is_member()));
