-- =============================================================================
-- Beyond DIY - database update for Part 9 (verification steps and workers)
-- Run AFTER schema-part-8.1.sql. Does not delete any data. Safe to run more than once.
--
-- Tradespeople and workers submit each verification step from the app. Nobody can
-- verify themselves: Beyond DIY reviews every step in the SQL editor with
-- private.review_step(...). Once every required step is verified, the account
-- (and the business) becomes verified and can take jobs.
-- =============================================================================

begin;

-- -----------------------------------------------------------------------------
-- 1. Verification steps: one row per person per step.
-- -----------------------------------------------------------------------------
create table if not exists public.verification_steps (
  profile_id   uuid not null references public.profiles (id) on delete cascade,
  step         text not null check (step in ('id_selfie', 'right_to_work', 'insurance', 'trade_registration',
                                             'criminal_record', 'reference', 'business', 'agreement')),
  status       text not null default 'in_review' check (status in ('in_review', 'verified', 'rejected', 'expired')),
  details      jsonb not null default '{}'::jsonb check (pg_column_size(details) < 4000),
  files        text[] not null default '{}' check (cardinality(files) <= 4),
  submitted_at timestamptz not null default now(),
  reviewed_at  timestamptz,
  review_note  text check (review_note is null or length(review_note) <= 500),
  primary key (profile_id, step)
);

alter table public.verification_steps enable row level security;
revoke all on public.verification_steps from anon, authenticated;
grant select on public.verification_steps to authenticated;
drop policy if exists verification_steps_read_own on public.verification_steps;
create policy verification_steps_read_own on public.verification_steps for select to authenticated
  using (profile_id = (select auth.uid()));

drop trigger if exists audit on public.verification_steps;
create trigger audit after insert or update or delete on public.verification_steps
  for each row execute function private.audit_row('profile_id');

-- Workers: name, role and whether they do gas work (from the invite).
alter table public.worker_links add column if not exists invited_name text check (invited_name is null or length(trim(invited_name)) between 1 and 80);
alter table public.worker_links add column if not exists worker_role text check (worker_role is null or worker_role in ('employee', 'apprentice', 'extra_help'));
alter table public.worker_links add column if not exists does_gas boolean not null default false;

-- -----------------------------------------------------------------------------
-- 2. Which steps each person needs.
-- -----------------------------------------------------------------------------
create or replace function private.required_steps(p_profile uuid) returns text[]
language plpgsql stable security definer set search_path = '' as $$
declare v_type public.account_type; v_steps text[];
begin
  select p.account_type into v_type from public.profiles p where p.id = p_profile;
  if v_type = 'tradesperson' then
    v_steps := array['id_selfie', 'right_to_work', 'insurance', 'criminal_record', 'business', 'agreement'];
    -- A trade registration is needed when any of their trades has a legal or platform-standard rule.
    if exists (select 1 from public.trade_businesses b
               join public.business_trades bt on bt.business_id = b.id
               join public.credential_rules r on r.trade_code = bt.trade_code and r.requirement in ('legal', 'platform_standard')
               where b.owner_profile_id = p_profile) then
      v_steps := v_steps || 'trade_registration'::text;
    end if;
  elsif v_type = 'worker' then
    v_steps := array['id_selfie', 'right_to_work', 'criminal_record', 'agreement'];
    if exists (select 1 from public.worker_links w where w.worker_profile_id = p_profile and w.status = 'active' and w.does_gas) then
      v_steps := v_steps || 'trade_registration'::text;
    end if;
  else
    v_steps := '{}';
  end if;
  return v_steps;
end $$;

