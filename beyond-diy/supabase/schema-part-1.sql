-- =============================================================================
-- Beyond DIY - database update for Part 1 (sign-up consent)
-- Run AFTER schema-part-0.2.sql. Does not delete any data.
--
-- Every new account must confirm they are 18 or over and accept the (draft)
-- privacy notice and terms. The database refuses the sign-up otherwise, so the
-- rule cannot be skipped by a modified app. The versions accepted are recorded.
-- =============================================================================

begin;

alter table public.profiles
  add column if not exists confirmed_adult        boolean not null default false,
  add column if not exists privacy_notice_version text,
  add column if not exists terms_version          text,
  add column if not exists consented_at           timestamptz;

-- Existing demo accounts were created before this rule: mark them as consenting
-- to the draft versions so the demo keeps working.
update public.profiles
set confirmed_adult = true,
    privacy_notice_version = coalesce(privacy_notice_version, 'draft-2026-11'),
    terms_version = coalesce(terms_version, 'draft-2026-11'),
    consented_at = coalesce(consented_at, created_at)
where email like '%@example.com';

create or replace function private.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  meta      jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
  requested text := coalesce(meta ->> 'account_type', '');
  chosen    public.account_type;
  name      text := left(coalesce(nullif(trim(meta ->> 'full_name'), ''), split_part(new.email, '@', 1)), 120);
  privacy   text := nullif(trim(meta ->> 'privacy_notice_version'), '');
  terms     text := nullif(trim(meta ->> 'terms_version'), '');
  org_id    uuid;
begin
  if requested not in ('owner', 'manager', 'tenant', 'homeowner', 'tradesperson', 'worker') then
    raise exception 'Invalid account type at sign-up' using errcode = '22023';
  end if;
  if coalesce(meta ->> 'confirmed_adult', '') <> 'true' or privacy is null or terms is null
     or length(privacy) > 40 or length(terms) > 40 then
    raise exception 'Please confirm you are 18 or over and accept the privacy notice and terms (consent missing)'
      using errcode = '22023';
  end if;
  chosen := requested::public.account_type;

  insert into public.profiles (id, account_type, full_name, email, wants_hmo_tools,
                               confirmed_adult, privacy_notice_version, terms_version, consented_at)
  values (
    new.id, chosen, name, lower(new.email),
    chosen = 'owner' and coalesce(meta ->> 'wants_hmo_tools', '') = 'true',
    true, privacy, terms, now()
  );

  if chosen in ('owner', 'homeowner') then
    insert into public.organisations (kind, name, created_by)
    values (
      case when chosen = 'owner' then 'landlord' else 'homeowner' end::public.organisation_kind,
      case when chosen = 'owner' then name || '''s properties' else name || '''s home' end,
      new.id
    )
    returning id into org_id;
    insert into public.organisation_members (organisation_id, profile_id, is_lead) values (org_id, new.id, true);
  end if;

  if chosen in ('tradesperson', 'worker') then
    insert into public.account_verifications (profile_id) values (new.id);
  end if;

  return new;
end $$;

-- Users cannot change their recorded consent through the app.
create or replace function private.guard_profile_update() returns trigger
language plpgsql set search_path = '' as $$
begin
  if current_user in ('authenticated', 'anon')
     and (new.account_type is distinct from old.account_type
          or new.email is distinct from old.email
          or new.id <> old.id
          or new.deleted_at is distinct from old.deleted_at
          or new.confirmed_adult is distinct from old.confirmed_adult
          or new.privacy_notice_version is distinct from old.privacy_notice_version
          or new.terms_version is distinct from old.terms_version
          or new.consented_at is distinct from old.consented_at) then
    raise exception 'Not allowed to change this field' using errcode = '42501';
  end if;
  return new;
end $$;

-- Invite codes are shown as "K7M2-QX9P". Accept them with or without the dash or spaces.
create or replace function private.hash_invite_code(code text) returns bytea
language sql stable security definer set search_path = '' as $$
  select extensions.digest(
    (select s.value from private.app_secrets s where s.name = 'invite_pepper')
      || convert_to(upper(regexp_replace(coalesce(code, ''), '[\s-]', '', 'g')), 'UTF8'),
    'sha256'
  )
$$;
revoke execute on function private.hash_invite_code(text) from public, authenticated;

-- A tenant redeems a code. Max 5 failed attempts per 15 minutes per account.
-- Wrong codes RETURN a "not valid" result instead of raising an error, so the
-- failed attempt is saved and counts towards the lockout.
create or replace function public.redeem_tenant_invite(p_code text)
returns table (ok boolean, tenancy_id uuid, message text)
language plpgsql volatile security definer set search_path = '' as $$
#variable_conflict use_column
declare
  me uuid := (select auth.uid());
  v_invite public.tenant_invites%rowtype;
  failures int;
begin
  if me is null or private.current_account_type() is distinct from 'tenant' then
    raise exception 'Only tenant accounts can use an invite code' using errcode = '42501';
  end if;

  select count(*) into failures from private.invite_attempts a
  where a.profile_id = me and not a.succeeded and a.attempted_at > now() - interval '15 minutes';
  if failures >= 5 then
    return query select false, null::uuid, 'Too many attempts. Try again in 15 minutes.'::text;
    return;
  end if;

  if p_code is not null and upper(regexp_replace(p_code, '[\s-]', '', 'g')) ~ '^[23456789ABCDEFGHJKMNPQRSTUVWXYZ]{8}$' then
    select * into v_invite from public.tenant_invites i
    where i.code_hash = private.hash_invite_code(p_code)
      and i.used_at is null and i.revoked_at is null and i.expires_at > now()
    for update;
  end if;

  if v_invite.id is null then
    insert into private.invite_attempts (profile_id, succeeded) values (me, false);
    return query select false, null::uuid, 'That code is not valid or has expired.'::text;
    return;
  end if;

  update public.tenant_invites set used_at = now(), used_by = me where id = v_invite.id;
  update public.tenancies t set tenant_profile_id = me, status = 'active'
  where t.id = v_invite.tenancy_id and t.status = 'awaiting_tenant';
  if not found then
    raise exception 'This tenancy is no longer available' using errcode = '23514';
  end if;

  insert into private.invite_attempts (profile_id, succeeded) values (me, true);
  return query select true, v_invite.tenancy_id, 'Welcome to your new home.'::text;
end $$;


commit;