-- Verified once every required step is verified; back to "in review" otherwise.
create or replace function private.refresh_verification(p_profile uuid) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare v_required text[] := private.required_steps(p_profile); v_ok boolean;
begin
  if cardinality(v_required) = 0 then return; end if;
  select count(*) = cardinality(v_required) into v_ok
  from public.verification_steps s where s.profile_id = p_profile and s.step = any (v_required) and s.status = 'verified';

  if v_ok then
    update public.account_verifications set status = 'verified', reviewed_at = now(), updated_at = now()
    where profile_id = p_profile and status <> 'suspended';
    update public.trade_businesses set verification_status = 'verified', updated_at = now()
    where owner_profile_id = p_profile and verification_status <> 'suspended';
  else
    update public.account_verifications set status = 'in_review', updated_at = now()
    where profile_id = p_profile and status in ('verified', 'pending');
    update public.trade_businesses set verification_status = 'in_review', is_available = false, updated_at = now()
    where owner_profile_id = p_profile and verification_status in ('verified', 'pending');
  end if;
end $$;

-- -----------------------------------------------------------------------------
-- 3. Submit a step. Every field is checked here; files must be the person's own
--    uploads in the private "verification-evidence" bucket.
-- -----------------------------------------------------------------------------
create or replace function private.text_ok(p jsonb, k text, maxlen integer, pattern text default null) returns boolean
language sql immutable set search_path = '' as $$
  select jsonb_typeof(p -> k) = 'string' and length(trim(p ->> k)) between 1 and maxlen
     and (pattern is null or (p ->> k) ~ pattern)
$$;

create or replace function public.submit_verification_step(p_step text, p_details jsonb, p_files text[] default '{}')
returns void
language plpgsql volatile security definer set search_path = '' as $$
declare
  me uuid := (select auth.uid());
  v_type public.account_type := private.current_account_type();
  d jsonb := coalesce(p_details, '{}'::jsonb);
  f text;
  v_biz uuid;
  v_status text := 'in_review';
  v_kind public.credential_kind;
  v_trade text;
begin
  if v_type is null or v_type not in ('tradesperson', 'worker') then
    raise exception 'Only tradespeople and workers are verified' using errcode = '42501';
  end if;
  if p_step not in ('id_selfie', 'right_to_work', 'insurance', 'trade_registration', 'criminal_record', 'reference', 'business', 'agreement') then
    raise exception 'Unknown step' using errcode = '22023';
  end if;
  if v_type = 'worker' and p_step in ('insurance', 'business') then
    raise exception 'Your business owner covers this step' using errcode = '23514';
  end if;
  if jsonb_typeof(d) <> 'object' then
    raise exception 'Details are not valid' using errcode = '22023';
  end if;
  if exists (select 1 from public.verification_steps s where s.profile_id = me and s.step = p_step and s.status = 'verified')
     and p_step = 'agreement' then
    raise exception 'You have already signed the agreement' using errcode = '23514';
  end if;
  p_files := coalesce(p_files, '{}');
  foreach f in array p_files loop
    if f !~ ('^' || me::text || '/[A-Za-z0-9_-]{1,80}\.(jpg|png|heic|pdf)$') then
      raise exception 'Files must be your own uploads' using errcode = '22023';
    end if;
  end loop;

  if p_step = 'id_selfie' then
    if not (d ->> 'document' in ('passport', 'driving_licence', 'irish_passport_card')) then
      raise exception 'Choose your ID document' using errcode = '22023';
    end if;
    if cardinality(p_files) not between 2 and 3 then
      raise exception 'Add your ID photo(s) and a selfie' using errcode = '22023';
    end if;
    d := jsonb_build_object('document', d ->> 'document');

  elsif p_step = 'right_to_work' then
    if coalesce((d ->> 'irish_citizen')::boolean, false) then
      -- Irish citizens can't get a Home Office share code; their Irish passport is checked instead (confirm).
      d := jsonb_build_object('irish_citizen', true);
    else
      if not private.text_ok(d, 'share_code', 9, '^[A-Z0-9]{9}$') then
        raise exception 'Enter the 9-character share code' using errcode = '22023';
      end if;
      if (d ->> 'date_of_birth') !~ '^\d{4}-\d{2}-\d{2}$'
         or (d ->> 'date_of_birth')::date > current_date - interval '16 years'
         or (d ->> 'date_of_birth')::date < date '1900-01-01' then
        raise exception 'Enter a valid date of birth' using errcode = '22023';
      end if;
      d := jsonb_build_object('share_code', d ->> 'share_code', 'date_of_birth', d ->> 'date_of_birth',
                              'time_limited', coalesce((d ->> 'time_limited')::boolean, false));
    end if;

  elsif p_step = 'insurance' then
    if not private.text_ok(d, 'insurer', 80) or not private.text_ok(d, 'policy_number', 60) then
      raise exception 'Enter the insurer and policy number' using errcode = '22023';
    end if;
    if not ((d ->> 'cover_limit_pence') in ('200000000', '500000000', '1000000000')) then
      raise exception 'Choose the cover limit' using errcode = '22023';
    end if;
    if (d ->> 'starts') !~ '^\d{4}-\d{2}-\d{2}$' or (d ->> 'ends') !~ '^\d{4}-\d{2}-\d{2}$'
       or (d ->> 'ends')::date <= (d ->> 'starts')::date or (d ->> 'ends')::date <= current_date then
      raise exception 'Check the cover dates: the end must be in the future' using errcode = '22023';
    end if;
    if cardinality(p_files) not between 1 and 2 then
      raise exception 'Add the insurance certificate' using errcode = '22023';
    end if;
    d := jsonb_build_object('insurer', trim(d ->> 'insurer'), 'policy_number', trim(d ->> 'policy_number'),
                            'cover_limit_pence', (d ->> 'cover_limit_pence')::bigint, 'starts', d ->> 'starts', 'ends', d ->> 'ends',
                            'employees', coalesce((d ->> 'employees')::boolean, false));

  elsif p_step = 'trade_registration' then
    if not ((d ->> 'scheme') in ('gas_safe', 'niceic', 'napit', 'oftec', 'f_gas')) then
      raise exception 'Choose the scheme' using errcode = '22023';
    end if;
    if v_type = 'worker' and (d ->> 'scheme') <> 'gas_safe' then
      raise exception 'Workers only add a Gas Safe registration here' using errcode = '22023';
    end if;
    if (d ->> 'scheme') = 'gas_safe' and not private.text_ok(d, 'number', 7, '^[0-9]{6,7}$') then
      raise exception 'A Gas Safe number has 6 or 7 digits' using errcode = '22023';
    elsif not private.text_ok(d, 'number', 40, '^[A-Za-z0-9 /-]+$') then
      raise exception 'Enter the licence or member number' using errcode = '22023';
    end if;
    if d ? 'expires_on' and ((d ->> 'expires_on') !~ '^\d{4}-\d{2}-\d{2}$' or (d ->> 'expires_on')::date <= current_date) then
      raise exception 'The expiry date must be in the future' using errcode = '22023';
    end if;
    if cardinality(p_files) not between 1 and 2 then
      raise exception 'Add a photo of the card' using errcode = '22023';
    end if;
    d := jsonb_build_object('scheme', d ->> 'scheme', 'number', trim(d ->> 'number'), 'expires_on', d ->> 'expires_on',
                            'gas_work', coalesce(d -> 'gas_work', '[]'::jsonb), 'eicr', coalesce((d ->> 'eicr')::boolean, false));

  elsif p_step = 'criminal_record' then
    if (d ->> 'issued_on') !~ '^\d{4}-\d{2}-\d{2}$' or (d ->> 'issued_on')::date > current_date
       or (d ->> 'issued_on')::date < current_date - interval '12 months' then
      raise exception 'The certificate must be from the last 12 months' using errcode = '22023';
    end if;
    if coalesce((d ->> 'shared')::boolean, false) is not true then
      raise exception 'Share the certificate with us first' using errcode = '22023';
    end if;
    -- We record only that it was shared and the date, never the certificate.
    d := jsonb_build_object('issued_on', d ->> 'issued_on', 'shared', true);
    p_files := '{}';

  elsif p_step = 'reference' then
    if not private.text_ok(d, 'name', 80) or not private.text_ok(d, 'relationship', 60) or not private.text_ok(d, 'contact', 120) then
      raise exception 'Enter the name, relationship and contact' using errcode = '22023';
    end if;
    if coalesce((d ->> 'consent')::boolean, false) is not true then
      raise exception 'Your reference must agree to be contacted' using errcode = '22023';
    end if;
    d := jsonb_build_object('name', trim(d ->> 'name'), 'relationship', trim(d ->> 'relationship'), 'contact', trim(d ->> 'contact'), 'consent', true);
    p_files := '{}';

  elsif p_step = 'business' then
    if not ((d ->> 'business_type') in ('sole_trader', 'limited_company', 'partnership')) or not private.text_ok(d, 'trading_name', 120) then
      raise exception 'Choose how you trade and enter the business name' using errcode = '22023';
    end if;
    if d ? 'utr' and (d ->> 'utr') <> '' and (d ->> 'utr') !~ '^[0-9]{10}$' then
      raise exception 'A UTR has 10 digits' using errcode = '22023';
    end if;
    if d ? 'vat_number' and (d ->> 'vat_number') <> '' and (d ->> 'vat_number') !~ '^(GB|XI)?[0-9]{9}([0-9]{3})?$' then
      raise exception 'Check the VAT number' using errcode = '22023';
    end if;
    if (d ->> 'business_type') = 'limited_company' and not private.text_ok(d, 'company_number', 10, '^(NI|SC|OC|NC)?[0-9]{6,8}$') then
      raise exception 'Enter the Companies House number' using errcode = '22023';
    end if;
    if jsonb_typeof(d -> 'trades') <> 'array' or jsonb_array_length(d -> 'trades') not between 1 and 8 then
      raise exception 'Choose the trades you do (1 to 8)' using errcode = '22023';
    end if;
    -- Create or update the business, and its trades.
    select b.id into v_biz from public.trade_businesses b where b.owner_profile_id = me;
    if v_biz is null then
      insert into public.trade_businesses (owner_profile_id, business_type, trading_name, companies_house_number, vat_number)
      values (me, (d ->> 'business_type')::public.business_type, trim(d ->> 'trading_name'),
              nullif(d ->> 'company_number', ''), nullif(d ->> 'vat_number', ''))
      returning id into v_biz;
    else
      update public.trade_businesses
      set business_type = (d ->> 'business_type')::public.business_type, trading_name = trim(d ->> 'trading_name'),
          companies_house_number = nullif(d ->> 'company_number', ''), vat_number = nullif(d ->> 'vat_number', ''), updated_at = now()
      where id = v_biz;
    end if;
    delete from public.business_trades where business_id = v_biz;
    for v_trade in select jsonb_array_elements_text(d -> 'trades') loop
      if not exists (select 1 from public.trades t where t.code = v_trade) then
        raise exception 'Unknown trade' using errcode = '22023';
      end if;
      insert into public.business_trades (business_id, trade_code) values (v_biz, v_trade) on conflict do nothing;
    end loop;
    d := jsonb_build_object('business_type', d ->> 'business_type', 'trading_name', trim(d ->> 'trading_name'),
                            'utr', nullif(d ->> 'utr', ''), 'vat_number', nullif(d ->> 'vat_number', ''),
                            'company_number', nullif(d ->> 'company_number', ''), 'trades', d -> 'trades');
    p_files := '{}';

  elsif p_step = 'agreement' then
    if not (coalesce((d ->> 'only_checked_people')::boolean, false) and coalesce((d ->> 'no_subcontracting')::boolean, false)
            and coalesce((d ->> 'rtw_audits')::boolean, false) and coalesce((d ->> 'code_of_conduct')::boolean, false)) then
      raise exception 'Tick every point to sign' using errcode = '22023';
    end if;
    d := jsonb_build_object('version', 'agreement-draft-2026-11', 'signed_at', now());
    p_files := '{}';
    v_status := 'verified';   -- signing needs no review
  end if;

  insert into public.verification_steps (profile_id, step, status, details, files, submitted_at, reviewed_at, review_note)
  values (me, p_step, v_status, d, p_files, now(), case when v_status = 'verified' then now() end, null)
  on conflict (profile_id, step) do update
  set status = excluded.status, details = excluded.details, files = excluded.files,
      submitted_at = now(), reviewed_at = excluded.reviewed_at, review_note = null;

  -- Insurance and trade registrations also go on the business, where dispatch checks them.
  if v_type = 'tradesperson' and p_step in ('insurance', 'trade_registration') then
    select b.id into v_biz from public.trade_businesses b where b.owner_profile_id = me;
    if v_biz is null then
      raise exception 'Fill in "Business and payouts" first' using errcode = '23514';
    end if;
    v_kind := case when p_step = 'insurance' then 'public_liability_insurance' else (d ->> 'scheme') end::public.credential_kind;
    insert into public.business_credentials (business_id, kind, reference, expires_on, file_path, status)
    values (v_biz, v_kind, coalesce(d ->> 'policy_number', d ->> 'number'), nullif(coalesce(d ->> 'ends', d ->> 'expires_on'), '')::date,
            p_files[1], 'pending')
    on conflict (business_id, kind) do update
    set reference = excluded.reference, expires_on = excluded.expires_on, file_path = excluded.file_path,
        status = 'pending', reviewed_at = null, updated_at = now();
  end if;

  perform private.refresh_verification(me);
end $$;

-- -----------------------------------------------------------------------------
-- 4. Beyond DIY reviews a step (SQL editor only; not callable from the app).
-- -----------------------------------------------------------------------------
create or replace function private.review_step(p_profile uuid, p_step text, p_approve boolean, p_note text default null,
                                               p_rtw_follow_up date default null)
returns text
language plpgsql volatile security definer set search_path = '' as $$
declare v_row public.verification_steps%rowtype; v_biz uuid;
begin
  if current_user in ('authenticated', 'anon') then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  select * into v_row from public.verification_steps where profile_id = p_profile and step = p_step for update;
  if not found then
    raise exception 'No submission for that person and step';
  end if;

  update public.verification_steps
  set status = case when p_approve then 'verified' else 'rejected' end, reviewed_at = now(), review_note = left(p_note, 500)
  where profile_id = p_profile and step = p_step;

  if p_approve and p_step = 'right_to_work' then
    insert into public.right_to_work_checks (subject_profile_id, method, checked_on, result, follow_up_on, checked_by_name)
    values (p_profile,
            case when (v_row.details ->> 'irish_citizen')::boolean then 'manual_document_check' else 'home_office_online_check' end::public.rtw_method,
            current_date, 'pass', p_rtw_follow_up, coalesce(p_note, 'Beyond DIY'));
    -- Data minimisation: once checked, the share code and date of birth are removed.
    update public.verification_steps
    set details = jsonb_build_object('checked', true, 'time_limited', coalesce((v_row.details ->> 'time_limited')::boolean, false))
    where profile_id = p_profile and step = p_step;
  end if;

  if p_step in ('insurance', 'trade_registration') then
    select b.id into v_biz from public.trade_businesses b where b.owner_profile_id = p_profile;
    if v_biz is not null then
      update public.business_credentials
      set status = case when p_approve then 'verified' else 'rejected' end::public.verification_status, reviewed_at = now()
      where business_id = v_biz
        and kind = case when p_step = 'insurance' then 'public_liability_insurance' else (v_row.details ->> 'scheme') end::public.credential_kind;
    end if;
  end if;

  perform private.refresh_verification(p_profile);
  return (select status::text from public.account_verifications where profile_id = p_profile);
end $$;

-- Everything waiting for review, oldest first (SQL editor: select * from private.pending_reviews;)
create or replace view private.pending_reviews as
  select s.submitted_at, p.full_name, p.email, p.account_type, s.profile_id, s.step, s.details, s.files
  from public.verification_steps s join public.profiles p on p.id = s.profile_id
  where s.status = 'in_review'
  order by s.submitted_at;
revoke all on private.pending_reviews from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- 5. My verification checklist (steps, status, review notes, what's required).
-- -----------------------------------------------------------------------------
create or replace function public.my_verification()
returns table (step text, required boolean, status text, review_note text, submitted_at timestamptz, account_status text)
language sql stable security definer set search_path = '' as $$
  with req as (select unnest(private.required_steps((select auth.uid()))) as step)
  select x.step,
         x.step in (select step from req),
         s.status,
         s.review_note,
         s.submitted_at,
         (select v.status::text from public.account_verifications v where v.profile_id = (select auth.uid()))
  from unnest(array['id_selfie', 'right_to_work', 'insurance', 'trade_registration', 'criminal_record', 'reference', 'business', 'agreement']) as x(step)
  left join public.verification_steps s on s.profile_id = (select auth.uid()) and s.step = x.step
  where private.current_account_type() in ('tradesperson', 'worker')
    and (private.current_account_type() = 'tradesperson' or x.step not in ('insurance', 'business'))
$$;

-- -----------------------------------------------------------------------------
-- 6. Workers: invite with details, see the team, choose who attends.
-- -----------------------------------------------------------------------------
create or replace function public.invite_worker_details(p_email text, p_name text, p_role text, p_does_gas boolean)
returns uuid
language plpgsql volatile security definer set search_path = '' as $$
declare v_biz uuid; v_link uuid;
begin
  select b.id into v_biz from public.trade_businesses b where b.owner_profile_id = (select auth.uid());
  if v_biz is null then
    raise exception 'Fill in "Business and payouts" first' using errcode = '23514';
  end if;
  if p_role not in ('employee', 'apprentice', 'extra_help') then
    raise exception 'Choose a role' using errcode = '22023';
  end if;
  if p_name is null or length(trim(p_name)) not between 1 and 80 then
    raise exception 'Enter their full name' using errcode = '22023';
  end if;
  if (select count(*) from public.worker_links w where w.business_id = v_biz and w.status in ('invited', 'active')) >= 20 then
    raise exception 'A business can have up to 20 workers for now' using errcode = '23514';
  end if;
  v_link := public.invite_worker(v_biz, p_email, 'tradesperson_invite');
  update public.worker_links set invited_name = trim(p_name), worker_role = p_role, does_gas = coalesce(p_does_gas, false)
  where id = v_link;
  return v_link;
exception when unique_violation then
  raise exception 'You have already invited this email' using errcode = '23505';
end $$;

create or replace function public.my_team()
returns table (link_id uuid, worker_profile_id uuid, name text, email text, worker_role text, does_gas boolean,
               link_status public.link_status, verified boolean, gas_ok boolean, steps_done integer, steps_required integer)
language sql stable security definer set search_path = '' as $$
  select w.id, w.worker_profile_id, coalesce(p.full_name, w.invited_name, w.invited_email), w.invited_email, w.worker_role, w.does_gas,
         w.status,
         coalesce((select v.status = 'verified' from public.account_verifications v where v.profile_id = w.worker_profile_id), false),
         exists (select 1 from public.verification_steps s where s.profile_id = w.worker_profile_id and s.step = 'trade_registration'
                 and s.status = 'verified' and s.details ->> 'scheme' = 'gas_safe'),
         (select count(*)::integer from public.verification_steps s
          where s.profile_id = w.worker_profile_id and s.status = 'verified' and s.step = any (private.required_steps(w.worker_profile_id))),
         case when w.worker_profile_id is null then 0 else cardinality(private.required_steps(w.worker_profile_id)) end
  from public.worker_links w
  join public.trade_businesses b on b.id = w.business_id
  left join public.profiles p on p.id = w.worker_profile_id and w.status = 'active'
  where b.owner_profile_id = (select auth.uid()) and w.status in ('invited', 'active')
  order by w.created_at
$$;

-- Accepting an offer: same as Part 0.2, plus a worker sent to a GAS job must have
-- their own verified Gas Safe registration.
create or replace function public.respond_to_offer(p_offer_id uuid, p_accept boolean, p_worker_id uuid default null)
returns void
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_offer public.dispatch_offers%rowtype;
  v_owner uuid;
  v_trade text;
begin
  select * into v_offer from public.dispatch_offers where id = p_offer_id for update;
  select b.owner_profile_id into v_owner from public.trade_businesses b where b.id = v_offer.business_id;
  if v_offer.id is null or v_owner is distinct from (select auth.uid()) then
    raise exception 'Offer not found' using errcode = '42501';
  end if;
  if v_offer.response is not null or v_offer.expires_at <= now() then
    raise exception 'This offer has expired' using errcode = '23514';
  end if;

  if not p_accept then
    update public.dispatch_offers set response = 'declined', responded_at = now() where id = p_offer_id;
    perform private.offer_next(v_offer.job_id);
    return;
  end if;

  if not private.business_is_live(v_offer.business_id) then
    raise exception 'Your account is not verified yet' using errcode = '42501';
  end if;
  if p_worker_id is not null and not exists (
    select 1 from public.worker_links w join public.account_verifications v on v.profile_id = w.worker_profile_id
    where w.business_id = v_offer.business_id and w.worker_profile_id = p_worker_id
      and w.status = 'active' and v.status = 'verified'
  ) then
    raise exception 'This worker has not passed verification and cannot attend jobs' using errcode = '42501';
  end if;
  select j.required_trade into v_trade from public.jobs j where j.id = v_offer.job_id;
  if p_worker_id is not null and v_trade = 'gas' and not exists (
    select 1 from public.verification_steps s where s.profile_id = p_worker_id and s.step = 'trade_registration'
      and s.status = 'verified' and s.details ->> 'scheme' = 'gas_safe'
  ) then
    raise exception 'Only a worker with a verified Gas Safe registration can attend a gas job' using errcode = '42501';
  end if;

  update public.dispatch_offers set response = 'accepted', responded_at = now() where id = p_offer_id;
  update public.jobs
  set status = 'accepted', assigned_business_id = v_offer.business_id, assigned_worker_id = p_worker_id,
      accepted_at = now(),
      eta_minutes = greatest(5, ceil(v_offer.distance_km / private.setting('assumed_speed_kmh') * 60)::integer + 5)
  where id = v_offer.job_id and status = 'dispatching';
  if not found then
    raise exception 'This job is no longer available' using errcode = '23514';
  end if;
end $$;

-- -----------------------------------------------------------------------------
-- 7. Permissions
-- -----------------------------------------------------------------------------
revoke execute on function public.submit_verification_step(text, jsonb, text[]) from public, anon;
revoke execute on function public.my_verification() from public, anon;
revoke execute on function public.invite_worker_details(text, text, text, boolean) from public, anon;
revoke execute on function public.my_team() from public, anon;
grant execute on function public.submit_verification_step(text, jsonb, text[]) to authenticated;
grant execute on function public.my_verification() to authenticated;
grant execute on function public.invite_worker_details(text, text, text, boolean) to authenticated;
grant execute on function public.my_team() to authenticated;
revoke execute on function private.review_step(uuid, text, boolean, text, date) from public, anon, authenticated;

commit;
